import { routing } from '@/i18n/routing';
import { pickLocale } from '@/lib/i18n-json';
import { defaultCoursePage } from './defaults';
import type { CoursePage, I18nText, PageSection, SectionOf, Tone } from './schema';

/**
 * 저장 형식(다국어) → 화면 형식(현재 로케일 문자열).
 *
 * 공개 상세는 이 결과를 캐시에 넣는다 — 캐시에는 매핑을 거친 값만 넣는다는 DC-51 규약.
 * 숨긴 섹션과 내용이 빈 섹션은 여기서 빠진다(렌더러는 받은 것을 그대로 그린다).
 * hero·curriculum은 내용이 없어도 남는다 — 사이트가 채우는 자리 표시이기 때문이다.
 */
export type SectionView =
  /** `sample`·`sampleGroups`·`photoPlaceholder`는 편집기 미리보기(sample.ts)만 채운다. */
  | { type: 'hero'; tone: Tone }
  | { type: 'curriculum'; tone: Tone }
  | {
      type: 'gallery';
      tone: Tone;
      variant: 'single' | 'two' | 'scroll';
      /** url이 null이면 아직 올리지 않은 사진 자리다. */
      photos: Array<{ url: string | null; alt: string; caption: string }>;
      sample?: boolean;
    }
  | {
      type: 'skills';
      tone: Tone;
      variant: 'left' | 'right' | 'list';
      photoUrl: string | null;
      /** 설명은 desc가 첫 줄, moreDescs가 나머지 — 캐시된 옛 값에는 moreDescs가 없다. */
      items: Array<{ name: string; desc: string; moreDescs?: string[] }>;
      photoPlaceholder?: boolean;
      sample?: boolean;
    }
  | { type: 'audience'; tone: Tone; variant: 'cards' | 'list'; items: string[]; sample?: boolean }
  | {
      type: 'materials';
      tone: Tone;
      variant: 'two' | 'list';
      required: string[];
      optional: string[];
      sampleGroups?: Array<'required' | 'optional'>;
      sample?: boolean;
    }
  | {
      type: 'faq';
      tone: Tone;
      variant: 'accordion' | 'plain';
      items: Array<{ q: string; a: string }>;
      sample?: boolean;
    };

/** 로케일 값 → 없거나 비었으면 ko로 폴백(빈 문자열도 "번역 없음"으로 본다). */
const pick = (t: I18nText, locale: string) => pickLocale(t, locale).trim() || (t.ko ?? '').trim();

/** 어느 언어 화면에도 그려지지 않는 빈 줄을 빼고, 남는 줄은 읽히는 언어 값만 남긴다. */
function publicList(items: I18nText[]): I18nText[] {
  return items.flatMap((t) => {
    const shown = routing.locales.filter((l) => pick(t, l) !== '');
    return shown.length > 0 ? [redactText(t, shown)] : [];
  });
}

type SkillItem = SectionOf<'skills'>['items'][number];
type FaqItem = SectionOf<'faq'>['items'][number];

/** 빈 줄을 빼고 남은 첫 줄을 desc로 올린다. */
function skillView(i: SkillItem, locale: string) {
  const [desc = '', ...more] = [i.desc, ...(i.moreDescs ?? [])]
    .map((d) => pick(d, locale))
    .filter(Boolean);
  const view = { name: pick(i.name, locale), desc };
  return more.length > 0 ? { ...view, moreDescs: more } : view;
}

/** 그 로케일 화면에 그려지는 항목인가 — 화면 매핑과 공개본이 같은 규칙을 쓴다. */
const skillRenders = (i: SkillItem, locale: string) => pick(i.name, locale) !== '';
const faqRenders = (i: FaqItem, locale: string) =>
  pick(i.q, locale) !== '' && pick(i.a, locale) !== '';

/**
 * 어느 언어 화면에든 나올 내용이 있는가(편집기 "비어 있음" 표시용). 자동 섹션은 항상 true.
 * 공개 화면과 같은 기준(로케일을 고른 뒤의 `viewHasContent`)을 지원 로케일마다 본다 — ko만
 * 보면 영어만 채운 섹션이 /en에 나오는데도 "비어 있음"으로 뜬다(게시 점검 목록과도 어긋난다).
 */
export function hasContent(section: PageSection): boolean {
  return routing.locales.some((l) => viewHasContent(toView(section, l)));
}

export function toView(section: PageSection, locale: string): SectionView {
  switch (section.type) {
    case 'hero':
    case 'curriculum':
      return { type: section.type, tone: section.tone };
    case 'gallery':
      return {
        type: 'gallery',
        tone: section.tone,
        variant: section.variant,
        photos: section.photos.map((p) => ({
          url: p.url,
          alt: pick(p.alt, locale),
          caption: pick(p.caption, locale),
        })),
      };
    case 'skills':
      return {
        type: 'skills',
        tone: section.tone,
        variant: section.variant,
        photoUrl: section.photoUrl,
        items: section.items
          .filter((i) => skillRenders(i, locale))
          .map((i) => skillView(i, locale)),
      };
    case 'audience':
      return {
        type: 'audience',
        tone: section.tone,
        variant: section.variant,
        items: section.items.map((i) => pick(i, locale)).filter(Boolean),
      };
    case 'materials':
      return {
        type: 'materials',
        tone: section.tone,
        variant: section.variant,
        required: section.required.map((i) => pick(i, locale)).filter(Boolean),
        optional: section.optional.map((i) => pick(i, locale)).filter(Boolean),
      };
    case 'faq':
      return {
        type: 'faq',
        tone: section.tone,
        variant: section.variant,
        items: section.items
          .filter((i) => faqRenders(i, locale))
          .map((i) => ({ q: pick(i.q, locale), a: pick(i.a, locale) })),
      };
  }
}

