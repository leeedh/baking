import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultCoursePage } from './defaults';
import { parseCoursePage } from './schema';
import { hasContent, publicSnapshot, toSectionViews } from './view';

describe('상세페이지 화면 매핑', () => {
  it('빈 템플릿은 자동 섹션(hero·curriculum)만 남는다', () => {
    expect(toSectionViews(defaultCoursePage(), 'ko').map((s) => s.type)).toEqual([
      'hero',
      'curriculum',
    ]);
  });

  it('숨긴 섹션은 내용이 있어도 빠진다', () => {
    const p = defaultCoursePage();
    const a = p.sections[3];
    if (a.type === 'audience') {
      a.items = [{ ko: '입문자' }];
      a.hidden = true;
    }
    expect(toSectionViews(p, 'ko').some((s) => s.type === 'audience')).toBe(false);
  });

  it('로케일 값이 없으면 ko로 폴백하고, 빈 항목은 버린다', () => {
    const p = defaultCoursePage();
    const a = p.sections[3];
    if (a.type === 'audience')
      a.items = [{ ko: '입문자', en: 'Beginners' }, { ko: '홈베이커' }, { ko: '  ' }];
    const view = toSectionViews(p, 'en').find((s) => s.type === 'audience');
    expect(view && view.type === 'audience' ? view.items : []).toEqual(['Beginners', '홈베이커']);
  });

  it('FAQ는 질문과 답이 모두 있어야 내용으로 친다', () => {
    const p = defaultCoursePage();
    const f = p.sections[6];
    if (f.type === 'faq') {
      f.items = [{ q: { ko: '오븐 크기?' }, a: { ko: '' } }];
      expect(hasContent(f)).toBe(false);
      f.items[0].a = { ko: '미니 오븐도 됩니다.' };
      expect(hasContent(f)).toBe(true);
    }
  });

  it('영어만 채운 섹션도 /en에 나오므로 비어 있지 않다', () => {
    const p = defaultCoursePage();
    const f = p.sections[6];
    if (f.type === 'faq') {
      f.items = [{ q: { ko: '', en: 'Oven size?' }, a: { ko: '', en: 'A mini oven works.' } }];
      expect(hasContent(f)).toBe(true);
      expect(toSectionViews(p, 'en').some((s) => s.type === 'faq')).toBe(true);
    }
  });

  it('섹션 순서를 지킨다', () => {
    const p = defaultCoursePage();
    const a = p.sections[3];
    if (a.type === 'audience') a.items = [{ ko: '입문자' }];
    // 추천 대상을 커리큘럼 뒤로 옮긴다.
    const [audience] = p.sections.splice(3, 1);
    p.sections.splice(5, 0, audience);
    expect(toSectionViews(p, 'ko').map((s) => s.type)).toEqual(['hero', 'curriculum', 'audience']);
  });
});

describe('로케일별 내용 판정', () => {
  it('ko가 비고 en만 찬 항목은 영어 화면에 나온다(한국어 화면엔 빠진다)', () => {
    const p = defaultCoursePage();
    const a = p.sections[3];
    if (a.type === 'audience') a.items = [{ ko: '', en: 'Beginners' }];
    const en = toSectionViews(p, 'en').find((s) => s.type === 'audience');
    expect(en && en.type === 'audience' ? en.items : []).toEqual(['Beginners']);
    expect(toSectionViews(p, 'ko').some((s) => s.type === 'audience')).toBe(false);
  });

  it('en이 명시적으로 비어 있으면 ko로 폴백해 빈 섹션이 되지 않는다', () => {
    const p = defaultCoursePage();
    const a = p.sections[3];
    if (a.type === 'audience') a.items = [{ ko: '입문자', en: '' }];
    const en = toSectionViews(p, 'en').find((s) => s.type === 'audience');
    expect(en && en.type === 'audience' ? en.items : []).toEqual(['입문자']);
  });

  it('모든 항목이 비면 섹션째 빠지고, 자동 섹션은 남는다', () => {
    const p = defaultCoursePage();
    const f = p.sections[6];
    if (f.type === 'faq') f.items = [{ q: { ko: '', en: '' }, a: { ko: '', en: '' } }];
    expect(toSectionViews(p, 'en').map((s) => s.type)).toEqual(['hero', 'curriculum']);
  });
});

