-- Codex 22차 리뷰: 배울 기술 항목이 어느 언어 화면에도 그려지지 않으면 섹션째 빠지는데
-- (viewHasContent), 옆 사진 주소는 공개본(courses.page_sections, anon 조회 가능)에 남았다.
-- 앱의 publicSnapshot은 이제 그려지는 기술이 없으면 photoUrl을 비운다. 이미 저장된 공개본에도
-- 같은 규칙을 적용한다 — 저장된 공개본 자체를 고친다(게시하지 않은 초안은 건드리지 않는다).
--
-- 기술 항목은 이름이 보이는 로케일이 하나라도 있어야 그려진다. 지원 로케일은 ko·en이고 en 화면은
-- en 값이 비면 ko로 폴백하므로, "en 화면에서 이름이 보인다"가 곧 "어느 화면에서든 보인다"다.

update public.courses c
set page_sections = jsonb_set(
  c.page_sections,
  '{sections}',
  (
    select jsonb_agg(
      case
        when e.s ->> 'type' = 'skills'
          and coalesce(e.s -> 'photoUrl', 'null'::jsonb) <> 'null'::jsonb
          and not exists (
            select 1
            from jsonb_array_elements(
              case when jsonb_typeof(e.s -> 'items') = 'array' then e.s -> 'items' else '[]'::jsonb end
            ) as i
            where coalesce(nullif(i -> 'name' ->> 'en', ''), i -> 'name' ->> 'ko', '') <> ''
          )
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
    where x ->> 'type' = 'skills'
      and coalesce(x -> 'photoUrl', 'null'::jsonb) <> 'null'::jsonb
      and not exists (
        select 1
        from jsonb_array_elements(
          case when jsonb_typeof(x -> 'items') = 'array' then x -> 'items' else '[]'::jsonb end
        ) as i
        where coalesce(nullif(i -> 'name' ->> 'en', ''), i -> 'name' ->> 'ko', '') <> ''
      )
  );
