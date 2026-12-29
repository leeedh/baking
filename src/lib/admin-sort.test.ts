import { describe, expect, it } from 'vitest';
import { ADMIN_SORTS, ariaSortFor, sortAdminClasses } from './admin-sort';

const row = (
  id: string,
  createdAt: string,
  revenue: number,
  price: number,
  salesCount: number,
) => ({
  id,
  createdAt,
  revenue,
  price,
  salesCount,
});

const rows = [
  row('a', '2026-01-02T00:00:00+00:00', 100, 30, 1),
  row('b', '2026-03-01T00:00:00+00:00', 300, 10, 3),
  row('c', '2026-02-01T00:00:00+00:00', 200, 20, 2),
];

const order = (key: Parameters<typeof sortAdminClasses>[1]) =>
  sortAdminClasses(rows, key)
    .map((r) => r.id)
    .join('');

describe('운영자 강의 목록 정렬', () => {
  it('등록일·매출·판매가·판매 수량을 양방향으로 정렬한다', () => {
    expect(order('created-desc')).toBe('bca');
    expect(order('created-asc')).toBe('acb');
    expect(order('revenue-desc')).toBe('bca');
    expect(order('revenue-asc')).toBe('acb');
    expect(order('price-desc')).toBe('acb');
    expect(order('price-asc')).toBe('bca');
    expect(order('sales-desc')).toBe('bca');
    expect(order('sales-asc')).toBe('acb');
  });

  it('선택지는 여덟 개이고 원본 배열은 바꾸지 않는다', () => {
    expect(ADMIN_SORTS).toHaveLength(8);
    order('price-asc');
    expect(rows.map((r) => r.id).join('')).toBe('abc');
  });

  it('값이 같으면 최근 등록이 먼저다', () => {
    const tied = [row('old', '2026-01-01', 0, 0, 0), row('new', '2026-05-01', 0, 0, 0)];
    expect(sortAdminClasses(tied, 'revenue-desc')[0].id).toBe('new');
  });
});

describe('ariaSortFor', () => {
  it('정렬 중인 열에만 방향을 돌려준다', () => {
    expect(ariaSortFor('price', 'price-asc')).toBe('ascending');
    expect(ariaSortFor('price', 'price-desc')).toBe('descending');
    expect(ariaSortFor('sales', 'price-asc')).toBeUndefined();
  });
});
