-- =============================================================================
-- 강사 직접 제작형 상세페이지 (섹션 블록)
--
-- 공개본은 courses.page_sections에, 초안은 운영자 전용 course_page_drafts에 둔다.
--
-- · 공개본은 기존 courses_select_published RLS를 그대로 따른다 — 게시된 클래스의
--   공개본만 anon에게 보인다(courses에는 컬럼 단위 GRANT가 없어 새 컬럼도 동일).
-- · 초안을 courses와 분리하는 이유: 자동저장이 카탈로그 캐시 대상 테이블(courses)을
--   건드리지 않게 하기 위해서다. 저장마다 CATALOG_TAG를 무효화하지 않는다
--   (src/lib/cache-tags.test.ts의 감시 대상은 courses·lessons·reviews).
-- · 게시(POST /api/admin/courses/[id]/page/publish)만 courses를 쓰고 캐시를 무효화한다.
-- =============================================================================

alter table public.courses
  add column if not exists page_sections jsonb,
  add column if not exists page_published_at timestamptz;

create table if not exists public.course_page_drafts (
  course_id  uuid primary key references public.courses(id) on delete cascade,
  sections   jsonb       not null,
  updated_at timestamptz not null default now()
);

alter table public.course_page_drafts enable row level security;

-- DC-114: 새 정책은 private.* 헬퍼를 참조한다. 쓰기는 service_role 라우트가 하지만
-- RLS를 백스톱으로 둔다(운영자 외에는 읽기조차 불가).
create policy course_page_drafts_admin_all on public.course_page_drafts
  for all using ((select private.is_admin())) with check ((select private.is_admin()));

revoke all on public.course_page_drafts from anon;
