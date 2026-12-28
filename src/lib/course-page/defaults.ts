import type { CoursePage } from './schema';

/**
 * 새 클래스의 기본 템플릿. 순서가 곧 권장 흐름이다 —
 * 대표 요약 → 완성품 → 배우는 기술 → 추천 대상 → 준비물 → 커리큘럼 → FAQ.
 * 배경은 밝은 면을 기본으로 하되 추천 대상 하나만 어둡게 두어 리듬을 준다.
 */
export function defaultCoursePage(): CoursePage {
  return {
    schemaVersion: 1,
    sections: [
      { type: 'hero', tone: 'light', hidden: false },
      { type: 'gallery', tone: 'white', hidden: false, variant: 'two', photos: [] },
      { type: 'skills', tone: 'light', hidden: false, variant: 'left', photoUrl: null, items: [] },
      { type: 'audience', tone: 'dark', hidden: false, variant: 'cards', items: [] },
      {
        type: 'materials',
        tone: 'white',
        hidden: false,
        variant: 'two',
        required: [],
        optional: [],
      },
      { type: 'curriculum', tone: 'light', hidden: false },
      { type: 'faq', tone: 'white', hidden: false, variant: 'accordion', items: [] },
    ],
  };
}
