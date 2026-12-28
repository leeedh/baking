import { describe, expect, it } from 'vitest';
import { defaultCoursePage } from './defaults';
import {
  editedText,
  fieldMemory,
  gallerySampleCaptions,
  orSample,
  removeAt,
  sampleRows,
  sampleText,
  toPreviewViews,
} from './sample';
import { type CoursePage, LIMITS, type PageSection, type SectionType } from './schema';
import { hasContent, publicSnapshot, toSectionViews } from './view';

function withSection(type: SectionType, patch: Record<string, unknown>): CoursePage {
  const page = defaultCoursePage();
  page.sections = page.sections.map((s) =>
    s.type === type ? ({ ...s, ...patch } as PageSection) : s,
  );
  return page;
}

const view = <T extends SectionType>(page: CoursePage, type: T) =>
  toPreviewViews(page).find((v) => v.type === type) as Extract<
    ReturnType<typeof toPreviewViews>[number],
    { type: T }
  >;

describe('편집기 미리보기의 예시 채우기', () => {
  it('빈 템플릿은 모든 섹션이 예시로 보인다', () => {
    const views = toPreviewViews(defaultCoursePage());
    expect(views.map((v) => v.type)).toEqual(defaultCoursePage().sections.map((s) => s.type));
    expect(view(defaultCoursePage(), 'skills').items.length).toBeGreaterThan(0);
    expect(view(defaultCoursePage(), 'faq').sample).toBe(true);
  });

  it('예시는 저장 형식·수강생 화면·공개본에 섞이지 않는다', () => {
    const page = defaultCoursePage();
    const before = JSON.stringify(page);
    toPreviewViews(page);
    expect(JSON.stringify(page)).toBe(before);
    expect(toSectionViews(page, 'ko').map((v) => v.type)).toEqual(['hero', 'curriculum']);
    expect(publicSnapshot(page)).toEqual(defaultCoursePage());
  });

  it('갤러리는 배치에 맞는 수의 이미지 자리를 보인다', () => {
    for (const [variant, count] of [
      ['single', 1],
      ['two', 2],
      ['scroll', 3],
    ] as const) {
      const photos = view(withSection('gallery', { variant }), 'gallery').photos;
      expect(photos).toHaveLength(count);
      expect(photos.every((p) => p.url === null)).toBe(true);
    }
  });

  it('입력을 시작하면 예시가 사라지고 입력값만 남는다', () => {
    const page = withSection('audience', { items: [{ ko: '입문자' }] });
    const audience = view(page, 'audience');
    expect(audience.items).toEqual(['입문자']);
    expect(audience.sample).toBeUndefined();
  });

  it('기술 사진이 없으면 항목을 입력해도 사진 자리를 보이고, 목록형은 보이지 않는다', () => {
    const items = [{ name: { ko: '반죽' }, desc: { ko: '' } }];
    expect(view(withSection('skills', { items }), 'skills').photoPlaceholder).toBe(true);
    expect(
      view(withSection('skills', { items, variant: 'list' }), 'skills').photoPlaceholder,
    ).toBeUndefined();
  });

  it('준비물은 필수·선택을 따로 채우고 어느 묶음이 예시인지 알린다', () => {
    const materials = view(withSection('materials', { required: [{ ko: '버터' }] }), 'materials');
    expect(materials.required).toEqual(['버터']);
    expect(materials.optional.length).toBeGreaterThan(0);
    expect(materials.sampleGroups).toEqual(['optional']);
  });

  it('짝의 한쪽만 입력해도 예시 대신 입력값을 보인다', () => {
    const faq = view(
      withSection('faq', { items: [{ q: { ko: '보관은?' }, a: { ko: '' } }] }),
      'faq',
    );
    expect(faq.sample).toBeUndefined();
    expect(faq.items).toEqual([{ q: '보관은?', a: '답변을 입력하세요' }]);

    const items = [{ name: { ko: '' }, desc: { ko: '접는 법' } }];
    const skills = view(withSection('skills', { items }), 'skills');
    expect(skills.sample).toBeUndefined();
    expect(skills.items).toEqual([{ name: '기술 이름', desc: '접는 법' }]);
  });

  it('숨긴 섹션은 예시도 보이지 않는다', () => {
    expect(view(withSection('faq', { hidden: true }), 'faq')).toBeUndefined();
  });
});

/** 예시 행을 모든 섹션의 입력란에 깔아 둔 상태(행을 빼거나 옮기면 이 모양으로 저장된다). */
function pageWithSampleRows() {
  const rows = sampleRows();
  const page = defaultCoursePage();
  page.sections = page.sections.map((s): PageSection => {
    if (s.type === 'audience') return { ...s, items: rows.audience };
    if (s.type === 'materials') return { ...s, required: rows.required, optional: rows.optional };
    if (s.type === 'skills') return { ...s, items: rows.skills };
    if (s.type === 'faq') return { ...s, items: rows.faq };
    return s;
  });
  return { rows, page };
}

