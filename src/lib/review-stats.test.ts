import { describe, expect, it } from 'vitest';
import { summarizeRatings } from './review-stats';

describe('후기 평점 요약', () => {
  it('후기가 없으면 0점 0건', () => {
    expect(summarizeRatings([])).toEqual({ rating: 0, count: 0 });
  });

  it('소수 첫째 자리로 반올림한다(SQL round와 같게 .5는 올린다)', () => {
    // 합 89 / 20건 = 4.45 → 4.5
    const ratings = [...Array(9).fill(5), ...Array(11).fill(4)];
    expect(summarizeRatings(ratings)).toEqual({ rating: 4.5, count: 20 });
    expect(summarizeRatings([5, 4, 4])).toEqual({ rating: 4.3, count: 3 });
  });
});
