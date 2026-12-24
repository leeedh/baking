import { describe, expect, it } from 'vitest';
import { defaultCoursePage } from './defaults';
import { toPreviewViews } from './sample';
import type { CoursePage, PageSection, SectionType } from './schema';
import { publicSnapshot, toSectionViews } from './view';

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