describe('게시 공개본', () => {
  const filled = () => {
    const page = defaultCoursePage();
    page.sections = page.sections.map((s) => {
      if (s.type === 'gallery') {
        return {
          ...s,
          hidden: true,
          tone: 'dark',
          photos: [{ url: 'https://x/secret.jpg', alt: { ko: '비밀' }, caption: { ko: '' } }],
        };
      }
      if (s.type === 'faq') {
        return { ...s, items: [{ q: { ko: '질문' }, a: { ko: '답' } }] };
      }
      return s;
    }) as typeof page.sections;
    return page;
  };

  it('숨긴 섹션의 글·사진 주소를 공개본에 남기지 않는다', () => {
    const snap = publicSnapshot(filled());
    expect(JSON.stringify(snap)).not.toContain('secret.jpg');
    const gallery = snap.sections.find((s) => s.type === 'gallery');
    expect(gallery).toMatchObject({ hidden: true, tone: 'dark', photos: [] });
  });

  it('보이는 섹션은 그대로 두고 스키마도 통과한다', () => {
    const snap = publicSnapshot(filled());
    expect(snap.sections.find((s) => s.type === 'faq')).toMatchObject({
      items: [{ q: { ko: '질문' } }],
    });
    expect(snap.sections.map((s) => s.type)).toEqual(filled().sections.map((s) => s.type));
    expect(parseCoursePage(snap)).not.toBeNull();
  });

  it('배치가 그리지 않는 사진은 공개본에 싣지 않는다(초안은 그대로)', () => {
    const page = defaultCoursePage();
    const photo = (n: string) => ({
      url: `https://x/${n}.jpg`,
      alt: { ko: n },
      caption: { ko: '' },
    });
    page.sections = page.sections.map((s) => {
      if (s.type === 'gallery')
        return { ...s, variant: 'single', photos: [photo('a'), photo('b')] };
      if (s.type === 'skills') {
        return { ...s, variant: 'list', photoUrl: 'https://x/skill.jpg', items: [] };
      }
      return s;
    }) as typeof page.sections;
    const json = JSON.stringify(publicSnapshot(page));
    expect(json).toContain('a.jpg');
    expect(json).not.toContain('b.jpg');
    expect(json).not.toContain('skill.jpg');
    expect(JSON.stringify(page)).toContain('b.jpg');
  });

  it('여러 장 배치의 사진·옆 사진 배치는 그대로 싣는다', () => {
    const page = defaultCoursePage();
    const photo = (n: string) => ({
      url: `https://x/${n}.jpg`,
      alt: { ko: n },
      caption: { ko: '' },
    });
    page.sections = page.sections.map((s) => {
      if (s.type === 'gallery') return { ...s, variant: 'two', photos: [photo('a'), photo('b')] };
      if (s.type === 'skills') {
        return {
          ...s,
          variant: 'right',
          photoUrl: 'https://x/skill.jpg',
          items: [{ name: { ko: '반죽' }, desc: { ko: '' } }],
        };
      }
      return s;
    }) as typeof page.sections;
    const json = JSON.stringify(publicSnapshot(page));
    expect(json).toContain('b.jpg');
    expect(json).toContain('skill.jpg');
  });
});

describe('공개본 백필 마이그레이션', () => {
  it('SQL의 빈 템플릿이 defaultCoursePage()와 같다(publicSnapshot과 같은 규칙)', () => {
    const sql = readFileSync(
      join(
        process.cwd(),
        'supabase/migrations/20261222062500_course_page_public_snapshot_backfill.sql',
      ),
      'utf8',
    );
    const match = sql.match(/BLANK_TEMPLATE_START\s*'([^']+)'::jsonb\s*-- BLANK_TEMPLATE_END/);
    expect(match).not.toBeNull();
    expect(JSON.parse(match?.[1] ?? 'null')).toEqual(defaultCoursePage());
  });
});

