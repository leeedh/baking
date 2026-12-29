/** 운영자 대시보드 강의 목록의 정렬. 화면에서 고르는 값이 곧 키다. */
export const ADMIN_SORTS = [
  { key: 'revenue-desc', label: '매출 높은 순' },
  { key: 'revenue-asc', label: '매출 낮은 순' },
  { key: 'created-desc', label: '최근 등록 순' },
  { key: 'created-asc', label: '오래된 등록 순' },
  { key: 'price-desc', label: '판매가 높은 순' },
  { key: 'price-asc', label: '판매가 낮은 순' },
  { key: 'sales-desc', label: '판매 수량 많은 순' },
  { key: 'sales-asc', label: '판매 수량 적은 순' },
] as const;

export type AdminSortKey = (typeof ADMIN_SORTS)[number]['key'];

interface Sortable {
  createdAt: string;
  revenue: number;
  price: number;
  salesCount: number;
}

const FIELD = { revenue: 'revenue', price: 'price', sales: 'salesCount' } as const;

export function sortAdminClasses<T extends Sortable>(rows: T[], key: AdminSortKey): T[] {
  const [by, dir] = key.split('-') as ['revenue' | 'price' | 'sales' | 'created', 'asc' | 'desc'];
  const sign = dir === 'asc' ? 1 : -1;
  // ISO 문자열(같은 오프셋)은 사전순이 곧 시간순이다.
  const byCreated = (a: T, b: T) => a.createdAt.localeCompare(b.createdAt);
  return rows.slice().sort((a, b) => {
    if (by === 'created') return sign * byCreated(a, b);
    return sign * (a[FIELD[by]] - b[FIELD[by]]) || -byCreated(a, b);
  });
}

/** 표 머리글의 `aria-sort`. 정렬 중인 열에만 값을 준다. */
export function ariaSortFor(
  column: 'revenue' | 'price' | 'sales' | 'created',
  key: AdminSortKey,
): 'ascending' | 'descending' | undefined {
  const [by, dir] = key.split('-');
  if (by !== column) return undefined;
  return dir === 'asc' ? 'ascending' : 'descending';
}
