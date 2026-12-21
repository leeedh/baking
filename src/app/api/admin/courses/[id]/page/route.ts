import { assertSameOrigin } from '@/lib/api/origin';
import { problem, problemWithCause } from '@/lib/api/problem';
import { requireAdmin } from '@/lib/auth/require-admin';
import {
  CoursePageSchema,
  DraftRevisionSchema,
  pageImagesBelongTo,
} from '@/lib/course-page/schema';
import { createAdminClient } from '@/lib/supabase/admin';
import { NextResponse } from 'next/server';
import { z } from 'zod';

/**
 * 상세페이지 **초안** 저장 — 편집기의 자동저장이 부른다.
 *
 * 초안은 course_page_drafts에만 쓴다. courses를 건드리지 않으므로 카탈로그 캐시를
 * 무효화하지 않는다 — 공개 화면은 게시(./publish) 전까지 그대로다. 그래서 공개 중인
 * 클래스도 수강생 화면을 흔들지 않고 고칠 수 있다.
 *
 * 덮어쓰기는 DB 함수 `save_course_page_draft`가 버전 확인과 함께 한 트랜잭션에서 한다.
 * - 같은 탭(session)의 요청은 순번(seq)으로 순서를 정한다 — 창을 닫을 때 보내는 마지막
 *   저장이 진행 중인 저장을 앞질러 도착해도 옛 요청이 새 내용을 덮지 못한다.
 * - 다른 탭과는 `expectedUpdatedAt`(그 탭이 마지막으로 확인한 초안 시각)으로 겨룬다 —
 *   오래된 탭이 다른 탭이 저장한 최신 초안을 통째로 덮지 못하고 409를 받는다.
 */
const SaveBody = z.object({
  page: CoursePageSchema,
  expectedUpdatedAt: DraftRevisionSchema.nullable(),
  session: z.guid(),
  seq: z.number().int().positive(),
});

type SaveResult = { ok: boolean; reason?: string; updated_at?: string | null };

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;

  const denied = await requireAdmin();
  if (denied) return denied;

  const { id } = await params;
  if (!z.guid().safeParse(id).success) {
    return problem(400, 'invalid-request', 'Invalid course id', '잘못된 클래스 ID입니다.');
  }

  const parsed = SaveBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message;
    return problem(
      400,
      'invalid-request',
      'Invalid page',
      first
        ? `상세페이지 형식이 올바르지 않습니다: ${first}`
        : '상세페이지 형식이 올바르지 않습니다.',
    );
  }
  const { page, expectedUpdatedAt, session, seq } = parsed.data;

  // 스키마는 courseId를 모른다 — 다른 클래스 폴더의 사진은 여기서 막는다.
  if (!pageImagesBelongTo(page, id)) {
    return problem(
      400,
      'invalid-request',
      'Foreign image',
      '이 클래스에 업로드한 사진만 쓸 수 있습니다.',
    );
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('save_course_page_draft', {
    p_course_id: id,
    p_sections: page,
    // 생성 타입은 인자의 null 허용을 표현하지 못한다 — 함수는 null(초안을 아직 못 본 탭)을 받는다.
    p_expected: expectedUpdatedAt as string,
    p_session: session,
    p_seq: seq,
  });
  if (error || !data) {
    return problemWithCause(
      500,
      'page-save-failed',
      'Draft save failed',
      '상세페이지 초안을 저장하지 못했습니다.',
      error,
    );
  }

  const result = data as SaveResult;
  if (!result.ok) {
    if (result.reason === 'not_found') {
      return problem(404, 'course-not-found', 'Course not found', '클래스를 찾을 수 없습니다.');
    }
    return problem(
      409,
      'page-draft-stale',
      'Draft changed',
      '다른 창에서 초안이 저장됐습니다. 새로고침해 최신 초안을 불러온 뒤 이어서 고쳐 주세요.',
    );
  }

  return NextResponse.json({ updatedAt: result.updated_at });
}
