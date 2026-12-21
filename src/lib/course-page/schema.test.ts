import { beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultCoursePage } from './defaults';
import {
  CoursePageSchema,
  DraftRevisionSchema,
  LIMITS,
  pageImagesBelongTo,
  parseCoursePage,
} from './schema';

const OWN = 'https://abc.supabase.co/storage/v1/object/public/course-images/pages/c1/x.jpg';

// 사진 URL은 우리 스토리지 origin과 비교한다(course-image.ts).
beforeAll(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
});

function page() {
  return defaultCoursePage();
}

function withSection(patch: (sections: ReturnType<typeof page>['sections']) => void) {
  const p = page();
  patch(p.sections);
  return p;
}

describe('상세페이지 스키마', () => {
  it('기본 템플릿은 그대로 통과한다', () => {
    expect(CoursePageSchema.safeParse(page()).success).toBe(true);
  });

  it('섹션 종류가 빠지거나 겹치면 거부한다', () => {
    const missing = withSection((s) => s.pop());
    expect(CoursePageSchema.safeParse(missing).success).toBe(false);

    const dup = withSection((s) => {
      s[6] = { type: 'hero', tone: 'light', hidden: false };
    });
    expect(CoursePageSchema.safeParse(dup).success).toBe(false);
  });

  it('대표 요약은 맨 위, 자동 섹션은 숨김 불가', () => {
    const heroMoved = withSection((s) => {
      const [hero] = s.splice(0, 1);
      s.push(hero);
    });
    expect(CoursePageSchema.safeParse(heroMoved).success).toBe(false);

    const curriculumHidden = withSection((s) => {
      s[5].hidden = true;
    });
    expect(CoursePageSchema.safeParse(curriculumHidden).success).toBe(false);

    // 강사 섹션은 숨겨도 된다.
    const faqHidden = withSection((s) => {
      s[6].hidden = true;
    });
    expect(CoursePageSchema.safeParse(faqHidden).success).toBe(true);
  });

  it('없는 섹션 종류·톤·배치는 거부한다', () => {
    const badType = { ...page(), sections: [...page().sections, { type: 'html', tone: 'light' }] };
    expect(CoursePageSchema.safeParse(badType).success).toBe(false);

    const badTone = withSection((s) => {
      (s[0] as { tone: string }).tone = 'neon';
    });
    expect(CoursePageSchema.safeParse(badTone).success).toBe(false);

    const badVariant = withSection((s) => {
      (s[1] as { variant: string }).variant = 'three';
    });
    expect(CoursePageSchema.safeParse(badVariant).success).toBe(false);
  });

  it('우리 버킷 pages/ 아래 사진만 받는다', () => {
    const photo = (url: string) =>
      withSection((s) => {
        const g = s[1];
        if (g.type === 'gallery') g.photos = [{ url, alt: { ko: '' }, caption: { ko: '' } }];
      });
    expect(CoursePageSchema.safeParse(photo(OWN)).success).toBe(true);
    expect(CoursePageSchema.safeParse(photo('https://evil.example.com/x.jpg')).success).toBe(false);
    // 커버 이미지 경로(<courseId>/…)는 섹션 사진이 아니다.
    expect(
      CoursePageSchema.safeParse(
        photo('https://abc.supabase.co/storage/v1/object/public/course-images/c1/cover.jpg'),
      ).success,
    ).toBe(false);
    expect(CoursePageSchema.safeParse(photo(OWN.replace('https', 'http'))).success).toBe(false);
  });

  it('글자 수와 항목 수 상한을 넘기면 거부한다', () => {
    const longName = withSection((s) => {
      const k = s[2];
      if (k.type === 'skills') {
        k.items = [{ name: { ko: '가'.repeat(LIMITS.skillName + 1) }, desc: { ko: '' } }];
      }
    });
    expect(CoursePageSchema.safeParse(longName).success).toBe(false);

    const tooMany = withSection((s) => {
      const a = s[3];
      if (a.type === 'audience') {
        a.items = Array.from({ length: LIMITS.audience + 1 }, () => ({ ko: '대상' }));
      }
    });
    expect(CoursePageSchema.safeParse(tooMany).success).toBe(false);
  });

  it('HTML·스타일 같은 모르는 필드는 버린다', () => {
    const extra = withSection((s) => {
      (s[0] as Record<string, unknown>).html = '<script>alert(1)</script>';
    });
    const parsed = parseCoursePage(extra);
    expect(parsed).not.toBeNull();
    expect(JSON.stringify(parsed)).not.toContain('script');
  });

  it('형식이 어긋난 jsonb는 null로 읽는다(호출부가 폴백)', () => {
    expect(parseCoursePage(null)).toBeNull();
    expect(parseCoursePage({ schemaVersion: 2, sections: [] })).toBeNull();
    expect(parseCoursePage('oops')).toBeNull();
  });
});

describe('pageImagesBelongTo', () => {
  function withPhotos(galleryUrl: string, skillsUrl: string | null) {
    return withSection((s) => {
      for (const sec of s) {
        if (sec.type === 'gallery')
          sec.photos = [{ url: galleryUrl, alt: { ko: '' }, caption: { ko: '' } }];
        if (sec.type === 'skills') sec.photoUrl = skillsUrl;
      }
    });
  }

  it('이 클래스 폴더의 사진만 있으면 통과한다', () => {
    expect(pageImagesBelongTo(withPhotos(OWN, OWN), 'c1')).toBe(true);
    expect(pageImagesBelongTo(page(), 'c1')).toBe(true);
  });

  it('다른 클래스 폴더의 사진이 하나라도 있으면 거부한다', () => {
    const other = OWN.replace('/pages/c1/', '/pages/c2/');
    expect(pageImagesBelongTo(withPhotos(OWN, other), 'c1')).toBe(false);
    expect(pageImagesBelongTo(withPhotos(other, null), 'c1')).toBe(false);
  });
});

describe('DraftRevisionSchema', () => {
  it('DB가 돌려주는 형식(마이크로초·오프셋)과 Z 표기를 받는다', () => {
    expect(DraftRevisionSchema.safeParse('2026-12-21T05:00:00.123456+00:00').success).toBe(true);
    expect(DraftRevisionSchema.safeParse('2026-12-21T05:00:00Z').success).toBe(true);
  });

  it('시각이 아닌 값은 거부한다(DB까지 보내 500이 되지 않게)', () => {
    for (const v of ['nope', '', '2026-12-21', '2026-12-21T05:00:00', "1'; drop table x;--"]) {
      expect(DraftRevisionSchema.safeParse(v).success).toBe(false);
    }
  });
});
