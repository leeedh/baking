import type { Tone } from './schema';

/**
 * 배경 톤 → 실제 스타일. 강사는 톤 이름만 고르고, 색은 여기서 정한다.
 *
 * DC-56: 골드는 배경 밝기에 따라 방향이 반대다 — 밝은 면은 `gold-deep`, 어두운 면은
 * `gold`. 톤을 고르는 순간 강조색이 따라 바뀌므로 강사가 대비를 깨뜨릴 수 없다.
 * `tones.test.ts`가 `tokens`의 조합을 globals.css 실측 대비로 잠근다.
 *
 * Tailwind가 소스에서 클래스를 찾을 수 있도록 클래스 문자열은 리터럴로 적는다.
 */
export interface ToneStyle {
  /** 섹션 바탕 + 기본 글자색. */
  section: string;
  /** 보조 문구. */
  sub: string;
  /** 섹션 머리표·강조 글자. */
  accent: string;
  /** 섹션 안의 카드 면. */
  card: string;
  /** 카드 테두리. */
  border: string;
  /** 대비 검사용 토큰명(globals.css의 --color-*). card는 텍스트가 얹히는 면이다. */
  tokens: { bg: string; fg: string; sub: string; accent: string; card: string };
}

export const TONE_STYLES: Record<Tone, ToneStyle> = {
  light: {
    section: 'bg-cream text-brown',
    sub: 'text-brown-medium',
    accent: 'text-gold-deep',
    card: 'bg-white',
    border: 'border-brown-light',
    tokens: { bg: 'cream', fg: 'brown', sub: 'brown-medium', accent: 'gold-deep', card: 'white' },
  },
  white: {
    section: 'bg-white text-brown',
    sub: 'text-brown-medium',
    accent: 'text-gold-deep',
    card: 'bg-cream',
    border: 'border-brown-light',
    tokens: { bg: 'white', fg: 'brown', sub: 'brown-medium', accent: 'gold-deep', card: 'cream' },
  },
  dark: {
    section: 'bg-brown text-cream',
    sub: 'text-brown-light',
    accent: 'text-gold',
    card: 'bg-hero-ink',
    border: 'border-white/10',
    tokens: { bg: 'brown', fg: 'cream', sub: 'brown-light', accent: 'gold', card: 'hero-ink' },
  },
};

/** 편집기 표시용 한국어 라벨(운영자 콘솔 — i18n 범위 밖). */
export const TONE_LABELS: Record<Tone, string> = {
  light: '밝게',
  white: '흰색',
  dark: '어둡게',
};
