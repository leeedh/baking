/**
 * 후기 평점 요약 — 공개 카탈로그 뷰(`course_catalog`)의 `round(avg(rating), 1)`·`count(*)`와 같은 값.
 *
 * 그 뷰는 게시된 클래스만 담아, 초안으로 내린 클래스의 미리보기는 따로 세어야 한다(`getCoursePreview`).
 * .5는 올린다(SQL numeric `round`와 같다).
 */
export function summarizeRatings(ratings: number[]): { rating: number; count: number } {
  if (ratings.length === 0) return { rating: 0, count: 0 };
  const sum = ratings.reduce((a, b) => a + b, 0);
  return { rating: Math.round((sum * 10) / ratings.length) / 10, count: ratings.length };
}
