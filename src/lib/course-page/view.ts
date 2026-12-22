import { pickLocale } from '@/lib/i18n-json';
import { defaultCoursePage } from './defaults';
import type { CoursePage, I18nText, PageSection, Tone } from './schema';

/**
 * 저장 형식(다국어) → 화면 형식(현재 로케일 문자열).
 *
 * 공개 상세는 이 결과를 캐시에 넣는다 — 캐시에는 매핑을 거친 값만 넣는다는 DC-51 규약.
 * 숨긴 섹션과 내용이 빈 섹션은 여기서 빠진다(렌더러는 받은 것을 그대로 그린다).
 * hero·curriculum은 내용이 없어도 남는다 — 사이트가 채우는 자리 표시이기 때문이다.
 */
export type SectionView =
  | { type: 'hero'; tone: Tone }
  | { type: 'curriculum'; tone: Tone }
  | {
      type: 'gallery';
      tone: Tone;
      variant: 'single' | 'two' | 'scroll';
      photos: Array<{ url: string; alt: string; caption: string }>;
    }
  | {
      type: 'skills';
      tone: Tone;
      variant: 'left' | 'right' | 'list';
      photoUrl: string | null;
      items: Array<{ name: string; desc: string }>;
    }
  | { type: 'audience'; tone: Tone; variant: 'cards' | 'list'; items: string[] }
  | {
      type: 'materials';
      tone: Tone;
      variant: 'two' | 'list';
      required: string[];
      optional: string[];
    }
  | {
      type: 'faq';
      tone: Tone;
      variant: 'accordion' | 'plain';
      items: Array<{ q: string; a: string }>;
    };

/** 로케일 값 → 없거나 비었으면 ko로 폴백(빈 문자열도 "번역 없음"으로 본다). */
const pick = (t: I18nText, locale: string) => pickLocale(t, locale).trim() || (t.ko ?? '').trim();

/**
 * 강사가 채운 내용이 있는가(편집기 표시용 — 저장 형식의 ko 기준). 자동 섹션은 항상 true.
 * 공개 화면의 포함 여부는 이것이 아니라 로케일을 고른 **뒤의** 내용(`viewHasContent`)으로 정한다.
 */
export function hasContent(section: PageSection): boolean {
  switch (section.type) {
    case 'hero':
    case 'curriculum':
      return true;
    case 'gallery':
      return section.photos.length > 0;
    case 'skills':
      return section.items.some((i) => i.name.ko.trim() !== '');
    case 'audience':
      return section.items.some((i) => i.ko.trim() !== '');
    case 'materials':
      return [...section.required, ...section.optional].some((i) => i.ko.trim() !== '');
    case 'faq':
      return section.items.some((i) => i.q.ko.trim() !== '' && i.a.ko.trim() !== '');
  }
}

function toView(section: PageSection, locale: string): SectionView {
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
          .map((i) => ({ name: pick(i.name, locale), desc: pick(i.desc, locale) }))
          .filter((i) => i.name !== ''),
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
          .map((i) => ({ q: pick(i.q, locale), a: pick(i.a, locale) }))
          .filter((i) => i.q !== '' && i.a !== ''),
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
 * 게시할 **공개본** — 숨긴 섹션의 내용을 비운 사본.
 *
 * 공개본(`courses.page_sections`)은 비로그인으로도 읽히는 열이다. 화면(`toSectionViews`)이 숨긴
 * 섹션을 빼더라도 원본을 그대로 복사하면 숨긴 글·사진 주소가 공개 API 응답에 남는다. 그래서
 * 숨긴 섹션은 같은 종류의 빈 섹션(기본 템플릿)으로 바꿔 넣는다 — 섹션 종류마다 하나씩이라는
 * 스키마는 지키고 배경·숨김 여부만 남긴다. 원본은 초안 테이블(관리자만 읽는다)에 그대로 있다.
 */
export function publicSnapshot(page: CoursePage): CoursePage {
  const blank = new Map(defaultCoursePage().sections.map((s) => [s.type, s]));
  return {
    ...page,
    sections: page.sections.map((s): PageSection => {
      if (!s.hidden) return s;
      const empty = blank.get(s.type);
      return empty ? ({ ...empty, tone: s.tone, hidden: true } as PageSection) : s;
    }),
  };
}
