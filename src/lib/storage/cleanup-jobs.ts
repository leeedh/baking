/**
 * 삭제된 클래스의 Storage 정리 작업 처리 — 판정 로직만(DB·Storage는 주입). 테스트 대상.
 *
 * 작업(`storage_cleanup_jobs`)은 클래스 행 삭제와 같은 트랜잭션에서 트리거가 남긴다. 여기서는
 * **시간 예산 안에서** 접두어의 파일을 묶음으로 지우고, 비었을 때만 작업을 끝낸다(행 삭제).
 * 예산이 다하면 작업을 그대로 남겨 다음 처리(다음 클래스 삭제·운영자 대시보드)가 이어 간다 —
 * 삭제 요청이 시간 한도를 넘겨 남은 공개 파일을 치울 길이 없어지던 문제.
 *
 * 지운 묶음은 다음 목록에서 빠지므로 매번 처음부터 읽는다. 같은 묶음이 또 나오면(진행 없음)
 * 오류로 기록하고 다음 작업으로 넘어간다 — 무한 반복하지 않는다. 실패한 작업은 다음 시도 시각을
 * 뒤로 미뤄(`retryDelayMs`) 계속 실패하는 작업이 새 작업 앞을 막지 않게 한다.
 */
export type CleanupJob = { id: string; bucket: string; prefix: string };

export type CleanupOps = {
  /** 지금 시도할 작업(다음 시도 시각이 지난 것, 그 시각 순). 읽지 못하면 error. */
  listJobs: () => Promise<{ jobs: CleanupJob[]; error: string | null }>;
  /** 접두어 아래 파일의 전체 경로 한 묶음. */
  listBatch: (job: CleanupJob) => Promise<{ paths: string[]; error: string | null }>;
  remove: (job: CleanupJob, paths: string[]) => Promise<{ error: string | null }>;
  /** 다 지웠다 — 작업 행을 없앤다. 못 지우면 error(작업은 아직 대기열에 있다). */
  finish: (job: CleanupJob) => Promise<{ error: string | null }>;
  /** 이번에는 못 끝냈다(오류·진행 없음) — 시도 횟수·오류를 남기고 다음 시도를 미룬다. */
  fail: (job: CleanupJob, message: string) => Promise<void>;
  now: () => number;
};

/** `error`가 있으면 대기열을 읽지 못했다는 뜻이다 — 빈 대기열(0/0)과 구별한다. */
export type DrainResult = { finished: number; pending: number; error: string | null };

/** 실패 n번째(1부터) 뒤 다음 시도까지의 대기 — 1분부터 두 배씩, 최대 하루. */
export function retryDelayMs(attempts: number): number {
  const minute = 60_000;
  const day = 24 * 60 * minute;
  const n = Math.max(1, Math.floor(attempts));
  return Math.min(day, minute * 2 ** Math.min(n - 1, 20));
}

export async function drainCleanupJobs(ops: CleanupOps, deadline: number): Promise<DrainResult> {
  const { jobs, error } = await ops.listJobs();
  if (error) return { finished: 0, pending: 0, error };
  let finished = 0;
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    let previous = '';
    for (;;) {
      if (ops.now() >= deadline) return { finished, pending: jobs.length - finished, error: null };
      const batch = await ops.listBatch(job);
      if (batch.error) {
        await ops.fail(job, batch.error);
        break;
      }
      if (batch.paths.length === 0) {
        const done = await ops.finish(job);
        // 행이 남았으면 아직 대기열에 있다 — 끝난 것으로 세지 않는다.
        if (done.error) await ops.fail(job, done.error);
        else finished += 1;
        break;
      }
      const signature = batch.paths.join('|');
      if (signature === previous) {
        await ops.fail(job, `삭제가 진행되지 않음(${batch.paths.length}개)`);
        break;
      }
      previous = signature;
      const removed = await ops.remove(job, batch.paths);
      if (removed.error) {
        await ops.fail(job, removed.error);
        break;
      }
    }
  }
  return { finished, pending: jobs.length - finished, error: null };
}