describe('공개본 — 그려지지 않는 항목·언어 값', () => {
  const page = () => {
    const p = defaultCoursePage();
    p.sections = p.sections.map((s) => {
      if (s.type === 'faq') {
        return {
          ...s,
          items: [
            { q: { ko: '' }, a: { ko: 'FAQ-ORPHAN-ANSWER' } },
            { q: { ko: '질문' }, a: { ko: '답' } },
            { q: { ko: '', en: 'Q' }, a: { ko: 'FAQ-KO-UNREAD', en: 'A' } },
            { q: { ko: '', en: 'Q2' }, a: { ko: '답2' } },
          ],
        };
      }
      if (s.type === 'skills') {
        return {
          ...s,
          items: [
            { name: { ko: '' }, desc: { ko: 'SKILL-ORPHAN-DESC' } },
            { name: { ko: '라미네이팅', en: 'Laminating' }, desc: { ko: '접기', en: '' } },
          ],
        };
      }
      return s;
    }) as typeof p.sections;
    return p;
  };

  it('어느 언어 화면에도 그려지지 않는 FAQ 답·기술 설명은 공개본에 싣지 않는다(초안은 그대로)', () => {
    const p = page();
    const json = JSON.stringify(publicSnapshot(p));
    expect(json).not.toContain('FAQ-ORPHAN-ANSWER');
    expect(json).not.toContain('SKILL-ORPHAN-DESC');
    // 영어 값이 있어 한국어 값이 어디에서도 읽히지 않는 경우
    expect(json).not.toContain('FAQ-KO-UNREAD');
    expect(JSON.stringify(p)).toContain('FAQ-ORPHAN-ANSWER');
    expect(parseCoursePage(publicSnapshot(p))).not.toBeNull();
  });

  it('영어 화면이 폴백으로 읽는 한국어 값은 남긴다', () => {
    const json = JSON.stringify(publicSnapshot(page()));
    expect(json).toContain('답2');
    expect(json).toContain('접기');
  });

  it('공개본은 모든 로케일에서 원본과 같은 화면을 그린다', () => {
    const p = page();
    const snap = publicSnapshot(p);
    for (const l of ['ko', 'en']) {
      expect(toSectionViews(snap, l)).toEqual(toSectionViews(p, l));
    }
  });
});

describe('공개본 — 기술 사진', () => {
  it('그려지는 기술이 하나도 없으면 옆 사진도 싣지 않는다(초안은 그대로)', () => {
    const p = defaultCoursePage();
    p.sections = p.sections.map((s) =>
      s.type === 'skills'
        ? {
            ...s,
            variant: 'right',
            photoUrl: 'https://x/lonely.jpg',
            items: [{ name: { ko: '', en: '' }, desc: { ko: '설명' } }],
          }
        : s,
    ) as typeof p.sections;
    const snap = publicSnapshot(p);
    expect(JSON.stringify(snap)).not.toContain('lonely.jpg');
    expect(JSON.stringify(p)).toContain('lonely.jpg');
    for (const l of ['ko', 'en']) {
      expect(toSectionViews(snap, l)).toEqual(toSectionViews(p, l));
    }
  });

  it('영어 화면에만 그려지는 기술이 있어도 사진은 남긴다', () => {
    const p = defaultCoursePage();
    p.sections = p.sections.map((s) =>
      s.type === 'skills'
        ? {
            ...s,
            variant: 'left',
            photoUrl: 'https://x/kept.jpg',
            items: [{ name: { ko: '', en: 'Glazing' }, desc: { ko: '' } }],
          }
        : s,
    ) as typeof p.sections;
    expect(JSON.stringify(publicSnapshot(p))).toContain('kept.jpg');
  });
});

describe('공개본 — 추천 대상·재료/도구의 빈 항목', () => {
  const page = () => {
    const p = defaultCoursePage();
    p.sections = p.sections.map((s) => {
      const items = [{ ko: '' }, { ko: '버터' }, { ko: '  ' }, { ko: '', en: 'Flour' }];
      if (s.type === 'audience') return { ...s, items };
      if (s.type === 'materials') return { ...s, required: items, optional: [{ ko: '' }] };
      return s;
    });
    return p;
  };

  it('어느 언어 화면에도 그려지지 않는 항목은 빼고 en만 있는 항목은 남긴다', () => {
    const published = publicSnapshot(page());
    const kept = [{ ko: '버터' }, { ko: '', en: 'Flour' }];
    for (const s of published.sections) {
      if (s.type === 'audience') expect(s.items).toEqual(kept);
      if (s.type === 'materials') {
        expect(s.required).toEqual(kept);
        expect(s.optional).toEqual([]);
      }
    }
  });

  it('ko·en 화면 결과는 게시 전과 같고 초안은 바뀌지 않는다', () => {
    const draft = page();
    const before = JSON.stringify(draft);
    const published = publicSnapshot(draft);
    for (const locale of ['ko', 'en']) {
      expect(toSectionViews(published, locale)).toEqual(toSectionViews(draft, locale));
    }
    expect(JSON.stringify(draft)).toBe(before);
  });
});
