import { describe, expect, it } from 'vitest';
import { summarizeRatingCounts } from './review-stats';

describe('후기 평점 요약', () => {
  it('후기가 없으면 0점 0건', () => {
    expect(summarizeRatingCounts([0, 0, 0, 0, 0])).toEqual({ rating: 0, count: 0 });
  });

  it('별점별 건수로 평균을 내고 소수 첫째 자리로 반올림한다(SQL round와 같게 .5는 올린다)', () => {
    // 4점 11건 + 5점 9건 = 합 89 / 20건 = 4.45 → 4.5
    expect(summarizeRatingCounts([0, 0, 0, 11, 9])).toEqual({ rating: 4.5, count: 20 });
    // 4점 2건 + 5점 1건 = 13 / 3 = 4.33 → 4.3
    expect(summarizeRatingCounts([0, 0, 0, 2, 1])).toEqual({ rating: 4.3, count: 3 });
  });

  it('행 상한(1,000)을 넘는 건수도 그대로 센다', () => {
    expect(summarizeRatingCounts([0, 0, 0, 0, 1500])).toEqual({ rating: 5, count: 1500 });
    expect(summarizeRatingCounts([600, 0, 0, 0, 600])).toEqual({ rating: 3, count: 1200 });
  });
});
