import { assertSameOrigin } from '@/lib/api/origin';
import { problem, problemWithCause } from '@/lib/api/problem';
import { requireAdmin } from '@/lib/auth/require-admin';
import { CATALOG_TAG } from '@/lib/cache-tags';
import { DraftRevisionSchema, pageImagesBelongTo, parseCoursePage } from '@/lib/course-page/schema';
import { sameRevision } from '@/lib/course-page/status';
import { publicSnapshot } from '@/lib/course-page/view';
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
const PublishBody = z.object({ expectedUpdatedAt: DraftRevisionSchema });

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
  const { data: draft, error: draftError } = await admin
    .from('course_page_drafts')
    .select('sections, updated_at')
    .eq('course_id', id)
    .maybeSingle();
  // 조회 실패를 "초안 없음"(409)으로 답하면 이미 저장한 운영자에게 다시 쓰라고 안내하게 된다.
  if (draftError) {
    return problemWithCause(
      500,
      'page-publish-failed',
      'Draft lookup failed',
      '상세페이지 초안을 읽지 못해 게시하지 않았습니다. 잠시 후 다시 시도해 주세요.',
      draftError,
    );
  }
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

  // 검사와 복사를 한 트랜잭션에서 — 클래스 행을 잠가 같은 클래스의 게시를 한 줄로 세운다.
  // 함수에는 **편집기가 보낸 버전 문자열을 그대로** 넘겨 DB가 timestamptz(마이크로초)로 비교하게
  // 한다. 위의 sameRevision도 마이크로초로 보지만, 최종 판정을 DB에 두면 편집기가 확인한 초안,
  // 여기서 검증한 초안, 함수가 복사하는 초안이 모두 같은 버전임이 보장된다(그 사이 저장이 끼면
  // stale). 공개본은 숨긴 섹션의 내용을 비운 사본이다(공개 열이라 숨긴 글·사진이 새지 않게).
  // 사본은 위에서 읽은 버전으로 만들었고, 함수가 같은 버전일 때만 쓰므로 어긋날 수 없다.
  const { data, error } = await admin.rpc('publish_course_page', {
    p_course_id: id,
    p_expected: body.data.expectedUpdatedAt,
    p_public: publicSnapshot(page),
  });
  if (error || !data) {
    return problemWithCause(
      500,
      'page-publish-failed',
      'Publish failed',
      '상세페이지를 게시하지 못했습니다.',
      error,
    );
  }
  const result = data as { ok: boolean; reason?: string; published_at?: string };
  if (!result.ok) {
    if (result.reason === 'not_found') {
      return problem(404, 'course-not-found', 'Course not found', '클래스를 찾을 수 없습니다.');
    }
    return problem(
      409,
      result.reason === 'missing' ? 'page-draft-missing' : 'page-draft-stale',
      'Draft changed',
      '다른 창에서 초안이 바뀌었습니다. 새로고침해 최신 초안을 확인한 뒤 게시해 주세요.',
    );
  }

  // DC-51 · 공개 상세(getPublicPageSections)가 page_sections를 캐시에서 읽는다.
  revalidateTag(CATALOG_TAG);

  return NextResponse.json({ publishedAt: result.published_at });
}
