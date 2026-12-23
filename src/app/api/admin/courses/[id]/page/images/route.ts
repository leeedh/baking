import { assertSameOrigin } from '@/lib/api/origin';
import { problem, problemWithCause } from '@/lib/api/problem';
import { requireAdmin } from '@/lib/auth/require-admin';
import {
  COURSE_IMAGE_BUCKET,
  COURSE_IMAGE_EXT,
  COURSE_IMAGE_MAX_BYTES,
  COURSE_IMAGE_MAX_LABEL,
  pageImagePrefix,
  sniffImage,
} from '@/lib/storage/course-image';
import { safeStorageName } from '@/lib/storage/safe-name';
import { createAdminClient } from '@/lib/supabase/admin';
import { NextResponse } from 'next/server';
import { z } from 'zod';

/**
 * 상세페이지 섹션 사진 업로드. 파일만 올리고 URL을 돌려준다 — 어느 섹션에 붙일지는
 * 초안 저장(PUT ../)이 정하고, 스키마가 이 버킷의 pages/ 아래 URL만 받는다.
 *
 * DB를 쓰지 않으므로 캐시 무효화도 없다. 초안에서 뺀 사진은 버킷에 남는다(클래스
 * 삭제 시 pages/<courseId>/ 접두어째 정리된다).
 */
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
    .select('id')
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

  const path = `${pageImagePrefix(course.id)}${crypto.randomUUID()}-${safeStorageName(file.name, COURSE_IMAGE_EXT[mime], 'photo')}`;
  const { error } = await admin.storage
    .from(COURSE_IMAGE_BUCKET)
    .upload(path, file, { contentType: mime, upsert: false });
  if (error) {
    return problem(500, 'upload-failed', 'Upload failed', '이미지를 업로드하지 못했습니다.');
  }

  // 올리는 사이 다른 탭이 클래스를 지웠을 수 있다. 삭제는 행을 지운 **뒤** pages/<id>/를 비우므로,
  // 업로드가 끝난 지금 행이 있으면 이후 삭제가 이 사진도 치운다. 행이 없으면(또는 확인 못 하면)
  // 정리할 주인이 없는 공개 사진이 되니 여기서 지운다.
  const { data: still, error: recheckError } = await admin
    .from('courses')
    .select('id')
    .eq('id', course.id)
    .maybeSingle();
  if (recheckError || !still) {
    const { error: removeError } = await admin.storage.from(COURSE_IMAGE_BUCKET).remove([path]);
    // 클래스가 지워졌는데 이 사진을 못 지웠다 — 삭제 쪽 정리 작업은 업로드가 끝나기 전에 빈
    // 접두어를 보고 이미 끝났을 수 있다. 그러면 공개 사진이 영영 남으니 정리 작업을 다시 남긴다
    // (이미 남은 작업이 있으면 그대로 둔다).
    if (removeError && !recheckError) {
      const { error: enqueueError } = await admin
        .from('storage_cleanup_jobs')
        .upsert(
          { bucket: COURSE_IMAGE_BUCKET, prefix: pageImagePrefix(course.id) },
          { onConflict: 'bucket,prefix', ignoreDuplicates: true },
        );
      if (enqueueError) {
        console.error('[page-image] 고아 사진 정리 작업을 남기지 못함', path, enqueueError.message);
      }
    }
    if (recheckError) {
      return problemWithCause(
        500,
        'upload-failed',
        'Course recheck failed',
        '클래스 정보를 확인하지 못해 업로드를 취소했습니다. 잠시 후 다시 시도해 주세요.',
        recheckError,
      );
    }
    return problem(404, 'course-not-found', 'Course not found', '클래스를 찾을 수 없습니다.');
  }

  const url = admin.storage.from(COURSE_IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
  return NextResponse.json({ url });
}
