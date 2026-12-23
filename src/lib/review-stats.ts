/**
 * 후기 평점 요약 — 공개 카탈로그 뷰(`course_catalog`)의 `round(avg(rating), 1)`·`count(*)`와 같은 값.
 *
 * 그 뷰는 게시된 클래스만 담아, 초안으로 내린 클래스의 미리보기는 따로 세어야 한다(`getCoursePreview`).
 * 입력은 **별점별 건수**다(`counts[i]` = `i + 1`점 후기 수) — 평점 행을 통째로 읽으면 PostgREST
 * 행 상한(1,000)에서 잘려 후기가 많은 클래스의 평균·건수가 틀린다. 건수는 DB가 정확히 센다.
 * .5는 올린다(SQL numeric `round`와 같다).
 */
export function summarizeRatingCounts(counts: readonly number[]): {
  rating: number;
  count: number;
} {
  let count = 0;
  let sum = 0;
  counts.forEach((n, i) => {
    count += n;
    sum += n * (i + 1);
  });
  if (count === 0) return { rating: 0, count: 0 };
  return { rating: Math.round((sum * 10) / count) / 10, count };
}
