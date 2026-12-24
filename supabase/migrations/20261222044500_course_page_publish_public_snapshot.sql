-- 상세페이지 게시 — 공개본에 숨긴 섹션의 내용을 싣지 않는다.
--
-- courses.page_sections는 비로그인으로도 읽히는 열이다. 초안을 그대로 복사하면 숨긴 섹션의
-- 글·사진 주소가 공개 API 응답에 남는다(화면만 숨긴다). 그래서 라우트가 검증한 초안에서
-- 숨긴 섹션을 비운 공개본을 만들어 넘기고, 함수는 버전 확인 뒤 그 공개본을 쓴다.
-- 공개본은 라우트가 읽은 바로 그 버전(p_expected)으로 만든 것이라, 버전이 같을 때만 쓰면
-- 초안과 공개본이 어긋나지 않는다. 원본은 초안 테이블(관리자만 읽는다)에 남는다.

drop function if exists public.publish_course_page(uuid, timestamptz);

create or replace function public.publish_course_page(
  p_course_id uuid,
  p_expected  timestamptz,
  p_public    jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft public.course_page_drafts%rowtype;
begin
  perform 1 from public.courses where id = p_course_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select * into v_draft from public.course_page_drafts where course_id = p_course_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if v_draft.updated_at is distinct from p_expected then
    return jsonb_build_object('ok', false, 'reason', 'stale', 'updated_at', v_draft.updated_at);
  end if;

  update public.courses
     set page_sections = p_public,
         page_published_at = v_draft.updated_at,
         updated_at = now()
   where id = p_course_id;
  return jsonb_build_object('ok', true, 'published_at', v_draft.updated_at);
end;
$$;

revoke execute on function public.publish_course_page(uuid, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.publish_course_page(uuid, timestamptz, jsonb) to service_role;