describe('입력란의 예시 행', () => {
  it('값은 비어 있고 보여 줄 예시만 따로 가진다', () => {
    const rows = sampleRows();
    expect(rows.audience[0].ko).toBe('');
    expect(sampleText(rows.audience[0])).toBe('페이스트리 결이 늘 무너졌던 분');
    expect(sampleText(rows.faq[0].a)).toBeTruthy();
    expect(JSON.stringify(rows)).not.toContain('페이스트리');
  });

  it('저장돼도 비어 있음이고 수강생 화면·공개본에 예시가 없다', () => {
    const { page } = pageWithSampleRows();
    for (const s of page.sections) {
      if (s.type !== 'hero' && s.type !== 'curriculum') expect(hasContent(s)).toBe(false);
    }
    expect(toSectionViews(page, 'ko').map((v) => v.type)).toEqual(['hero', 'curriculum']);
    const published = JSON.stringify(publicSnapshot(page));
    for (const text of ['무염버터', '페이스트리', '푀유타주', '오븐이']) {
      expect(published).not.toContain(text);
    }
  });

  it('고친 칸만 값이 되고, 손대지 않은 칸의 예시는 따라 남는다', () => {
    const rows = sampleRows();
    const [first, second] = rows.required;
    // 편집기는 고친 칸을 새 객체로 바꾼다 — 지워서 빈칸이 돼도 예시는 돌아오지 않는다.
    const items = [second, { ...first, ko: '' }];
    expect(sampleText(items[0])).toBeTruthy();
    expect(sampleText(items[1])).toBeUndefined();
  });

  it('갤러리 예시 자리는 배치에 맞는 수만큼이다', () => {
    expect(gallerySampleCaptions('single')).toHaveLength(1);
    expect(gallerySampleCaptions('two')).toHaveLength(2);
    expect(gallerySampleCaptions('scroll')).toHaveLength(3);
  });

  it('예시 문구는 입력 상한 안이다', () => {
    const rows = sampleRows();
    const fits = (list: Array<{ ko: string }>, max: number) => {
      for (const t of list) expect((sampleText(t) ?? '').length).toBeLessThanOrEqual(max);
    };
    fits(rows.audience, LIMITS.audienceItem);
    fits([...rows.required, ...rows.optional], LIMITS.materialItem);
    fits(
      rows.skills.map((i) => i.name),
      LIMITS.skillName,
    );
    fits(
      rows.skills.map((i) => i.desc),
      LIMITS.skillDesc,
    );
    fits(
      rows.faq.map((i) => i.q),
      LIMITS.faqQuestion,
    );
    fits(
      rows.faq.map((i) => i.a),
      LIMITS.faqAnswer,
    );
  });
});

describe('예시 행으로 대신할지', () => {
  const sample = sampleRows().audience;
  const pick = (items: Array<{ ko: string; en?: string }>) => orSample(items, sample, (t) => [t]);

  it('항목이 없거나, 불러온 빈 행뿐이면 예시를 보인다', () => {
    expect(pick([])).toBe(sample);
    expect(pick([{ ko: '' }, { ko: '' }])).toBe(sample);
  });

  it('이번에 지우거나 추가한 빈칸은 그대로 둔다', () => {
    const cleared = [editedText({ ko: '' })];
    expect(pick(cleared)).toBe(cleared);
  });

  it('직접 마지막 행을 빼면 빈 목록을 그대로 둔다', () => {
    const emptied = removeAt([sample[0]], 0);
    expect(emptied).toEqual([]);
    expect(pick(emptied)).toBe(emptied);
  });

  it('중간 행을 빼면 나머지와 예시 연결이 남는다', () => {
    const rest = removeAt(sample, 1);
    expect(rest).toEqual([sample[0], sample[2]]);
    expect(sampleText(rest[1])).toBe(sampleText(sample[2]));
    expect(sample).toHaveLength(3);
    expect(pick(rest)).toBe(rest);
  });

  it('값(en 포함)이나 예시 연결이 있으면 그대로 둔다', () => {
    for (const items of [[{ ko: '버터' }], [{ ko: '', en: 'butter' }], [sample[1]]]) {
      expect(pick(items)).toBe(items);
    }
  });
});

/** 저장했다 다시 연 초안 — 객체가 새로 만들어져 예시 연결과 touched 표시가 없다. */
const reload = <T>(value: T): T => JSON.parse(JSON.stringify(value));

