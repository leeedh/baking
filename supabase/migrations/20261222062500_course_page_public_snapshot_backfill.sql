-- Codex 13차 리뷰: 20261222044500 이전의 publish_course_page는 초안을 그대로 복사해
-- 숨긴 섹션의 내용까지 courses.page_sections(anon 조회 가능)에 남겼다. 함수 교체는 앞으로의
-- 게시만 막으므로, 이미 저장된 공개본에서 숨긴 섹션을 빈 템플릿으로 바꾼다.
-- 지금 초안이 아니라 **저장된 공개본 자체**를 고친다 — 게시하지 않은 수정이 새어 나가지 않게.
-- 규칙은 앱의 publicSnapshot(src/lib/course-page/view.ts)과 같다: 숨긴 섹션은 종류의 빈 템플릿에
-- 톤만 유지하고 hidden=true. 아래 템플릿은 defaultCoursePage()와 같아야 한다(view.test.ts가 잠근다).

with blank as (
  select s ->> 'type' as type, s as section
  from jsonb_array_elements(
    -- BLANK_TEMPLATE_START
    '{"schemaVersion":1,"sections":[{"type":"hero","tone":"light","hidden":false},{"type":"gallery","tone":"white","hidden":false,"variant":"two","photos":[]},{"type":"skills","tone":"light","hidden":false,"variant":"left","photoUrl":null,"items":[]},{"type":"audience","tone":"dark","hidden":false,"variant":"cards","items":[]},{"type":"materials","tone":"white","hidden":false,"variant":"two","required":[],"optional":[]},{"type":"curriculum","tone":"light","hidden":false},{"type":"faq","tone":"white","hidden":false,"variant":"accordion","items":[]}]}'::jsonb
    -- BLANK_TEMPLATE_END
    -> 'sections'
  ) as s
)
update public.courses c
set page_sections = jsonb_set(
  c.page_sections,
  '{sections}',
  (
    select jsonb_agg(
      case
        when e.s -> 'hidden' = 'true'::jsonb and b.section is not null
          then b.section || jsonb_build_object(
            'tone', coalesce(e.s -> 'tone', b.section -> 'tone'),
            'hidden', true
          )
        else e.s
      end
      order by e.ord
    )
    from jsonb_array_elements(c.page_sections -> 'sections') with ordinality as e(s, ord)
    left join blank b on b.type = e.s ->> 'type'
  )
)
where jsonb_typeof(c.page_sections -> 'sections') = 'array'
  and exists (
    select 1
    from jsonb_array_elements(c.page_sections -> 'sections') as x
    where x -> 'hidden' = 'true'::jsonb
  );
