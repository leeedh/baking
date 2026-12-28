-- 카테고리를 운영자가 관리하는 테이블로 옮기고, 강의별 추천 진단 대상을 저장한다.
-- courses.category는 지금처럼 한국어 이름을 담는다 — FK로 이름 변경은 따라 바뀌고,
-- 사용 중인 카테고리는 지울 수 없다.

create table public.course_categories (
  id         uuid        primary key default gen_random_uuid(),
  name_ko    text        not null unique
                         check (name_ko = btrim(name_ko) and length(name_ko) between 1 and 80),
  name_en    text        not null default '' check (length(name_en) <= 80),
  sort_order integer     not null default 0,
  created_at timestamptz not null default now()
);

alter table public.course_categories enable row level security;
create policy "course_categories_select_all" on public.course_categories
  for select using (true);
-- 쓰기는 운영자 API(service_role)만.
revoke all on public.course_categories from anon, authenticated;
grant select on public.course_categories to anon, authenticated;
grant select, insert, update, delete on public.course_categories to service_role;

insert into public.course_categories (name_ko, name_en, sort_order) values
  ('정통 프렌치 디저트', 'Authentic French Desserts', 0),
  ('클래식 구움과자',   'Classic Baked Goods',       1),
  ('모던 타르트',       'Modern Tarts',              2);

update public.courses set category = nullif(btrim(category), '')
 where category is distinct from nullif(btrim(category), '');

insert into public.course_categories (name_ko, sort_order)
select distinct category, 100 from public.courses where category is not null
on conflict (name_ko) do nothing;

alter table public.courses
  add constraint courses_category_fkey foreign key (category)
  references public.course_categories (name_ko) on update cascade on delete restrict;
create index idx_courses_category on public.courses (category);

-- 추천 진단 대상 -------------------------------------------------------------
alter table public.courses
  add column quiz_levels text[] not null default '{}'
    check (quiz_levels <@ array['beginner', 'hobbyist', 'expert']::text[]),
  add column quiz_tastes text[] not null default '{}'
    check (quiz_tastes <@ array['sweet', 'butter', 'french']::text[]);

-- 기존 3개 강의는 코드에 고정돼 있던 대상을 옮겨 적는다. 매칭 규칙은 취향을 우선하도록 바뀌어,
-- 예전에 숙련도 '현직'이면 무조건 타르트였던 답이 이제 취향에 맞는 강의로 간다.
update public.courses set quiz_levels = '{beginner,hobbyist}', quiz_tastes = '{sweet}'
 where slug = 'class-macarons';
update public.courses set quiz_levels = '{beginner,hobbyist}', quiz_tastes = '{butter}'
 where slug = 'class-cookies';
update public.courses set quiz_levels = '{expert}', quiz_tastes = '{french}'
 where slug = 'class-tart';

create or replace view public.course_catalog
with (security_invoker = on) as
select
  c.id, c.slug, c.title, c.description, c.thumbnail_url, c.price_krw, c.list_price_krw,
  c.currency, c.category, c.level, c.tags, c.instructor_title, c.created_at, c.updated_at,
  coalesce((select round(avg(r.rating), 1) from public.reviews r where r.course_id = c.id), 0)::numeric(3,1) as rating,
  (select count(*) from public.reviews r where r.course_id = c.id)::integer as review_count,
  s.students_count,
  s.duration_sec,
  s.lesson_count,
  c.quiz_levels,
  c.quiz_tastes
from public.courses c
cross join lateral private.course_public_stats(c.id) s
where c.status = 'published';

-- 카테고리 순서 저장 ----------------------------------------------------------
-- 한 문장이라 전부 바뀌거나 하나도 안 바뀐다. sort_order만 고쳐 동시에 한 이름 수정을 되돌리지 않는다.
create function public.reorder_course_categories(p_ids uuid[])
returns void language sql security invoker set search_path = '' as $$
  update public.course_categories as c
     set sort_order = t.ord - 1
    from unnest(p_ids) with ordinality as t(id, ord)
   where c.id = t.id;
$$;
revoke execute on function public.reorder_course_categories(uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_course_categories(uuid[]) to service_role;
