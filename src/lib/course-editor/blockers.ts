import { routing } from '@/i18n/routing';
import { SECTION_LABELS } from '@/lib/course-page/labels';
import type { CoursePage } from '@/lib/course-page/schema';
import type { PageStatus } from '@/lib/course-page/status';
import { toSectionViews } from '@/lib/course-page/view';

const LOCALE_LABEL: Record<string, string> = { ko: '한국어', en: '영어' };

/** 편집기 왼쪽 메뉴. 공개 전 확인 항목이 어느 메뉴에서 고칠 것인지 가리킨다. */
export type EditorMenu = 'info' | 'page' | 'curriculum' | 'price' | 'publish';

export interface Blocker {
  message: string;
  menu: EditorMenu;
}

export interface BlockerInput {
  course: {
    titleKo: string;
    thumbnailUrl: string;
    priceKrw: number;
    quizLevels: string[];
    quizTastes: string[];
  };
  lessons: Array<{ chapterIndex: number; hasVideo: boolean; isPreview: boolean }>;
  page: CoursePage;
  pageStatus: PageStatus;
}

/** 새 클래스가 처음 갖는 이름(POST /api/admin/courses). 기본값 그대로면 알린다. */
export const DEFAULT_COURSE_TITLE = '제목 없는 클래스';

/**
 * 공개 전 확인 목록. **막지 않는다** — 판단은 운영자 몫이고, 무엇이 빠졌는지와 어디서
 * 고치는지만 보여 준다. 예전에는 CourseEditor 안에 인라인으로 있었다.
 */
export function courseBlockers({ course, lessons, page, pageStatus }: BlockerInput): Blocker[] {
  const out: Blocker[] = [];
  const push = (message: string, menu: EditorMenu) => out.push({ message, menu });

  if (!course.titleKo.trim() || course.titleKo === DEFAULT_COURSE_TITLE) {
    push('클래스 명칭이 아직 기본값입니다.', 'info');
  }
  if (!course.thumbnailUrl) push('커버 이미지가 없습니다.', 'info');
  if (course.quizLevels.length + course.quizTastes.length === 0) {
    push('추천 진단 대상을 고르지 않아 진단 결과에 거의 나오지 않습니다.', 'info');
  }
  if (course.priceKrw <= 0) push('판매가가 0원입니다.', 'price');

  const inbox = lessons.filter((l) => l.chapterIndex === 0).length;
  const missingVideo = lessons.filter((l) => !l.hasVideo).length;
  if (lessons.length === 0) push('차시가 하나도 없습니다.', 'curriculum');
  if (inbox > 0) push(`보관함에 배치되지 않은 영상이 ${inbox}개 있습니다.`, 'curriculum');
  if (missingVideo > 0) push(`영상이 없는 차시가 ${missingVideo}개 있습니다.`, 'curriculum');
  // 미리보기가 없으면 상세 화면에서 "무료 미리보기" 안내가 통째로 사라진다 — 구매 전에
  // 확인할 방법이 없는 클래스가 된다(배치를 저장하면 첫 차시가 자동으로 지정된다).
  if (lessons.length > 0 && !lessons.some((l) => l.isPreview)) {
    push('미리보기로 공개된 차시가 없습니다.', 'curriculum');
  }

  // 공개 화면과 같은 판정(로케일을 고른 뒤의 내용)으로 본다 — 한국어가 비어도 영어 내용이 있으면
  // 영어 화면에는 나온다. 어느 화면에도 안 나오는지, 일부 언어에서만 빠지는지를 구분해 알린다.
  const shown = new Map(
    routing.locales.map((l) => [l, new Set(toSectionViews(page, l).map((v) => v.type))]),
  );
  for (const s of page.sections) {
    if (s.hidden) continue;
    const missing = routing.locales.filter((l) => !shown.get(l)?.has(s.type));
    if (missing.length === 0) continue;
    const label = SECTION_LABELS[s.type];
    if (missing.length === routing.locales.length) {
      push(`‘${label}’ 섹션이 비어 있어 공개 화면에 나오지 않습니다.`, 'page');
    } else {
      const names = missing.map((l) => LOCALE_LABEL[l] ?? l).join('·');
      push(`‘${label}’ 섹션에 ${names} 내용이 없어 ${names} 화면에는 나오지 않습니다.`, 'page');
    }
  }
  if (pageStatus === 'none') {
    push('상세페이지를 아직 게시하지 않았습니다. 공개 화면에는 기본 소개만 보입니다.', 'page');
  }

  return out;
}
