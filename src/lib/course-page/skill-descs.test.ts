import { describe, expect, it } from 'vitest';
import { defaultCoursePage } from './defaults';
import { type CoursePage, LIMITS, parseCoursePage } from './schema';
import { publicSnapshot, toSectionViews } from './view';

function withItem(item: Record<string, unknown>): CoursePage {
  const page = defaultCoursePage();
  page.sections = page.sections.map((s) =>
    s.type === 'skills' ? { ...s, items: [item as (typeof s.items)[number]] } : s,
  );
  return page;
}

const items = (page: CoursePage, locale = 'ko') => {
  const v = toSectionViews(page, locale).find((s) => s.type === 'skills');
  return v?.type === 'skills' ? v.items : [];
};

describe('배우는 기술의 설명 여러 줄', () => {
  it('설명이 하나뿐인 기존 데이터는 그대로 읽힌다', () => {
    const page = withItem({ name: { ko: '반죽' }, desc: { ko: '접기' } });
    expect(parseCoursePage(page)).not.toBeNull();
    expect(items(page)).toEqual([{ name: '반죽', desc: '접기' }]);
  });

  it('추가 설명은 순서대로 보이고 빈 줄은 뺀다', () => {
    const page = withItem({
      name: { ko: '반죽' },
      desc: { ko: '' },
      moreDescs: [{ ko: '둘' }, { ko: ' ' }, { ko: '넷' }],
    });
    expect(items(page)).toEqual([{ name: '반죽', desc: '둘', moreDescs: ['넷'] }]);
  });

  it('줄 수 상한을 넘으면 거부한다', () => {
    const moreDescs = Array.from({ length: LIMITS.skillDescs }, () => ({ ko: 'x' }));
    expect(parseCoursePage(withItem({ name: { ko: 'n' }, desc: { ko: 'd' }, moreDescs }))).toBe(
      null,
    );
  });

  it('공개본은 그려지지 않는 추가 설명을 싣지 않고 화면은 같다', () => {
    const page = withItem({
      name: { ko: '반죽', en: 'Dough' },
      desc: { ko: '하나' },
      moreDescs: [{ ko: '' }, { ko: '둘', en: 'Two' }],
    });
    const snapshot = publicSnapshot(page);
    for (const locale of ['ko', 'en']) {
      expect(items(snapshot, locale)).toEqual(items(page, locale));
    }
    const skills = snapshot.sections.find((s) => s.type === 'skills');
    expect(skills?.type === 'skills' && skills.items[0].moreDescs).toEqual([
      { ko: '둘', en: 'Two' },
    ]);
  });

  it('보이지 않는 항목의 추가 설명은 공개본에서 빠진다', () => {
    const page = withItem({ name: { ko: '' }, desc: { ko: '' }, moreDescs: [{ ko: 'ORPHAN' }] });
    expect(JSON.stringify(publicSnapshot(page))).not.toContain('ORPHAN');
  });
});
