import { defaultCoursePage } from '@/lib/course-page/defaults';
import { describe, expect, it } from 'vitest';
import { type BlockerInput, DEFAULT_COURSE_TITLE, courseBlockers } from './blockers';

function input(patch: Partial<BlockerInput> = {}): BlockerInput {
  const page = defaultCoursePage();
  for (const s of page.sections) {
    if (s.type === 'gallery') {
      s.photos = [
        {
          url: 'https://x.supabase.co/storage/v1/object/public/course-images/pages/c/1.jpg',
          alt: { ko: '' },
          caption: { ko: '' },
        },
      ];
    }
    if (s.type === 'skills') s.items = [{ name: { ko: '푀유타주' }, desc: { ko: '' } }];
    if (s.type === 'audience') s.items = [{ ko: '입문자' }];
    if (s.type === 'materials') s.required = [{ ko: '버터' }];
    if (s.type === 'faq') s.items = [{ q: { ko: '오븐?' }, a: { ko: '미니 오븐 가능' } }];
  }
  return {
    course: {
      titleKo: '밀푀유 클래스',
      thumbnailUrl: 'https://x/cover.jpg',
      priceKrw: 49000,
      quizLevels: ['beginner'],
      quizTastes: ['french'],
    },
    lessons: [{ chapterIndex: 1, hasVideo: true, isPreview: true }],
    page,
    pageStatus: 'synced',
    ...patch,
  };
}

describe('공개 전 확인 목록', () => {
  it('다 갖춘 클래스는 항목이 없다', () => {
    expect(courseBlockers(input())).toEqual([]);
  });

  it('항목마다 고칠 메뉴를 가리킨다', () => {
    const result = courseBlockers(
      input({
        course: {
          titleKo: DEFAULT_COURSE_TITLE,
          thumbnailUrl: '',
          priceKrw: 0,
          quizLevels: [],
          quizTastes: [],
        },
        lessons: [{ chapterIndex: 0, hasVideo: false, isPreview: false }],
      }),
    );
    const byMenu = (menu: string) => result.filter((b) => b.menu === menu).length;
    expect(byMenu('info')).toBe(3); // 명칭 · 커버 · 추천 진단 대상
    expect(byMenu('price')).toBe(1);
    expect(byMenu('curriculum')).toBe(3);
  });

  it('보이는데 비어 있는 섹션만 알린다(숨긴 섹션은 제외)', () => {
    const base = input();
    const faq = base.page.sections.find((s) => s.type === 'faq');
    if (faq?.type === 'faq') faq.items = [];
    expect(courseBlockers(base).map((b) => b.menu)).toEqual(['page']);

    if (faq) faq.hidden = true;
    expect(courseBlockers(base)).toEqual([]);
  });

  it('영어 내용만 있는 섹션은 한국어 화면에서만 빠진다고 알린다', () => {
    const base = input();
    const faq = base.page.sections.find((s) => s.type === 'faq');
    if (faq?.type === 'faq')
      faq.items = [{ q: { ko: '', en: 'Oven?' }, a: { ko: '', en: 'Any.' } }];
    const result = courseBlockers(base);
    expect(result).toHaveLength(1);
    expect(result[0].message).toContain('한국어 화면');
    expect(result[0].message).not.toContain('비어 있어');
  });

  it('한 번도 게시하지 않았으면 알린다', () => {
    const result = courseBlockers(input({ pageStatus: 'none' }));
    expect(result).toHaveLength(1);
    expect(result[0].menu).toBe('page');
  });
});