describe('초안을 다시 열었을 때의 빈 행', () => {
  it('손대지 않은 행에 같은 순서의 예시가 다시 붙고 저장값은 그대로다', () => {
    const rows = sampleRows();
    const [, second, third] = rows.audience;
    const loaded = reload([{ ko: '입문자' }, second, third, { ko: '' }]);
    const before = JSON.stringify(loaded);
    const shown = orSample(loaded, rows.audience, (t) => [t]);
    expect(shown).toBe(loaded);
    expect(shown.map(sampleText)).toEqual([
      undefined,
      sampleText(second),
      sampleText(third),
      undefined,
    ]);
    expect(JSON.stringify(loaded)).toBe(before);
  });

  it('한 칸이라도 직접 쓴 행과 이번에 비운 칸에는 붙이지 않는다', () => {
    const rows = sampleRows();
    const loaded = reload([
      { q: { ko: '보관은?' }, a: { ko: '' } },
      { q: { ko: '' }, a: { ko: '' } },
    ]);
    orSample(loaded, rows.faq, (i) => [i.q, i.a]);
    expect(sampleText(loaded[0].a)).toBeUndefined();
    expect(sampleText(loaded[1].q)).toBe(sampleText(rows.faq[1].q));

    const items = [{ ko: '버터' }, editedText({ ko: '' })];
    orSample(items, rows.required, (t) => [t]);
    expect(sampleText(items[1])).toBeUndefined();
  });
});

describe('미리보기의 예시는 입력란의 행을 따른다', () => {
  const only = (items: Array<{ ko: string }>) => withSection('audience', { items });

  it('예시 행을 빼거나 옮기면 그대로 반영되고 공개본에는 없다', () => {
    const rows = sampleRows();
    const [first, , third] = rows.audience;
    const page = only([third, first]);
    const audience = toPreviewViews(page, rows).find((v) => v.type === 'audience');
    expect(audience).toMatchObject({
      sample: true,
      items: [sampleText(third), sampleText(first)],
    });
    expect(JSON.stringify(publicSnapshot(page))).not.toContain(sampleText(first));
  });

  it('비운 목록은 미리보기에서도 빠진다', () => {
    const rows = sampleRows();
    const page = only(removeAt([rows.audience[0]], 0));
    expect(toPreviewViews(page, rows).some((v) => v.type === 'audience')).toBe(false);
  });

  it('기술·FAQ도 남은 예시 행만 보인다', () => {
    const rows = sampleRows();
    const page = withSection('faq', { items: [rows.faq[1]] });
    page.sections = page.sections.map((s) =>
      s.type === 'skills' ? { ...s, items: [rows.skills[2]] } : s,
    );
    const views = toPreviewViews(page, rows);
    const faq = views.find((v) => v.type === 'faq');
    const skills = views.find((v) => v.type === 'skills');
    expect(faq).toMatchObject({ items: [{ q: sampleText(rows.faq[1].q) }] });
    expect(faq?.type === 'faq' && faq.items).toHaveLength(1);
    expect(skills).toMatchObject({ items: [{ name: sampleText(rows.skills[2].name) }] });
  });

  it('재료·도구는 비운 묶음만 빠진다', () => {
    const rows = sampleRows();
    const page = withSection('materials', { required: removeAt([rows.required[0]], 0) });
    const materials = toPreviewViews(page, rows).find((v) => v.type === 'materials');
    expect(materials).toMatchObject({ required: [], sampleGroups: ['optional'] });
  });
});

describe('입력란의 값 반영', () => {
  const example = () => sampleText(sampleRows().required[0]) as string;

  it('그 칸에 예시로 보였던 문구가 되돌리기로 돌아오면 예시 칸이 된다', () => {
    const field = fieldMemory();
    field.see(example());
    const next = field.input({ ko: 'abc', en: 'x' }, example(), true);
    expect(next).toEqual({ ko: '', en: 'x' });
    expect(sampleText(next)).toBe(example());
    const page = withSection('materials', { required: [next] });
    expect(JSON.stringify(publicSnapshot(page))).not.toContain(example());
  });

  it('예시로 보인 적 없는 칸의 같은 문구는 되돌려도 저장한다', () => {
    sampleRows();
    const next = fieldMemory().input({ ko: 'abc' }, example(), true);
    expect(next).toEqual({ ko: example() });
    expect(sampleText(next)).toBeUndefined();
  });

  it('예시와 같은 문구를 직접 입력한 뒤로는 직접 쓴 글로 본다', () => {
    const field = fieldMemory();
    field.see(example());
    expect(field.input({ ko: '' }, example(), false)).toEqual({ ko: example() });
    expect(field.input({ ko: 'abc' }, example(), true)).toEqual({ ko: example() });
  });
});
