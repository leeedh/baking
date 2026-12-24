-- 상세페이지 초안을 운영자 세션에서 **읽기 전용**으로 좁힌다.
--
-- 초안 쓰기는 버전을 확인하는 service_role 경로(save_course_page_draft·publish_course_page)만
-- 거쳐야 한다. 기존 FOR ALL 정책 + authenticated의 기본 테이블 권한으로는 운영자가 Supabase에
-- 직접 붙어 sections만 바꾸고 updated_at은 그대로 둘 수 있었다 — 그러면 이미 확인한 버전으로
-- 미리보기·게시가 다른 내용을 통과시킨다. 미리보기는 운영자 세션으로 읽으므로 SELECT는 남긴다.

drop policy if exists course_page_drafts_admin_all on public.course_page_drafts;

create policy course_page_drafts_admin_select on public.course_page_drafts
  for select to authenticated using ((select private.is_admin()));

revoke insert, update, delete, truncate, references, trigger
  on public.course_page_drafts from authenticated;
