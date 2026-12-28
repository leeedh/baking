-- 운영자 대시보드에 강의 등록일 표시·정렬. 뷰의 컬럼은 끝에만 더할 수 있다.
-- security_invoker와 anon 권한 회수(20260918063055)는 그대로 유지된다.
create or replace view public.admin_course_stats
with (security_invoker = on) as
  select
    c.id              as course_id,
    c.title,
    c.instructor_title,
    c.price_krw,
    c.list_price_krw,
    c.status,
    (select count(*) from public.orders o
       where o.course_id = c.id and o.status = 'paid')                          as sales_count,
    coalesce((select sum(o.amount_krw) from public.orders o
       where o.course_id = c.id and o.status = 'paid'), 0)                       as gross_krw,
    (select count(*) from public.enrollments e
       where e.course_id = c.id and e.status = 'active')                         as active_enrollments,
    coalesce((
      select avg(
        case when lc.total = 0 then 0
             else (
               select count(*)
               from public.progress p
               join public.lessons l on l.id = p.lesson_id
               where l.course_id = c.id and p.user_id = e.user_id and p.completed
             )::numeric / lc.total
        end
      )
      from public.enrollments e
      cross join (select count(*) as total from public.lessons where course_id = c.id) lc
      where e.course_id = c.id and e.status = 'active'
    ), 0) as avg_completion,
    c.created_at
  from public.courses c;
