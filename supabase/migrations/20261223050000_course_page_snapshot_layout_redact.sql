-- Codex 20차 리뷰: 20261222062500 백필은 숨긴 섹션만 비웠다. 앱의 publicSnapshot
-- (src/lib/course-page/view.ts)은 이제 배치가 그리지 않는 사진도 공개본에서 뺀다 —
--   · gallery 'single' 배치: 첫 사진만 남긴다(렌더러가 slice(0, 1)만 그린다)
--   · skills 'list' 배치: photoUrl을 비운다(렌더러가 사진을 그리지 않는다)
-- 이 규칙은 다음 게시부터만 적용되므로, 이미 저장된 공개본(courses.page_sections, anon 조회 가능)을
-- 같은 규칙으로 고친다. 지금 초안이 아니라 **저장된 공개본 자체**를 고친다 — 게시하지 않은 수정이 새지 않게.

update public.courses c
set page_sections = jsonb_set(
  c.page_sections,
  '{sections}',
  (
    select jsonb_agg(
      case
        when e.s ->> 'type' = 'gallery'
          and e.s ->> 'variant' = 'single'
          and jsonb_typeof(e.s -> 'photos') = 'array'
          and jsonb_array_length(e.s -> 'photos') > 1
          then jsonb_set(e.s, '{photos}', jsonb_build_array(e.s -> 'photos' -> 0))
        when e.s ->> 'type' = 'skills'
          and e.s ->> 'variant' = 'list'
          and coalesce(e.s -> 'photoUrl', 'null'::jsonb) <> 'null'::jsonb
          then jsonb_set(e.s, '{photoUrl}', 'null'::jsonb)
        else e.s
      end
      order by e.ord
    )
    from jsonb_array_elements(c.page_sections -> 'sections') with ordinality as e(s, ord)
  )
)
where jsonb_typeof(c.page_sections -> 'sections') = 'array'
  and exists (
    select 1
    from jsonb_array_elements(c.page_sections -> 'sections') as x
    where (
        x ->> 'type' = 'gallery'
        and x ->> 'variant' = 'single'
        and jsonb_typeof(x -> 'photos') = 'array'
        and jsonb_array_length(x -> 'photos') > 1
      )
      or (
        x ->> 'type' = 'skills'
        and x ->> 'variant' = 'list'
        and coalesce(x -> 'photoUrl', 'null'::jsonb) <> 'null'::jsonb
      )
  );
