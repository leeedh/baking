/**
 * 행 상한을 넘는 결과도 모두 읽는다. 쪽 크기를 가정하지 않고 받은 만큼 건너뛴다 — 서버의
 * max_rows가 요청한 쪽보다 작아도 중간에 멈추지 않는다.
 *
 * 각 쪽에 함께 오는 전체 행 수(`count`)에 닿으면 바로 멈춘다 — 빈 쪽을 확인하려고 한 번 더
 * 왕복하지 않는다(차시가 한 개뿐인 상세도 두 번 순차 조회하던 문제). 전체 수가 없으면(null)
 * 예전처럼 빈 쪽이 올 때까지 읽는다.
 * 순서가 안정적이도록 호출부가 유일한 정렬 키를 붙여야 한다.
 */
export type PageResult<T> = {
  data: T[] | null;
  error: { message: string; code?: string } | null;
  count?: number | null;
};

export const PAGE_SIZE = 1000;

export async function selectAllPages<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
): Promise<{ data: T[]; error: { message: string; code?: string } | null }> {
  const rows: T[] = [];
  for (;;) {
    const { data, error, count } = await page(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) return { data: rows, error };
    if (!data || data.length === 0) return { data: rows, error: null };
    rows.push(...data);
    if (typeof count === 'number' && rows.length >= count) return { data: rows, error: null };
  }
}
