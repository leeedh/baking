import { describe, expect, it } from 'vitest';
import { type PageResult, selectAllPages } from './select-all-pages';

/** 행 상한(cap)이 있는 가짜 서버 — 호출된 범위를 기록한다. */
function fakeServer(total: number, cap: number, withCount = true) {
  const all = Array.from({ length: total }, (_, i) => i);
  const calls: Array<[number, number]> = [];
  const page = async (from: number, to: number): Promise<PageResult<number>> => {
    calls.push([from, to]);
    const end = Math.min(to + 1, from + cap);
    return { data: all.slice(from, end), error: null, count: withCount ? total : null };
  };
  return { page, calls };
}

describe('selectAllPages', () => {
  it('전체 수에 닿으면 빈 쪽을 확인하지 않는다 — 한 번에 다 오면 한 번만 조회', async () => {
    const s = fakeServer(5, 1000);
    const res = await selectAllPages(s.page);
    expect(res.data).toEqual([0, 1, 2, 3, 4]);
    expect(s.calls).toHaveLength(1);
  });

  it('행이 없으면 한 번만 조회', async () => {
    const s = fakeServer(0, 1000);
    const res = await selectAllPages(s.page);
    expect(res.data).toEqual([]);
    expect(s.calls).toHaveLength(1);
  });

  it('서버 상한이 쪽보다 작아도 끝까지 읽는다', async () => {
    const s = fakeServer(2500, 1000);
    const res = await selectAllPages(s.page);
    expect(res.data).toHaveLength(2500);
    expect(s.calls).toHaveLength(3);

    const small = fakeServer(25, 10);
    const r2 = await selectAllPages(small.page);
    expect(r2.data).toEqual(Array.from({ length: 25 }, (_, i) => i));
    expect(small.calls).toHaveLength(3);
  });

  it('전체 수가 없으면 빈 쪽이 올 때까지 읽는다', async () => {
    const s = fakeServer(5, 1000, false);
    const res = await selectAllPages(s.page);
    expect(res.data).toHaveLength(5);
    expect(s.calls).toHaveLength(2);
  });

  it('오류는 그때까지 읽은 행과 함께 돌려준다', async () => {
    let n = 0;
    const res = await selectAllPages<number>(async () => {
      n += 1;
      return n === 1
        ? { data: [1, 2], error: null, count: 10 }
        : { data: null, error: { message: 'boom' } };
    });
    expect(res.data).toEqual([1, 2]);
    expect(res.error?.message).toBe('boom');
  });
});
