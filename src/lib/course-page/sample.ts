import type { CoursePage, I18nText, PageSection } from './schema';
import { type SectionView, toView, viewHasContent } from './view';

/**
 * 편집기 오른쪽 미리보기 **전용** 화면 — 아직 비어 있는 섹션을 예시로 채워 화면 구성을 보여 준다.
 *
 * ⚠️ 여기의 값은 저장 형식(`CoursePage`)에 들어가지 않는다. 자동저장·게시·수강생 화면·작성본
 * 미리보기는 `toSectionViews`를 쓴다. 기본 템플릿(`defaultCoursePage`)에 예시를 넣지 말 것 —
 * 그 템플릿은 공개본에서 숨긴 섹션을 비우는 데도 쓰여, 예시 문구가 게시될 수 있다.
 */
export function toPreviewViews(page: CoursePage): SectionView[] {
  return page.sections
    .filter((s) => !s.hidden)
    .map((s) => withSample(withPartialInput(toView(s, 'ko'), s)));
}

const typed = (t: I18nText) => t.ko.trim();

/**
 * 수강생 화면은 짝(이름·설명, 질문·답)이 안 맞는 항목을 그리지 않는다. 그대로 두면 한쪽만
 * 입력한 동안 예시가 계속 남으므로, 미리보기에서는 입력한 쪽을 보이고 빈 쪽을 자리 표시로 채운다.
 */
function withPartialInput(view: SectionView, section: PageSection): SectionView {
  if (view.type === 'faq' && section.type === 'faq') {
    const items = section.items
      .filter((i) => typed(i.q) || typed(i.a))
      .map((i) => ({ q: typed(i.q) || '질문을 입력하세요', a: typed(i.a) || '답변을 입력하세요' }));
    return items.length > 0 ? { ...view, items } : view;
  }
  if (view.type === 'skills' && section.type === 'skills') {
    const items = section.items.flatMap((i) => {
      const [desc = '', ...more] = [i.desc, ...(i.moreDescs ?? [])].map(typed).filter(Boolean);
      const name = typed(i.name);
      if (!name && !desc) return [];
      const item = { name: name || '기술 이름', desc };
      return [more.length > 0 ? { ...item, moreDescs: more } : item];
    });
    return items.length > 0 ? { ...view, items } : view;
  }
  return view;
}

const SKILLS = [
  { name: '3절 접기 푀유타주', desc: '버터가 녹지 않게 반죽 온도를 지키는 법' },
  { name: '바닐라 크렘 파티시에르', desc: '덩어리 없이 매끈하게 끓이는 순서' },
  { name: '퐁당 글레이징', desc: '윤기가 살아 있는 온도와 무늬 내기' },
];
const AUDIENCE = [
  '페이스트리 결이 늘 무너졌던 분',
  '선물용 디저트를 직접 만들고 싶은 분',
  '홈베이킹에서 한 단계 올라서고 싶은 분',
];
const REQUIRED = ['무염버터 450g', '강력분 · 박력분', '밀대와 온도계'];
const OPTIONAL = ['밀대 가이드', '타공 매트'];
const FAQ = [
  { q: '오븐이 작아도 되나요?', a: '30L 이상이면 한 판씩 나눠 구울 수 있습니다.' },
  { q: '처음 배워도 따라갈 수 있나요?', a: '계량부터 순서대로 보여 드립니다.' },
];
const CAPTIONS = ['완성품 사진', '단면 사진', '플레이팅 사진'];
const PHOTO_COUNT = { single: 1, two: 2, scroll: 3 } as const;

function withSample(view: SectionView): SectionView {
  switch (view.type) {
    case 'hero':
    case 'curriculum':
      return view;
    case 'gallery':
      if (viewHasContent(view)) return view;
      return {
        ...view,
        sample: true,
        photos: CAPTIONS.slice(0, PHOTO_COUNT[view.variant]).map((caption) => ({
          url: null,
          alt: '',
          caption,
        })),
      };
    case 'skills': {
      const filled = viewHasContent(view) ? view : { ...view, sample: true, items: SKILLS };
      // 사진은 선택이지만 자리가 보여야 배치를 고를 수 있다. 목록형은 사진을 그리지 않는다.
      return view.variant !== 'list' && !view.photoUrl
        ? { ...filled, photoPlaceholder: true }
        : filled;
    }
    case 'audience':
      return viewHasContent(view) ? view : { ...view, sample: true, items: AUDIENCE };
    case 'faq':
      return viewHasContent(view) ? view : { ...view, sample: true, items: FAQ };
    case 'materials': {
      const sampleGroups: Array<'required' | 'optional'> = [];
      if (view.required.length === 0) sampleGroups.push('required');
      if (view.optional.length === 0) sampleGroups.push('optional');
      if (sampleGroups.length === 0) return view;
      return {
        ...view,
        sampleGroups,
        sample: sampleGroups.length === 2 ? true : undefined,
        required: view.required.length > 0 ? view.required : REQUIRED,
        optional: view.optional.length > 0 ? view.optional : OPTIONAL,
      };
    }
  }
}
