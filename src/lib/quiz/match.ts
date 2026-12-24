/** 추천 진단의 선택지 값. DB의 CHECK 제약(course_categories_and_quiz 마이그레이션)과 같아야 한다. */
export const QUIZ_LEVELS = ['beginner', 'hobbyist', 'expert'] as const;
export const QUIZ_TASTES = ['sweet', 'butter', 'french'] as const;
export type QuizLevel = (typeof QUIZ_LEVELS)[number];
export type QuizTaste = (typeof QUIZ_TASTES)[number];

/** 운영자 편집기 표시용 라벨(수강생 화면의 문항 문구는 messages의 `sections.quiz`). */
export const QUIZ_LEVEL_LABELS: Record<QuizLevel, string> = {
  beginner: '베이킹 초보',
  hobbyist: '홈베이커',
  expert: '현직 파티시에·카페 운영',
};
export const QUIZ_TASTE_LABELS: Record<QuizTaste, string> = {
  sweet: '쫀득하고 화려한 달콤함(마카롱류)',
  butter: '진하고 고소한 구움과자',
  french: '작품 같은 페이스트리·타르트',
};

interface Matchable {
  // 캐시된 옛 카탈로그 값에는 없을 수 있다.
  quizLevels?: string[];
  quizTastes?: string[];
}

/** 취향 2점 + 숙련도 1점. 동점은 목록 순, 전부 0점이면 첫 강의(빈 결과를 내지 않는다). */
export function pickQuizCourse<T extends Matchable>(
  courses: T[],
  answer: { level: QuizLevel; taste: QuizTaste },
): T | undefined {
  const score = (c: T) =>
    (c.quizTastes?.includes(answer.taste) ? 2 : 0) + (c.quizLevels?.includes(answer.level) ? 1 : 0);
  return courses.reduce<T | undefined>(
    (best, c) => (best === undefined || score(c) > score(best) ? c : best),
    undefined,
  );
}
