import { describe, expect, it } from 'vitest';
import { type CleanupJob, type CleanupOps, drainCleanupJobs, retryDelayMs } from './cleanup-jobs';

/** 접두어별 파일 목록을 가진 가짜 버킷. 묶음 크기는 batch. */
function fake(
  files: Record<string, number>,
  opts: {
    batch?: number;
    tick?: number;
    stuck?: string;
    listError?: string;
    finishError?: string;
  } = {},
) {
  const store = new Map(
    Object.entries(files).map(([p, n]) => [p, Array.from({ length: n }, (_, i) => `${p}${i}`)]),
  );
  const jobs: CleanupJob[] = Object.keys(files).map((p, i) => ({
    id: `j${i}`,
    bucket: 'course-images',
    prefix: p,
  }));
  let clock = 0;
  const finished: string[] = [];
  const failed: string[] = [];
  const ops: CleanupOps = {
    listJobs: async () =>
      opts.listError
        ? { jobs: [], error: opts.listError }
        : { jobs: jobs.filter((j) => !finished.includes(j.id)), error: null },
    listBatch: async (job) => ({
      paths: (store.get(job.prefix) ?? []).slice(0, opts.batch ?? 1000),
      error: null,
    }),
    remove: async (job, paths) => {
      clock += opts.tick ?? 0;
      if (job.prefix === opts.stuck) return { error: null }; // 지워지지 않는다
      store.set(
        job.prefix,
        (store.get(job.prefix) ?? []).filter((p) => !paths.includes(p)),
      );
      return { error: null };
    },
    finish: async (job) => {
      if (opts.finishError) return { error: opts.finishError };
      finished.push(job.id);
      return { error: null };
    },
    fail: async (job) => {
      failed.push(job.id);
    },
    now: () => clock,
  };
  return { ops, store, finished, failed };
}

describe('drainCleanupJobs', () => {
  it('묶음을 넘는 파일도 다 지우고 작업을 끝낸다', async () => {
    const f = fake({ 'pages/a/': 2500, 'pages/b/': 3 });
    const res = await drainCleanupJobs(f.ops, 100);
    expect(res).toEqual({ finished: 2, pending: 0, error: null });
    expect(f.store.get('pages/a/')).toEqual([]);
    expect(f.finished).toEqual(['j0', 'j1']);
  });

  it('시간 예산이 다하면 작업을 남긴다 — 다음 처리가 이어서 끝낸다', async () => {
    const f = fake({ 'pages/a/': 2500 }, { tick: 10 });
    const first = await drainCleanupJobs(f.ops, 10);
    expect(first).toEqual({ finished: 0, pending: 1, error: null });
    expect(f.finished).toEqual([]);
    expect(f.store.get('pages/a/')).toHaveLength(1500);

    const second = await drainCleanupJobs(f.ops, 1000);
    expect(second).toEqual({ finished: 1, pending: 0, error: null });
    expect(f.store.get('pages/a/')).toEqual([]);
  });

  it('진행이 없으면 실패로 기록하고 다음 작업으로 넘어간다', async () => {
    const f = fake({ 'pages/a/': 5, 'pages/b/': 2 }, { stuck: 'pages/a/' });
    const res = await drainCleanupJobs(f.ops, 100);
    expect(f.failed).toEqual(['j0']);
    expect(f.finished).toEqual(['j1']);
    expect(res).toEqual({ finished: 1, pending: 1, error: null });
  });

  it('비어 있는 접두어는 바로 끝낸다', async () => {
    const f = fake({ 'pages/a/': 0 });
    expect(await drainCleanupJobs(f.ops, 100)).toEqual({ finished: 1, pending: 0, error: null });
  });

  it('대기열을 읽지 못하면 빈 대기열과 구별해 오류를 돌려준다', async () => {
    const f = fake({ 'pages/a/': 3 }, { listError: 'boom' });
    expect(await drainCleanupJobs(f.ops, 100)).toEqual({ finished: 0, pending: 0, error: 'boom' });
  });

  it('파일은 다 지웠지만 작업 행을 못 지우면 끝난 것으로 세지 않고 실패로 남긴다', async () => {
    const f = fake({ 'pages/a/': 3 }, { finishError: 'row' });
    const res = await drainCleanupJobs(f.ops, 100);
    expect(res).toEqual({ finished: 0, pending: 1, error: null });
    expect(f.failed).toEqual(['j0']);
  });
});

describe('retryDelayMs', () => {
  it('1분부터 두 배씩 늘고 하루에서 멈춘다', () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(2)).toBe(120_000);
    expect(retryDelayMs(5)).toBe(16 * 60_000);
    expect(retryDelayMs(30)).toBe(24 * 60 * 60_000);
    expect(retryDelayMs(0)).toBe(60_000);
  });
});
