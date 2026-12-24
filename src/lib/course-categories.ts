/**
 * 강좌 카테고리 — 목록은 DB(`course_categories`)에 있고 운영자 대시보드에서 관리한다.
 * `courses.category`와 대조하는 값은 한국어 이름이며, 화면 라벨만 로케일에 따라 고른다.
 */
export interface CourseCategory {
  value: string;
  label: string;
}

/** 'All'은 필터 해제를 뜻하는 sentinel — DB 값이 아니다. */
export const ALL_CATEGORIES = 'All';

/**
 * 홈의 수강생 작품(정적 예시) 전용 분류. 운영자가 관리하는 카테고리와 분리해 둔다 — DB에서
 * 이름을 바꾸거나 지워도 그 섹션은 흔들리지 않는다. 라벨은 sections.catalog.category.*.
 */
export const ARCHIVE_WORK_CATEGORIES = [
  { value: '정통 프렌치 디저트', labelKey: 'french' },
  { value: '클래식 구움과자', labelKey: 'baked' },
  { value: '모던 타르트', labelKey: 'tart' },
] as const;

export const archiveCategoryLabelKey = (value: string) =>
  ARCHIVE_WORK_CATEGORIES.find((c) => c.value === value)?.labelKey;

/** 저장된 값 → 화면 라벨. 목록에 없으면 원문을 그대로 보여준다. */
export function categoryLabel(categories: CourseCategory[], value: string): string {
  return categories.find((c) => c.value === value)?.label ?? value;
}
