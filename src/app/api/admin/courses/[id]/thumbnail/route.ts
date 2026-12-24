import { assertSameOrigin } from '@/lib/api/origin';
import { problem, problemWithCause } from '@/lib/api/problem';
import { requireAdmin } from '@/lib/auth/require-admin';
import { CATALOG_TAG } from '@/lib/cache-tags';
import {
  COURSE_IMAGE_BUCKET,
  COURSE_IMAGE_EXT,
  COURSE_IMAGE_MAX_BYTES,
  COURSE_IMAGE_MAX_LABEL,
  ownedImageKey,
  sniffImage,
} from '@/lib/storage/course-image';
import { safeStorageName } from '@/lib/storage/safe-name';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';

// 클래스 커버 이미지 업로드. course-images는 공개 버킷이지만 쓰기 정책이 없어
// 파일은 반드시 이 라우트(service_role)를 경유한다(materials 라우트와 같은 구조).
// 형식·크기 규칙은 상세페이지 섹션 사진과 공유한다(lib/storage/course-image).
const BUCKET = COURSE_IMAGE_BUCKET;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // multipart는 CORS-simple이라 프리플라이트가 없다 — SameSite 쿠키 외에 방어를 한 겹 더 둔다.
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;

  const denied = await requireAdmin();
  if (denied) return denied;

  const { id } = await params;
  if (!z.guid().safeParse(id).success) {
    return problem(400, 'invalid-request', 'Invalid course id', '잘못된 클래스 ID입니다.');
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) {
    return problem(400, 'invalid-request', 'File required', '이미지 파일을 선택해 주세요.');
  }
  if (file.size > COURSE_IMAGE_MAX_BYTES) {
    return problem(
      413,
      'file-too-large',
      'File too large',
      `이미지는 ${COURSE_IMAGE_MAX_LABEL} 이하만 가능합니다.`,
    );
  }

  const mime = sniffImage(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  if (!mime) {
    return problem(
      415,
      'unsupported-type',
      'Image only',
      'JPG · PNG · WebP 이미지만 업로드할 수 있습니다.',
    );
  }

  const admin = createAdminClient();
  const { data: course, error: lookupError } = await admin
    .from('courses')
    .select('id, thumbnail_url')
    .eq('id', id)
    .maybeSingle();
  // 조회 실패(일시적 DB 장애)를 '없는 클래스'(404)로 답하면 운영자가 엉뚱한 원인을 찾는다.
  if (lookupError) {
    return problemWithCause(
      500,
      'upload-failed',
      'Course lookup failed',
      '클래스 정보를 확인하지 못해 업로드하지 않았습니다. 잠시 후 다시 시도해 주세요.',
      lookupError,
    );
  }
  if (!course) {
    return problem(404, 'course-not-found', 'Course not found', '클래스를 찾을 수 없습니다.');
  }

  const path = `${course.id}/${crypto.randomUUID()}-${safeStorageName(file.name, COURSE_IMAGE_EXT[mime], 'cover')}`;
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(path, file, { contentType: mime, upsert: false });
  if (uploadError) {
    return problem(500, 'upload-failed', 'Upload failed', '이미지를 업로드하지 못했습니다.');
  }

  const publicUrl = admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  // 올리는 사이 클래스가 지워졌으면 갱신이 0행에 그친다 — 오류가 아니므로 행 수로 확인해
  // 주인 없는 커버를 치운다(삭제는 행에 적힌 커버만 지우므로 이 파일은 아무도 지우지 않는다).
  const { data: updated, error } = await admin
    .from('courses')
    .update({ thumbnail_url: publicUrl, updated_at: new Date().toISOString() })
    .eq('id', course.id)
    .select('id');
  if (!error && (!updated || updated.length === 0)) {
    await admin.storage.from(BUCKET).remove([path]);
    return problem(404, 'course-not-found', 'Course not found', '클래스를 찾을 수 없습니다.');
  }
  if (error) {
    // 메타 갱신 실패 시 고아 파일이 남지 않도록 업로드를 되돌린다(materials와 동일).
    await admin.storage.from(BUCKET).remove([path]);
    return problemWithCause(
      500,
      'course-update-failed',
      'Course update failed',
      '썸네일을 저장하지 못했습니다.',
      error,
    );
  }

  // 교체 성공 후에야 이전 객체를 지운다(실패해도 새 커버는 이미 유효하므로 무시).
  const stale = ownedImageKey(course.thumbnail_url);
  if (stale && stale !== path) await admin.storage.from(BUCKET).remove([stale]);

  // DC-51 · 커버 이미지는 카탈로그 카드에 그대로 나간다.
  revalidateTag(CATALOG_TAG);

  return NextResponse.json({ thumbnailUrl: publicUrl });
}
