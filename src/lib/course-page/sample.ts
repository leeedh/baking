import type { CoursePage, I18nText, PageSection, SectionOf } from './schema';
import { type SectionView, toView, viewHasContent } from './view';

/**
 * 편집기 **전용** 예시 — 아직 비어 있는 섹션을 오른쪽 미리보기와 왼쪽 입력란에 예시로 보여 준다.
 *
 * ⚠️ 예시 문구는 저장 형식(`CoursePage`)에 들어가지 않는다. 입력란의 예시 행은 값이 빈 항목에
 * 표시 문구만 따로 연결한 것이다(`sampleRows`). 자동저장·게시·수강생 화면·작성본
 * 미리보기는 `toSectionViews`를 쓴다. 기본 템플릿(`defaultCoursePage`)에 예시를 넣지 말 것 —
 * 그 템플릿은 공개본에서 숨긴 섹션을 비우는 데도 쓰여, 예시 문구가 게시될 수 있다.
 */
export function toPreviewViews(page: CoursePage, rows: SampleRows = sampleRows()): SectionView[] {
  return page.sections
    .filter((s) => !s.hidden)
    .flatMap((s) => withSample(withPartialInput(toView(s, 'ko'), s), s, rows) ?? []);
}

const typed = (t: I18nText) => t.ko.trim();

/** 빈 값 객체 → 입력란에 대신 보여 줄 예시 문구. 저장 데이터 바깥에 둔다. */
const samples = new WeakMap<I18nText, string>();

/**
 * 이 칸이 아직 예시인가. 고치면 새 객체가 되어 연결이 끊기고(지워도 예시가 돌아오지 않는다),
 * 순서 이동·삭제는 객체를 그대로 옮겨 예시가 행을 따라간다.
 */
export const sampleText = (t: I18nText): string | undefined => samples.get(t);

/** 이번 편집에서 만들거나 고친 값. 불러온 빈칸과 방금 지운 빈칸을 구별한다. */
const touched = new WeakSet<I18nText>();

export function editedText(t: I18nText): I18nText {
  touched.add(t);
  return t;
}

/**
 * 입력란 하나의 예시 기억. 예시는 입력란의 실제 값이라 브라우저의 되돌리기 기록에 남는다 —
 * 되돌리기·다시 실행으로 돌아온 예시를 그대로 받으면 직접 쓴 글로 저장·게시된다.
 *
 * 그 입력란에 예시로 **보였던** 문구만 예시로 되돌린다. 되돌리기 기록과 수명이 같고(입력란은
 * 위치 기준으로 재사용돼 행을 옮기면 여러 예시가 쌓인다), 예시와 글자가 같을 뿐인 저장된
 * 내용은 지우지 않는다. 직접 입력한 문구는 그때부터 직접 쓴 글이다.
 */
export function fieldMemory() {
  const shown = new Set<string>();
  return {
    see(example: string) {
      shown.add(example);
    },
    input(t: I18nText, value: string, fromHistory: boolean): I18nText {
      if (fromHistory && shown.has(value)) {
        const restored = { ...t, ko: '' };
        samples.set(restored, value);
        return restored;
      }
      if (!fromHistory) shown.delete(value);
      return editedText({ ...t, ko: value });
    },
  };
}

/** 행 하나를 이루는 칸들. */
export const listTexts = (t: I18nText) => [t];
export const skillTexts = (i: SectionOf<'skills'>['items'][number]) => [
  i.name,
  i.desc,
  ...(i.moreDescs ?? []),
];
export const faqTexts = (i: SectionOf<'faq'>['items'][number]) => [i.q, i.a];

/** 불러온 뒤 손대지 않은 빈칸인가(예시 연결도 아직 없다). */
const loadedBlank = (t: I18nText) => !t.ko && !t.en && !samples.has(t) && !touched.has(t);

/** 이번 편집에서 직접 비운 목록. 처음부터 빈 목록과 구별한다. */
const emptied = new WeakSet<object>();

/** 행 빼기. 마지막 행을 뺀 목록에 예시 행이 다시 깔리면 삭제가 안 된 것처럼 보인다. */
export function removeAt<T>(items: T[], index: number): T[] {
  const rest = items.filter((_, i) => i !== index);
  if (rest.length === 0) emptied.add(rest);
  return rest;
}

/**
 * 입력란에 그릴 행. 항목이 없거나 **불러온 빈 행뿐이면** 예시 행을 대신 깐다 — 빈 행만 저장된
 * 초안을 다시 열어도 미리보기·'비어 있음' 배지와 어긋나지 않는다. 방금 지웠거나 추가한
 * 빈칸, 직접 비운 목록(`removeAt`)은 그대로 둔다(지운 자리에 예시가 튀어나오지 않게).
 *
 * 직접 쓴 행과 섞여 저장된 빈 행에는 같은 순서의 예시를 다시 연결한다 — 표시는 저장되지
 * 않는다. 한 칸이라도 쓴 행은 건드리지 않는다(직접 쓴 질문에 상관없는 예시 답이 붙는다).
 */
