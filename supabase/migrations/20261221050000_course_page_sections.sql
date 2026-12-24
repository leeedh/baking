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
  updated_at timestamptz not null default now(),
  -- 같은 탭(편집 세션)이 보낸 저장의 순서. 창을 닫을 때 보내는 마지막 저장이 진행 중인
  -- 저장을 기다리지 않고 바로 나가도, 늦게 도착한 옛 요청이 새 내용을 덮지 않게 한다.
  editor_session uuid,
  editor_seq     bigint      not null default 0
);

alter table public.course_page_drafts enable row level security;

-- DC-114: 새 정책은 private.* 헬퍼를 참조한다. 쓰기는 service_role 라우트가 하지만
-- RLS를 백스톱으로 둔다(운영자 외에는 읽기조차 불가).
create policy course_page_drafts_admin_all on public.course_page_drafts
  for all using ((select private.is_admin())) with check ((select private.is_admin()));

revoke all on public.course_page_drafts from anon;

-- -----------------------------------------------------------------------------
-- 초안 저장 — 버전 확인과 덮어쓰기를 한 트랜잭션에서.
--
-- 행을 잠근 뒤 아래 둘 중 하나일 때만 쓴다.
--   · 같은 편집 세션이고 순번이 더 크다 → 같은 탭 안의 순서(keepalive가 앞질러도 안전)
--   · 다른 세션이고 p_expected가 현재 updated_at과 같다 → 다른 탭의 저장을 본 뒤의 수정
-- 아니면 stale — 오래된 탭이 다른 탭이 저장한 최신 초안을 통째로 덮지 못한다.
-- updated_at은 clock_timestamp()로 찍어 한 트랜잭션 안에서도 단조 증가하게 한다.
-- 호출자는 service_role 라우트뿐이라 invoker 권한으로 충분하다(DEFINER 불필요).
-- -----------------------------------------------------------------------------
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
  if not exists (select 1 from public.courses where id = p_course_id) then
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

-- -----------------------------------------------------------------------------
-- 게시 — 버전 확인과 공개본 복사를 한 트랜잭션에서.
--
-- 클래스 행을 먼저 잠가 같은 클래스의 게시를 한 줄로 세운다. 그래서 버전 A를 읽고 멈춘
-- 요청이 그 사이 게시된 B를 A로 되돌리지 못한다(초안이 B로 바뀌어 stale).
-- 앱(라우트)이 같은 updated_at의 초안을 미리 검증했으므로 여기서는 버전만 본다.
-- -----------------------------------------------------------------------------
create or replace function public.publish_course_page(
  p_course_id uuid,
  p_expected  timestamptz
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
     set page_sections = v_draft.sections,
         page_published_at = v_draft.updated_at,
         updated_at = now()
   where id = p_course_id;
  return jsonb_build_object('ok', true, 'published_at', v_draft.updated_at);
end;
$$;

revoke execute on function public.publish_course_page(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.publish_course_page(uuid, timestamptz) to service_role;