/** 로케일을 고른 뒤의 화면 내용이 있는가. 자동 섹션은 항상 남긴다. */
export function viewHasContent(view: SectionView): boolean {
  switch (view.type) {
    case 'hero':
    case 'curriculum':
      return true;
    case 'gallery':
      return view.photos.length > 0;
    case 'skills':
    case 'audience':
    case 'faq':
      return view.items.length > 0;
    case 'materials':
      return view.required.length + view.optional.length > 0;
  }
}

/**
 * 공개 화면 섹션. 내용 판정은 **요청 로케일로 매핑한 뒤** 한다 — ko가 비고 en만 찬 항목은
 * 영어 화면에 나와야 하고, ko만 찬 섹션은 en이 비어도 ko로 폴백돼 빈 섹션이 되지 않는다.
 */
export function toSectionViews(page: CoursePage, locale: string): SectionView[] {
  return page.sections
    .filter((s) => !s.hidden)
    .map((s) => toView(s, locale))
    .filter(viewHasContent);
}

/**
 * 게시할 **공개본** — 숨긴 섹션의 내용을 비우고, 고른 배치가 그리지 않는 사진을 뺀 사본.
 *
 * 공개본(`courses.page_sections`)은 비로그인으로도 읽히는 열이다. 화면(`toSectionViews`)이 숨긴
 * 섹션을 빼더라도 원본을 그대로 복사하면 숨긴 글·사진 주소가 공개 API 응답에 남는다. 그래서
 * 숨긴 섹션은 같은 종류의 빈 섹션(기본 템플릿)으로 바꿔 넣는다 — 섹션 종류마다 하나씩이라는
 * 스키마는 지키고 배경·숨김 여부만 남긴다. 원본은 초안 테이블(관리자만 읽는다)에 그대로 있다.
 * 보이는 섹션도 배치가 감춘 내용은 같은 이유로 뺀다 — 한 장(`single`) 갤러리는 첫 사진만,
 * 목록형(`list`) 배울 기술은 사진 없이 그린다(렌더러와 같은 규칙). 배치를 되돌릴 수 있게
 * 초안에는 전부 남는다.
 *
 * 추천 대상·준비물의 빈 줄은 뺀다(`publicList`).
 *
 * 짝을 이뤄야 그려지는 항목(배울 기술의 이름, FAQ의 질문·답)도 같다 — 어느 언어 화면에도
 * 그려지지 않는 항목은 빼고, 남는 항목도 어느 화면에서도 쓰이지 않는 언어 값은 비운다
 * (`redactText`). 그래서 공개본을 어느 로케일로 그려도 원본과 같은 화면이 나온다.
 */
export function publicSnapshot(page: CoursePage): CoursePage {
  const blank = new Map(defaultCoursePage().sections.map((s) => [s.type, s]));
  return {
    ...page,
    sections: page.sections.map((s): PageSection => {
      if (s.hidden) {
        const empty = blank.get(s.type);
        return empty ? ({ ...empty, tone: s.tone, hidden: true } as PageSection) : s;
      }
      if (s.type === 'gallery' && s.variant === 'single') {
        return { ...s, photos: s.photos.slice(0, 1) };
      }
      if (s.type === 'audience') {
        return { ...s, items: publicList(s.items) };
      }
      if (s.type === 'materials') {
        return { ...s, required: publicList(s.required), optional: publicList(s.optional) };
      }
      if (s.type === 'skills') {
        const items = s.items.flatMap((i) => {
          const shown = routing.locales.filter((l) => skillRenders(i, l));
          if (shown.length === 0) return [];
          const item = { name: redactText(i.name, shown), desc: redactText(i.desc, shown) };
          const more = (i.moreDescs ?? [])
            .filter((d) => shown.some((l) => pick(d, l) !== ''))
            .map((d) => redactText(d, shown));
          return [more.length > 0 ? { ...item, moreDescs: more } : item];
        });
        // 그려지는 기술이 하나도 없으면 섹션째 화면에서 빠진다(viewHasContent) — 사진도 함께 뺀다.
        const photoShown = s.variant !== 'list' && items.length > 0;
        return { ...s, photoUrl: photoShown ? s.photoUrl : null, items };
      }
      if (s.type === 'faq') {
        return {
          ...s,
          items: s.items.flatMap((i) => {
            const shown = routing.locales.filter((l) => faqRenders(i, l));
            if (shown.length === 0) return [];
            return [{ q: redactText(i.q, shown), a: redactText(i.a, shown) }];
          }),
        };
      }
      return s;
    }),
  };
}

/**
 * 항목이 그려지는 로케일(`shown`)에서 실제로 읽히는 언어 값만 남긴다. 로케일 화면은 그 언어
 * 값이 있으면 그것을, 비었으면 ko를 쓴다(`pick`) — 그러니 ko 값은 ko 화면 또는 en 값이 빈
 * 다른 화면에서만 읽힌다. 읽히지 않는 값은 ko는 빈 문자열, 나머지는 키째 뺀다.
 * SQL 백필(20261223060000)이 같은 규칙을 ko/en에 대해 그대로 옮겼다.
 */
function redactText(t: I18nText, shown: readonly string[]): I18nText {
  // 그 언어 키 자체의 값으로 본다 — pickLocale은 키가 없으면 ko를 돌려줘 출처를 가린다.
  const own = t as Record<string, string | undefined>;
  const read = new Set(shown.map((l) => (own[l]?.trim() ? l : 'ko')));
  const out: I18nText = { ko: read.has('ko') ? t.ko : '' };
  if (t.en !== undefined && read.has('en')) out.en = t.en;
  return out;
}