export function orSample<T>(items: T[], sample: T[], texts: (item: T) => I18nText[]): T[] {
  if (emptied.has(items)) return items;
  if (items.every((item) => texts(item).every(loadedBlank))) return sample;
  items.forEach((item, i) => {
    const cells = texts(item);
    if (i >= sample.length || !cells.every(loadedBlank)) return;
    const examples = texts(sample[i]);
    cells.forEach((t, k) => {
      const example = examples[k] && samples.get(examples[k]);
      if (example) samples.set(t, example);
    });
  });
  return items;
}

/** 입력란에 보이는 글 — 예시 칸이면 예시. */
const shownText = (t: I18nText) => sampleText(t) ?? typed(t);

const shownList = (items: I18nText[], sample: I18nText[]) =>
  orSample(items, sample, listTexts).map(shownText).filter(Boolean);

function blank(example: string): I18nText {
  const t = { ko: '' };
  samples.set(t, example);
  return t;
}

/** 편집기 입력란에 깔 예시 행. 한 번 만들어 계속 쓴다(객체 신원이 예시 표시다). */
export function sampleRows() {
  return {
    audience: AUDIENCE.map(blank),
    required: REQUIRED.map(blank),
    optional: OPTIONAL.map(blank),
    skills: SKILLS.map((s): SectionOf<'skills'>['items'][number] => ({
      name: blank(s.name),
      desc: blank(s.desc),
    })),
    faq: FAQ.map((f) => ({ q: blank(f.q), a: blank(f.a) })),
  };
}
export type SampleRows = ReturnType<typeof sampleRows>;

/** 사진이 없을 때 보이는 예시 사진 자리의 설명 — 배치가 그리는 장수만큼. */
export const gallerySampleCaptions = (variant: keyof typeof PHOTO_COUNT) =>
  CAPTIONS.slice(0, PHOTO_COUNT[variant]);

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

/** 비어 있는 섹션을 입력란에 깔린 예시 행으로 채운다. 보일 행이 없으면(직접 비움) 섹션을 뺀다. */
function withSample(view: SectionView, section: PageSection, rows: SampleRows): SectionView | null {
  switch (view.type) {
    case 'hero':
    case 'curriculum':
      return view;
    case 'gallery':
      if (viewHasContent(view)) return view;
      return {
        ...view,
        sample: true,
        photos: gallerySampleCaptions(view.variant).map((caption) => ({
          url: null,
          alt: '',
          caption,
        })),
      };
    case 'skills': {
      if (section.type !== 'skills') return view;
      let filled = view;
      if (!viewHasContent(view)) {
        const items = orSample(section.items, rows.skills, skillTexts).flatMap((i) => {
          const name = shownText(i.name);
          const desc = shownText(i.desc);
          return name || desc ? [{ name: name || '기술 이름', desc }] : [];
        });
        if (items.length === 0) return null;
        filled = { ...view, sample: true, items };
      }
      // 사진은 선택이지만 자리가 보여야 배치를 고를 수 있다. 목록형은 사진을 그리지 않는다.
      return view.variant !== 'list' && !view.photoUrl
        ? { ...filled, photoPlaceholder: true }
        : filled;
    }
    case 'audience': {
      if (section.type !== 'audience' || viewHasContent(view)) return view;
      const items = shownList(section.items, rows.audience);
      return items.length > 0 ? { ...view, sample: true, items } : null;
    }
    case 'faq': {
      if (section.type !== 'faq' || viewHasContent(view)) return view;
      const items = orSample(section.items, rows.faq, faqTexts).flatMap((i) => {
        const q = shownText(i.q);
        const a = shownText(i.a);
        return q || a ? [{ q: q || '질문을 입력하세요', a: a || '답변을 입력하세요' }] : [];
      });
      return items.length > 0 ? { ...view, sample: true, items } : null;
    }
    case 'materials': {
      if (section.type !== 'materials') return view;
      const sampleGroups: Array<'required' | 'optional'> = [];
      const next = { ...view };
      for (const key of ['required', 'optional'] as const) {
        if (view[key].length > 0) continue;
        next[key] = shownList(section[key], rows[key]);
        if (next[key].length > 0) sampleGroups.push(key);
      }
      if (next.required.length + next.optional.length === 0) return null;
      if (sampleGroups.length === 0) return view;
      return { ...next, sampleGroups, sample: sampleGroups.length === 2 ? true : undefined };
    }
  }
}
