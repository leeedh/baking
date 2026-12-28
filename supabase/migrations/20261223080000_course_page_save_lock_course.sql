-- Codex 24차 리뷰: 첫 자동저장과 클래스 삭제가 겹치면, 존재 확인과 초안 INSERT 사이에 삭제가
-- 커밋돼 외래 키 오류로 저장 라우트가 500(page-save-failed)을 냈다. 의도한 응답은 404다.
-- 존재 확인을 클래스 행 잠금(KEY SHARE)으로 바꿔 삭제와 저장의 순서를 정한다. 나머지는
-- 20261221050000의 정의와 같다.

create or replace function public.save_course_page_draft(
  p_course_id uuid,
  p_sections  jsonb,
  p_expected  timestamptz,
  p_session   uuid,
  p_seq       bigint
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.course_page_drafts%rowtype;
  v_at  timestamptz;
begin
  -- 클래스 행을 KEY SHARE로 잠근다 — 삭제만 이 트랜잭션 뒤로 줄 세우고, 클래스 정보 수정은
  -- 막지 않는다. 잠그지 않으면 존재 확인 뒤·첫 초안 INSERT 전에 삭제가 커밋돼 외래 키 오류
  -- (500)가 난다. 이미 지워졌다면 여기서 not_found(404)다.
  perform 1 from public.courses where id = p_course_id for key share;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select * into v_row from public.course_page_drafts where course_id = p_course_id for update;

  if not found then
    if p_expected is not null then
      -- 있던 초안을 본 탭인데 행이 사라졌다(클래스 재생성 등) — 덮지 말고 새로 불러오게 한다.
      return jsonb_build_object('ok', false, 'reason', 'stale', 'updated_at', null);
    end if;
    v_at := clock_timestamp();
    insert into public.course_page_drafts (course_id, sections, updated_at, editor_session, editor_seq)
    values (p_course_id, p_sections, v_at, p_session, p_seq)
    on conflict (course_id) do nothing;
    if found then
      return jsonb_build_object('ok', true, 'updated_at', v_at);
    end if;
    -- 동시에 다른 요청이 먼저 만들었다 — 잠금 경로로 다시 판정한다.
    select * into v_row from public.course_page_drafts where course_id = p_course_id for update;
  end if;

  if v_row.editor_session is not distinct from p_session then
    if p_seq <= v_row.editor_seq then
      return jsonb_build_object('ok', false, 'reason', 'stale', 'updated_at', v_row.updated_at);
    end if;
  elsif p_expected is distinct from v_row.updated_at then
    return jsonb_build_object('ok', false, 'reason', 'stale', 'updated_at', v_row.updated_at);
  end if;

  v_at := clock_timestamp();
  update public.course_page_drafts
     set sections = p_sections, updated_at = v_at, editor_session = p_session, editor_seq = p_seq
   where course_id = p_course_id;
  return jsonb_build_object('ok', true, 'updated_at', v_at);
end;
$$;

revoke execute on function public.save_course_page_draft(uuid, jsonb, timestamptz, uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.save_course_page_draft(uuid, jsonb, timestamptz, uuid, bigint)
  to service_role;
