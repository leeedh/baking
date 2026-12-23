-- Codex 21차 리뷰: 짝이 맞지 않아 어느 언어 화면에도 그려지지 않는 항목(질문 없는 FAQ 답,
-- 이름 없는 배울 기술의 설명)이 공개본(courses.page_sections, anon 조회 가능)에 그대로 남았다.
-- 앱의 publicSnapshot(src/lib/course-page/view.ts)은 이제 그런 항목을 빼고, 남는 항목도
-- 어느 화면에서도 읽히지 않는 언어 값은 비운다(redactText). 이미 저장된 공개본을 같은 규칙으로
-- 고친다 — 지금 초안이 아니라 **저장된 공개본 자체**를 고친다(게시하지 않은 수정이 새지 않게).
--
-- 지원 로케일은 ko·en이다(src/i18n/routing.ts). 로케일 l 화면이 읽는 값은 l 값이 비어 있지 않으면
-- 그것, 아니면 ko다(pick). 저장값은 스키마가 trim하므로 빈 문자열 비교로 충분하다.

create function pg_temp.shown(t jsonb, l text) returns text
language sql immutable as $$
  select coalesce(nullif(t ->> l, ''), t ->> 'ko', '')
$$;

-- 그려지는 로케일(in_ko·in_en)에서 실제로 읽히는 값만 남긴다. ko는 빈 문자열로, en은 키째 뺀다.
create function pg_temp.redact(t jsonb, in_ko boolean, in_en boolean) returns jsonb
language sql immutable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'ko', case
            when in_ko or (in_en and coalesce(t ->> 'en', '') = '') then coalesce(t ->> 'ko', '')
            else ''
          end,
    'en', case when in_en and coalesce(t ->> 'en', '') <> '' then t ->> 'en' end
  ))
$$;

create function pg_temp.redact_section(s jsonb) returns jsonb
language sql immutable as $$
  select case
    when s ->> 'type' = 'skills' and jsonb_typeof(s -> 'items') = 'array' then
      jsonb_set(s, '{items}', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'name', pg_temp.redact(i -> 'name', k, e),
            'desc', pg_temp.redact(i -> 'desc', k, e)
          ) order by ord)
        from jsonb_array_elements(s -> 'items') with ordinality as x(i, ord)
        cross join lateral (
          select pg_temp.shown(i -> 'name', 'ko') <> '' as k,
                 pg_temp.shown(i -> 'name', 'en') <> '' as e
        ) r
        where k or e
      ), '[]'::jsonb))
    when s ->> 'type' = 'faq' and jsonb_typeof(s -> 'items') = 'array' then
      jsonb_set(s, '{items}', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'q', pg_temp.redact(i -> 'q', k, e),
            'a', pg_temp.redact(i -> 'a', k, e)
          ) order by ord)
        from jsonb_array_elements(s -> 'items') with ordinality as x(i, ord)
        cross join lateral (
          select pg_temp.shown(i -> 'q', 'ko') <> '' and pg_temp.shown(i -> 'a', 'ko') <> '' as k,
                 pg_temp.shown(i -> 'q', 'en') <> '' and pg_temp.shown(i -> 'a', 'en') <> '' as e
        ) r
        where k or e
      ), '[]'::jsonb))
    else s
  end
$$;

update public.courses c
set page_sections = jsonb_set(
  c.page_sections,
  '{sections}',
  (
    select jsonb_agg(pg_temp.redact_section(e.s) order by e.ord)
    from jsonb_array_elements(c.page_sections -> 'sections') with ordinality as e(s, ord)
  )
)
where jsonb_typeof(c.page_sections -> 'sections') = 'array'
  and (
    select jsonb_agg(pg_temp.redact_section(e.s) order by e.ord)
    from jsonb_array_elements(c.page_sections -> 'sections') with ordinality as e(s, ord)
  ) is distinct from c.page_sections -> 'sections';
