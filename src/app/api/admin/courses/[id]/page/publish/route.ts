import { assertSameOrigin } from '@/lib/api/origin';
import { problem, problemWithCause } from '@/lib/api/problem';
import { requireAdmin } from '@/lib/auth/require-admin';
import { CATALOG_TAG } from '@/lib/cache-tags';
import { pageImagesBelongTo, parseCoursePage } from '@/lib/course-page/schema';
import { sameRevision } from '@/lib/course-page/status';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';

/**
 * 상세페이지 **게시** — 초안을 공개본(courses.page_sections)으로 복사한다.
 *
 * 게시 대상은 서버에 저장된 초안이다 — 클라이언트가 보낸 **내용**을 공개하는 경로는 없다.
 * 본문에는 편집기가 게시 직전 저장(flush)으로 확인한 초안 **버전**(`expectedUpdatedAt`)만
 * 담긴다. 같은 클래스를 두 탭에서 열었을 때 운영자가 보던 것과 다른 탭의 초안이
 * 게시되지 않도록, 서버 초안과 버전이 다르면 복사하지 않고 409로 돌려보낸다.
 *
 * 게시 시각에는 지금이 아니라 **복사한 초안의 updated_at**을 기록한다. 그래야 읽은 뒤
 * 끼어든 자동저장이 있어도 그 초안이 더 새것으로 남아 "게시 안 된 수정 있음"이 뜬다.
 */
const PublishBody = z.object({ expectedUpdatedAt: z.string().min(1).max(64) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;

  const denied = await requireAdmin();
  if (denied) return denied;

  const { id } = await params;
  if (!z.guid().safeParse(id).success) {
    return problem(400, 'invalid-request', 'Invalid course id', '잘못된 클래스 ID입니다.');
  }

  const body = PublishBody.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return problem(
      400,
      'invalid-request',
      'Invalid request',
      '게시할 초안 버전이 없습니다. 새로고침 후 다시 시도해 주세요.',
    );
  }

  const admin = createAdminClient();
  const { data: draft } = await admin
    .from('course_page_drafts')
    .select('sections, updated_at')
    .eq('course_id', id)
    .maybeSingle();
  if (!draft) {
    return problem(
      409,
      'page-draft-missing',
      'No draft',
      '게시할 상세페이지 초안이 없습니다. 먼저 내용을 작성해 주세요.',
    );
  }

  if (!sameRevision(draft.updated_at, body.data.expectedUpdatedAt)) {
    return problem(
      409,
      'page-draft-stale',
      'Draft changed',
      '다른 창에서 초안이 바뀌었습니다. 새로고침해 최신 초안을 확인한 뒤 게시해 주세요.',
    );
  }

  // 저장 시점에 검증했어도 다시 본다 — 스키마가 바뀌었거나 DB가 직접 고쳐졌을 수 있다.
  const page = parseCoursePage(draft.sections);
  if (!page) {
    return problem(
      422,
      'page-invalid',
      'Invalid draft',
      '상세페이지 초안의 형식이 올바르지 않아 게시할 수 없습니다.',
    );
  }
  if (!pageImagesBelongTo(page, id)) {
    return problem(
      422,
      'page-invalid',
      'Foreign image',
      '이 클래스에 업로드한 사진만 쓸 수 있습니다.',
    );
  }

  const { data: course, error } = await admin
    .from('courses')
    .update({
      page_sections: page,
      page_published_at: draft.updated_at,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('id, page_published_at')
    .single();
  if (error || !course) {
    return problemWithCause(
      500,
      'page-publish-failed',
      'Publish failed',
      '상세페이지를 게시하지 못했습니다.',
      error,
    );
  }

  // DC-51 · 공개 상세(getPublicCourseDetail)가 page_sections를 캐시에서 읽는다.
  revalidateTag(CATALOG_TAG);

  return NextResponse.json({ publishedAt: course.page_published_at });
}
