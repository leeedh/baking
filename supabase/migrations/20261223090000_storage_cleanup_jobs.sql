-- 클래스 삭제 뒤 남는 Storage 파일 정리를 재시도 가능한 작업으로 남긴다.
--
-- 상세페이지 섹션 사진(pages/<courseId>/)은 교체·삭제로 개수 제한 없이 쌓인다. 삭제 요청 안에서
-- 전부 지우다 함수 시간 한도를 넘기면 행은 이미 지워져 재시도가 404로 끝나고 남은 공개 파일을
-- 치울 길이 없다. 그래서 행 삭제와 **같은 트랜잭션에서** 트리거가 정리 작업을 남기고, 앱은
-- 시간 예산 안에서 묶음으로 처리하다 비면 작업을 지운다(lib/storage/cleanup-jobs.ts).

create table public.storage_cleanup_jobs (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  prefix text not null check (prefix like '%/' and prefix <> '/'),
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_error text,
  unique (bucket, prefix)
);

comment on table public.storage_cleanup_jobs is
  '삭제된 클래스의 Storage 접두어 정리 작업. service_role 전용(RLS 켜고 정책 없음).';

-- 운영자 세션·익명에게는 열지 않는다 — service_role만(RLS 우회) 읽고 쓴다.
alter table public.storage_cleanup_jobs enable row level security;
revoke all on public.storage_cleanup_jobs from anon, authenticated;

create or replace function private.enqueue_course_storage_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.storage_cleanup_jobs (bucket, prefix)
  values ('course-images', 'pages/' || lower(old.id::text) || '/')
  on conflict (bucket, prefix) do nothing;
  return old;
end;
$$;

revoke all on function private.enqueue_course_storage_cleanup() from public, anon, authenticated;

create trigger courses_enqueue_storage_cleanup
  after delete on public.courses
  for each row execute function private.enqueue_course_storage_cleanup();
