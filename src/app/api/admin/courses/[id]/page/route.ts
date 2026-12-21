import { assertSameOrigin } from '@/lib/api/origin';
import { problem, problemWithCause } from '@/lib/api/problem';
import { requireAdmin } from '@/lib/auth/require-admin';
import { CoursePageSchema, pageImagesBelongTo } from '@/lib/course-page/schema';
import { createAdminClient } from '@/lib/supabase/admin';
import { NextResponse } from 'next/server';
import { z } from 'zod';

/**
 * 상세페이지 **초안** 저장 — 편집기의 자동저장이 부른다.
 *
 * 초안은 course_page_drafts에만 쓴다. courses를 건드리지 않으므로 카탈로그 캐시를
 * 무효화하지 않는다 — 공개 화면은 게시(./publish) 전까지 그대로다. 그래서 공개 중인
 * 클래스도 수강생 화면을 흔들지 않고 고칠 수 있다.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;

  const denied = await requireAdmin();
  if (denied) return denied;

  const { id } = await params;
  if (!z.guid().safeParse(id).success) {
    return problem(400, 'invalid-request', 'Invalid course id', '잘못된 클래스 ID입니다.');
  }

  const parsed = CoursePageSchema.safeParse(await request.json().catch(() => null));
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
  // 스키마는 courseId를 모른다 — 다른 클래스 폴더의 사진은 여기서 막는다.
  if (!pageImagesBelongTo(parsed.data, id)) {
    return problem(
      400,
      'invalid-request',
      'Foreign image',
      '이 클래스에 업로드한 사진만 쓸 수 있습니다.',
    );
  }

  const admin = createAdminClient();
  const { data: course } = await admin.from('courses').select('id').eq('id', id).maybeSingle();
  if (!course) {
    return problem(404, 'course-not-found', 'Course not found', '클래스를 찾을 수 없습니다.');
  }

  // updated_at은 서버 시계로 찍는다 — 게시 상태 판정(lib/course-page/status)이 이 값을
  // 게시 시각과 비교한다. upsert의 default now()는 insert에만 적용되므로 명시한다.
  const { data, error } = await admin
    .from('course_page_drafts')
    .upsert({ course_id: id, sections: parsed.data, updated_at: new Date().toISOString() })
    .select('updated_at')
    .single();
  if (error || !data) {
    return problemWithCause(
      500,
      'page-save-failed',
      'Draft save failed',
      '상세페이지 초안을 저장하지 못했습니다.',
      error,
    );
  }

  return NextResponse.json({ updatedAt: data.updated_at });
}
