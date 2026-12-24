import type { SectionType } from './schema';

/**
 * 운영자 편집기 표시용 라벨. 운영자 콘솔은 한국어 단일 사용자라 i18n 범위 밖이다(CLAUDE.md).
 * 수강생 화면의 섹션 제목은 messages의 `detail.sections.*`에서 온다.
 */
export const SECTION_LABELS: Record<SectionType, string> = {
  hero: '대표 사진 · 구매 요약',
  gallery: '완성품 갤러리',
  skills: '배우는 기술',
  audience: '추천 대상',
  materials: '재료 · 도구',
  curriculum: '커리큘럼',
  faq: '자주 묻는 질문',
};

export const VARIANT_LABELS: Record<string, string> = {
  single: '큰 사진 1장',
  two: '2열',
  scroll: '가로 스크롤',
  left: '사진 왼쪽',
  right: '사진 오른쪽',
  list: '목록형',
  cards: '카드',
  accordion: '펼침형',
  plain: '전체 표시',
};

/** materials의 `two`는 사진이 아니라 필수/선택 두 열이다. */
export function variantLabel(type: SectionType, variant: string): string {
  if (type === 'materials' && variant === 'two') return '필수/선택 2열';
  if (type === 'materials' && variant === 'list') return '한 목록';
  return VARIANT_LABELS[variant] ?? variant;
}
