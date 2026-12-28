import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AA_NORMAL_TEXT, contrastRatio, parseColorTokens } from '../color-contrast';
import { TONES } from './schema';
import { TONE_STYLES } from './tones';

const tokens: Record<string, string> = {
  white: '#ffffff', // Tailwind 기본값 — globals.css에 선언하지 않는다.
  ...parseColorTokens(readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf-8')),
};

function token(name: string): string {
  const hex = tokens[name];
  if (!hex) throw new Error(`globals.css에 --color-${name}이 없습니다.`);
  return hex;
}

/**
 * 강사가 고를 수 있는 톤 전부에서 글자가 AA(4.5:1)를 넘는지 잠근다.
 * 톤 하나가 바뀌면 모든 클래스 상세페이지가 함께 바뀌므로, 여기가 대비의 유일한 관문이다.
 */
describe.each(TONES)('배경 톤 %s의 텍스트 대비', (tone) => {
  const t = TONE_STYLES[tone].tokens;

  it.each([
    ['본문', t.fg, t.bg],
    ['보조 문구', t.sub, t.bg],
    ['강조', t.accent, t.bg],
    ['카드 위 본문', t.fg, t.card],
    ['카드 위 보조 문구', t.sub, t.card],
  ])('%s (%s on %s)', (_label, fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });

  it('토큰명과 Tailwind 클래스가 같은 색을 가리킨다', () => {
    const s = TONE_STYLES[tone];
    expect(s.section).toContain(`bg-${t.bg}`);
    expect(s.section).toContain(`text-${t.fg}`);
    expect(s.sub).toBe(`text-${t.sub}`);
    expect(s.accent).toBe(`text-${t.accent}`);
    expect(s.card).toBe(`bg-${t.card}`);
  });
});

describe('DC-56 골드 방향', () => {
  it('어두운 톤은 gold, 밝은 톤은 gold-deep', () => {
    expect(TONE_STYLES.dark.tokens.accent).toBe('gold');
    expect(TONE_STYLES.light.tokens.accent).toBe('gold-deep');
    expect(TONE_STYLES.white.tokens.accent).toBe('gold-deep');
  });
});
