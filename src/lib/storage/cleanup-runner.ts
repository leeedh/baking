import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { type CleanupJob, type DrainResult, drainCleanupJobs, retryDelayMs } from './cleanup-jobs';

/** 한 번에 집어 오는 작업 수. 예산 안에 못 끝낸 작업은 다음 처리로 넘어간다. */
const JOBS_PER_RUN = 20;

/**
 * 남은 Storage 정리 작업을 시간 예산(ms) 안에서 처리한다 — service_role 전용 테이블이라
 * 관리자 확인을 거친 서버 코드(클래스 삭제 라우트·정리 라우트)에서만 부를 것.
 *
 * 다음 시도 시각(next_attempt_at)이 지난 작업만 그 시각 순으로 집는다. 실패하면 시각을 뒤로
 * 미뤄 계속 실패하는 작업이 새 작업을 막지 않는다. 대기열을 못 읽으면 `error`를 돌려준다.
 */
export async function runStorageCleanup(budgetMs: number): Promise<DrainResult> {
  const admin = createAdminClient();
  const attempts = new Map<string, number>();
  const deadline = Date.now() + budgetMs;
  return drainCleanupJobs(
    {
      listJobs: async () => {
        const { data, error } = await admin
          .from('storage_cleanup_jobs')
          .select('id, bucket, prefix, attempts')
          .lte('next_attempt_at', new Date().toISOString())
          .order('next_attempt_at', { ascending: true })
          .order('id', { ascending: true })
          .limit(JOBS_PER_RUN);
        if (error) {
          console.error('[storage-cleanup] 작업 목록 실패', error.message);
          return { jobs: [], error: error.message };
        }
        for (const j of data ?? []) attempts.set(j.id, j.attempts);
        return {
          jobs: (data ?? []).map(({ id, bucket, prefix }) => ({ id, bucket, prefix })),
          error: null,
        };
      },
      listBatch: async (job: CleanupJob) => {
        const { data, error } = await admin.storage
          .from(job.bucket)
          .list(job.prefix.slice(0, -1), { limit: 1000 });
        if (error) return { paths: [], error: error.message };
        return { paths: (data ?? []).map((f) => `${job.prefix}${f.name}`), error: null };
      },
      remove: async (job, paths) => {
        const { error } = await admin.storage.from(job.bucket).remove(paths);
        return { error: error?.message ?? null };
      },
      finish: async (job) => {
        const { error } = await admin.from('storage_cleanup_jobs').delete().eq('id', job.id);
        if (error) console.error('[storage-cleanup] 작업 종료 실패', error.message);
        return { error: error?.message ?? null };
      },
      fail: async (job, message) => {
        console.error('[storage-cleanup] 정리 실패', job.prefix, message);
        const tried = (attempts.get(job.id) ?? 0) + 1;
        const { error } = await admin
          .from('storage_cleanup_jobs')
          .update({
            attempts: tried,
            last_error: message,
            next_attempt_at: new Date(Date.now() + retryDelayMs(tried)).toISOString(),
          })
          .eq('id', job.id);
        if (error) console.error('[storage-cleanup] 실패 기록 실패', error.message);
      },
      now: () => Date.now(),
    },
    deadline,
  );
}
