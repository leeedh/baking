-- 정리 작업에 다음 시도 시각을 둔다. 실패한 작업은 이 시각을 뒤로 미뤄(앱의 retryDelayMs)
-- 계속 실패하는 오래된 작업이 새 작업 앞을 영원히 막지 않게 한다. 대기열은 이 시각 순으로 읽고,
-- 아직 시각이 오지 않은 작업은 건너뛴다.

alter table public.storage_cleanup_jobs
  add column next_attempt_at timestamptz not null default now();

create index storage_cleanup_jobs_next_attempt_idx
  on public.storage_cleanup_jobs (next_attempt_at);
