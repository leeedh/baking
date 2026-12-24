import 'server-only';

import { BRAND_INSTRUCTOR } from '@/lib/brand';
import { CATALOG_TAG } from '@/lib/cache-tags';
import type { CourseCategory } from '@/lib/course-categories';
import { parseCoursePage } from '@/lib/course-page/schema';
import { type SectionView, toSectionViews } from '@/lib/course-page/view';
import { pickLocale } from '@/lib/i18n-json';
import { summarizeRatingCounts } from '@/lib/review-stats';
import { selectAllPages } from '@/lib/select-all-pages';
import { createAdminClient } from '@/lib/supabase/admin';
import { createPublicClient } from '@/lib/supabase/public';
import { unwrap } from '@/lib/supabase/query';
import { createClient, getUser } from '@/lib/supabase/server';
import type { ClassItem, CourseDetail, DetailChapter, ReviewItem } from '@/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import type { Database } from '../../supabase/database.types';

/**
 * 공개 카탈로그 캐시 수명 (DC-51). 태그 무효화가 정확성을 책임지므로 이 값은
 * "무효화 훅을 빠뜨렸을 때의 최대 낡음"을 정하는 안전망이다.
 *
 * ⚠️ 아래 `unstable_cache` 블록 안에서는 `cookies()`·`getUser()`를 절대 호출하지 말 것.
 * 한 사용자의 세션 판정이 캐시에 얼어붙어 다른 사용자에게 그대로 나간다.
 * 그래서 캐시 대상 조회는 전부 쿠키 없는 `createPublicClient()`를 쓴다.
 */
const CATALOG_REVALIDATE_SEC = 3600;

// 아바타 미설정 후기용 중립 플레이스홀더(외부 요청 없이 인라인).
const DEFAULT_AVATAR =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='40' height='40' fill='%23EFE8DC'/><circle cx='20' cy='16' r='7' fill='%23B0863C'/><rect x='8' y='27' width='24' height='14' rx='7' fill='%23B0863C'/></svg>";

const CATALOG_COLUMNS =
  'id, slug, title, description, thumbnail_url, price_krw, list_price_krw, category, level, tags, rating, review_count, students_count, duration_sec, lesson_count, quiz_levels, quiz_tastes';

type CatalogRow = {
  id: string | null;
  slug: string | null;
  title: unknown;
  description: unknown;
  thumbnail_url: string | null;
  price_krw: number | null;
  list_price_krw: number | null;
  category: string | null;
  level: string | null;
  tags: string[] | null;
  rating: number | null;
  review_count: number | null;
  students_count: number | null;
  duration_sec: number | null;
  lesson_count: number | null;
  quiz_levels?: string[] | null;
  quiz_tastes?: string[] | null;
};

/** 총 재생시간·차시 수를 목록/상세 상단 표기 문자열로. */
function formatDuration(durationSec: number, lessonCount: number, locale: string): string {
  const totalMin = Math.round(durationSec / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (locale === 'en') {
    const hm = h > 0 ? `${h}h ${m}m` : `${m}m`;
    return `${lessonCount} lessons (${hm})`;
  }
  const hm = h > 0 ? `${h}시간 ${m}분` : `${m}분`;
  return `총 ${lessonCount}차시 (${hm})`;
}

/** 차시 재생시간을 mm:ss로. */
function formatClock(sec: number | null): string {
  if (!sec || sec <= 0) return '--:--';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** ISO 타임스탬프를 YYYY.MM.DD로. */
function formatReviewDate(iso: string | null): string {
  if (!iso) return '';
  return iso.slice(0, 10).replace(/-/g, '.');
}

/** course_catalog 행을 화면용 ClassItem으로 매핑(id는 라우팅 키인 slug 사용). */
function toClassItem(row: CatalogRow, locale: string): ClassItem {
  return {
    id: row.slug ?? row.id ?? '',
    title: pickLocale(row.title, locale),
    instructor: BRAND_INSTRUCTOR,
    description: pickLocale(row.description, locale),
    price: row.price_krw ?? 0,
    originalPrice: row.list_price_krw ?? row.price_krw ?? 0,
    rating: Number(row.rating ?? 0),
    reviewCount: row.review_count ?? 0,
    thumbnail: row.thumbnail_url ?? '',
    category: row.category ?? '',
    level: (row.level as ClassItem['level']) ?? '초급',
    duration: formatDuration(row.duration_sec ?? 0, row.lesson_count ?? 0, locale),
    studentsCount: row.students_count ?? 0,
    tags: row.tags ?? [],
    quizLevels: row.quiz_levels ?? [],
    quizTastes: row.quiz_tastes ?? [],
  };
}

/**
 * 카탈로그 목록 — published 클래스만 노출하는 course_catalog 뷰를 세션 없는 anon 클라이언트로
 * 조회한다. 뷰가 WHERE status='published'로 한정하므로 초안은 노출되지 않는다.
 *
 * 세션 무관 공개 데이터라 Data Cache에 얹는다(DC-51) — 운영자가 게시·가격을 바꾸면
 * 쓰기 라우트의 `revalidateTag(CATALOG_TAG)`가 즉시 무효화하므로 낡은 가격은 나가지 않는다.
 */
export const getCatalog = unstable_cache(
  async (locale: string): Promise<ClassItem[]> => {
    const supabase = createPublicClient();
    const data = unwrap(
      await supabase.from('course_catalog').select(CATALOG_COLUMNS).order('created_at', {
        ascending: true,
      }),
      '클래스 카탈로그',
    );
    return ((data ?? []) as CatalogRow[]).map((row) => toClassItem(row, locale));
  },
  ['catalog-list-v2'],
  { tags: [CATALOG_TAG], revalidate: CATALOG_REVALIDATE_SEC },
);

/** 카테고리 목록(표시 순). 값은 `courses.category`와 같은 한국어 이름이다. */
export const getCategories = unstable_cache(
  async (locale: string): Promise<CourseCategory[]> => {
    const supabase = createPublicClient();
    const data = unwrap(
      await supabase
        .from('course_categories')
        .select('name_ko, name_en')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      '카테고리',
    );
    return (data ?? []).map((c) => ({
      value: c.name_ko,
      label: (locale === 'en' && c.name_en) || c.name_ko,
    }));
  },
  ['course-categories'],
  { tags: [CATALOG_TAG], revalidate: CATALOG_REVALIDATE_SEC },
);

/**
 * 판매 코스 단건 요약 — slug로 course_catalog를 조회해 화면용 ClassItem과 DB UUID를 함께 반환.
 * 미게시·부재면 null → 호출부에서 notFound()로 처리한다. **폴백 금지**: 예전 목업 스토어가
 * 없는 slug를 첫 번째 클래스로 대체하는 바람에 결제 화면이 다른 클래스를 표시했다.
 */
export const getCourseSummary = unstable_cache(
  async (slug: string, locale: string): Promise<{ course: ClassItem; courseId: string } | null> => {
    const supabase = createPublicClient();
    const row = unwrap(
      await supabase.from('course_catalog').select(CATALOG_COLUMNS).eq('slug', slug).maybeSingle(),
      '클래스 상세',
    );
    if (!row) return null;

    const courseId = (row as CatalogRow).id;
    if (!courseId) return null;
    return { course: toClassItem(row as CatalogRow, locale), courseId };
  },
  ['course-summary'],
  { tags: [CATALOG_TAG], revalidate: CATALOG_REVALIDATE_SEC },
);

/** 보관함 카드용 — 카탈로그 메타에 완료 차시 기준 진도율을 얹은 형태. */
export interface EnrolledCourse extends ClassItem {
  /** 완료 차시 / 전체 차시 (0~100). */
  progressPercent: number;
}

type LessonCourseRel = { course_id: string };

/**
 * 현재 사용자의 활성 수강권 코스를 카탈로그 실데이터로 반환한다(내 클래스 보관함).
 * 목업 카탈로그를 필터링하던 예전 방식은 운영 콘솔로 만든 신규 클래스를 영영 누락시켰다.
 */
export async function getEnrolledCourses(locale: string): Promise<EnrolledCourse[]> {
  const supabase = await createClient();
  const user = await getUser();
  if (!user) return [];

  // RLS(enrollments): 본인 행만 조회된다.
  const enrollments = unwrap(
    await supabase
      .from('enrollments')
      .select('course_id')
      .eq('user_id', user.id)
      .eq('status', 'active'),
    '수강권',
  );
  const courseIds = (enrollments ?? []).map((e) => e.course_id).filter((id): id is string => !!id);
  if (courseIds.length === 0) return [];

  const [rowsRes, completedRes] = await Promise.all([
    supabase
      .from('course_catalog')
      .select(CATALOG_COLUMNS)
      .in('id', courseIds)
      .order('created_at', { ascending: true }),
    supabase
      .from('progress')
      .select('lessons!inner(course_id)')
      .eq('user_id', user.id)
      .eq('completed', true)
      // 수강 중인 코스로 범위를 좁힌다 — 예전엔 전량을 받아 대부분 버렸다(코드리뷰 L-3).
      .in('lessons.course_id', courseIds),
  ]);

  // 조회 실패를 '데이터 없음'으로 삼키지 않는다(코드리뷰 X-2) — 이 함수의 마지막 미적용 지점이었다.
  const rows = unwrap(rowsRes, '내 클래스');
  const completedRows = unwrap(completedRes, '완료 진도');

  const completedByCourse = new Map<string, number>();
  for (const p of completedRows ?? []) {
    const rel = (p as { lessons: LessonCourseRel | LessonCourseRel[] | null }).lessons;
    const courseId = Array.isArray(rel) ? rel[0]?.course_id : rel?.course_id;
    if (!courseId) continue;
    completedByCourse.set(courseId, (completedByCourse.get(courseId) ?? 0) + 1);
  }

  return ((rows ?? []) as CatalogRow[]).map((row) => {
    const total = row.lesson_count ?? 0;
    const done = completedByCourse.get(row.id ?? '') ?? 0;
    return {
      ...toClassItem(row, locale),
      progressPercent: total > 0 ? Math.min(Math.round((done / total) * 100), 100) : 0,
    };
  });
}

/** lessons 행을 챕터별 DetailChapter로 그룹핑(민감한 mux_playback_id는 hasVideo로만 노출). */
type DetailLessonRow = {
  id: string;
  title: unknown;
  chapter_index: number;
  chapter_title: unknown;
  order_index: number;
  duration_sec: number | null;
  is_preview: boolean;
  mux_playback_id: string | null;
};

function buildDetailChapters(lessons: DetailLessonRow[], locale: string): DetailChapter[] {
  const byChapter = new Map<number, DetailChapter>();
  for (const l of lessons) {
    let chapter = byChapter.get(l.chapter_index);
    if (!chapter) {
      chapter = {
        id: `ch-${l.chapter_index}`,
        title: pickLocale(l.chapter_title, locale),
        lessons: [],
      };
      byChapter.set(l.chapter_index, chapter);
    }
    chapter.lessons.push({
      id: l.id,
      title: pickLocale(l.title, locale),
      duration: formatClock(l.duration_sec),
      isPreview: l.is_preview,
      hasVideo: !!l.mux_playback_id,
    });
  }
  return [...byChapter.entries()].sort((a, b) => a[0] - b[0]).map(([, ch]) => ch);
}

/**
 * 상세 페이지 데이터 — course_catalog 단건 + 커리큘럼(잠긴 차시 포함) + 후기 + 세션 판정.
 * 존재하지 않거나 미게시(뷰에서 제외)면 null → 호출부에서 notFound() 처리.
 *
 * 커리큘럼은 잠긴 차시까지 노출해야 하므로 service_role(admin)로 RLS를 우회해 전부 읽되,
 * mux_playback_id는 반환하지 않고 hasVideo로만 노출한다(실제 재생 권한은 재생 토큰 API가
 * has_course_access + RLS 이중 방어로 계속 검증). 후기는 공개 RLS(anon)로 조회.
 *
 * DC-51로 공개 부분(getPublicCourseDetail)과 세션 부분(canReview·myReview)을 갈랐다.
 * 페이지는 계속 동적 렌더지만 DB 왕복은 공개 부분만큼 사라진다.
 */
type PublicCourseDetail = Pick<CourseDetail, 'course' | 'courseId' | 'chapters' | 'reviews'>;

/**
 * 상세 페이지의 **세션 무관** 부분 — 코스 요약 + 커리큘럼 + 후기. Data Cache 대상(DC-51).
 *
 * ⚠️ 캐시에 넣는 것은 반드시 `buildDetailChapters` 매핑을 **거친 뒤**의 DetailChapter[]다.
 * lessons 원시 행에는 `mux_playback_id`가 들어 있어, 그대로 캐시하면 재생 ID가 디스크
 * 캐시에 남는다. 매핑 후에는 hasVideo 불리언만 남는다.
 *
 * 상단 getCourseSummary와 쿼리가 겹치지만 일부러 인라인했다 — `unstable_cache` 중첩은
 * 보장되지 않는다.
 */
/** 상세의 후기 조회 열 — 공개 상세와 작성본 미리보기가 같은 모양을 쓴다. */
const REVIEW_COLUMNS = 'id, rating, content, created_at, profiles(display_name, avatar_url)';
/** 무한 증가 방지용 상한 — UI 페이지네이션이 아니라 응답 크기 백스톱이다(코드리뷰 M-13). */
const REVIEW_LIMIT = 50;

function toReviewItems(rows: unknown): ReviewItem[] {
  return (
    (rows ?? []) as Array<{
      id: string;
      rating: number;
      content: string | null;
      created_at: string | null;
      profiles: { display_name: string | null; avatar_url: string | null } | null;
    }>
  ).map((r) => ({
    id: r.id,
    userName: r.profiles?.display_name ?? '수강생',
    avatar: r.profiles?.avatar_url ?? DEFAULT_AVATAR,
    rating: r.rating,
    date: formatReviewDate(r.created_at),
    content: r.content ?? '',
  }));
}

/**
 * 상세 화면의 차시 목록 — 공개 상세와 운영자 미리보기가 **같은 함수**로 읽는다. 행 상한
 * (PostgREST max_rows)에서 잘리지 않게 끝까지 나눠 읽고(차시 수·총 길이를 이 목록으로 센다),
 * 쪽이 갈려도 순서가 흔들리지 않게 order_index 다음 id로 정렬한다. 둘이 다르게 읽으면
 * 미리보기에서 확인한 마지막 차시가 공개 화면에서 빠질 수 있다.
 */
function selectCourseLessons(client: SupabaseClient<Database>, courseId: string) {
  return selectAllPages((from, to) =>
    client
      .from('lessons')
      .select(
        'id, title, chapter_index, chapter_title, order_index, duration_sec, is_preview, mux_playback_id',
        // 전체 수로 마지막 쪽을 알아본다 — 빈 쪽 확인용 두 번째 왕복을 없앤다.
        { count: 'exact' },
      )
      .eq('course_id', courseId)
      .order('order_index', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
}

const getPublicCourseDetail = unstable_cache(
  async (slug: string, locale: string): Promise<PublicCourseDetail | null> => {
    const supabase = createPublicClient();

    const row = unwrap(
      await supabase.from('course_catalog').select(CATALOG_COLUMNS).eq('slug', slug).maybeSingle(),
      '클래스 상세',
    );
    if (!row) return null;
    const courseId = (row as CatalogRow).id;
    if (!courseId) return null;

    const admin = createAdminClient();
    const [lessonsRes, reviewsRes] = await Promise.all([
      selectCourseLessons(admin, courseId),
      supabase
        .from('reviews')
        .select(REVIEW_COLUMNS)
        .eq('course_id', courseId)
        .order('created_at', { ascending: false })
        // 평균 평점·후기 수는 course_catalog 뷰가 집계하므로 이 상한에 영향받지 않는다.
        .limit(REVIEW_LIMIT),
    ]);

    const chapters = buildDetailChapters(
      (unwrap(lessonsRes, '차시 목록') ?? []) as DetailLessonRow[],
      locale,
    );

    const reviews = toReviewItems(unwrap(reviewsRes, '후기'));

    return {
      course: toClassItem(row as CatalogRow, locale),
      courseId,
      chapters,
      reviews,
    };
  },
  ['course-detail-public'],
  { tags: [CATALOG_TAG], revalidate: CATALOG_REVALIDATE_SEC },
);

/**
 * 강사가 게시한 상세페이지 섹션(공개본). CATALOG_COLUMNS(목록과 공유)에 넣지 않고 상세에서만
 * 따로 읽는다 — 긴 JSON이 목록 조회까지 무겁게 만들지 않도록. anon RLS가 게시된 클래스만 연다.
 *
 * 조회 **실패는 던진다** — 던진 결과는 캐시에 저장되지 않는다. 실패를 null로 돌려주면 "게시본
 * 없음"이 캐시에 얼어 DB가 복구돼도 새 쓰기가 없는 한 최대 CATALOG_REVALIDATE_SEC 동안 폴백만
 * 나간다. 행이 없거나 형식이 어긋난 것은 정상 결과(null)라 캐시해도 된다. 매핑한 결과만 넣는다.
 */
const getPublicPageSections = unstable_cache(
  async (courseId: string, locale: string): Promise<SectionView[] | null> => {
    const supabase = createPublicClient();
    const row = unwrap(
      await supabase.from('courses').select('page_sections').eq('id', courseId).maybeSingle(),
      '상세페이지 섹션',
    );
    const page = parseCoursePage(row?.page_sections);
    return page ? toSectionViews(page, locale) : null;
  },
  ['course-page-public'],
  { tags: [CATALOG_TAG], revalidate: CATALOG_REVALIDATE_SEC },
);

export async function getCourseDetail(slug: string, locale: string): Promise<CourseDetail | null> {
  const basePart = await getPublicCourseDetail(slug, locale);
  if (!basePart) return null;
  const { courseId } = basePart;

  // 상세페이지는 부가 콘텐츠다 — 읽기에 실패해도 화면 전체를 깨뜨리지 않고 폴백(대표 요약 +
  // 커리큘럼)으로 내려간다. 이 폴백은 **캐시 밖**에서 고르므로 DB가 복구되면 다음 요청부터
  // 게시본이 나간다(마이그레이션 적용 전에도 상세 화면이 열린다).
  const pageSections = await getPublicPageSections(courseId, locale).catch((err: unknown) => {
    console.error('[catalog] 상세페이지 섹션 조회 실패', err instanceof Error ? err.message : err);
    return null;
  });
  const publicPart = { ...basePart, pageSections };

  // 여기부터는 요청마다 실제 세션으로 판정한다 — 캐시에 섞이면 다른 사용자에게 샌다.
  const user = await getUser();
  if (!user) return { ...publicPart, canReview: false, myReview: null };

  const supabase = await createClient();
  const [accessRes, myReviewRes] = await Promise.all([
    // 후기 작성 자격 = 활성 수강권(환불 시 자동으로 false). RLS insert 정책과 동일한 판정식.
    supabase.rpc('has_course_access', { p_course_id: courseId }),
    supabase
      .from('reviews')
      .select('id, rating, content')
      .eq('course_id', courseId)
      .eq('user_id', user.id)
      .maybeSingle(),
  ]);

  const my = myReviewRes.data as { id: string; rating: number; content: string | null } | null;

  return {
    ...publicPart,
    canReview: !!accessRes.data,
    myReview: my ? { id: my.id, rating: my.rating, content: my.content ?? '' } : null,
  };
}

/**
 * 운영자 **작성본 미리보기** — 초안 상세페이지를 수강생 화면과 같은 모양으로 만든다.
 *
 * 운영자 본인 세션(쿠키 클라이언트)으로 읽는다 — 미게시 클래스·차시·초안은 관리자 RLS
 * 정책만 허용하므로, 화면의 role 가드와 조회 시점의 RLS가 이중으로 막는다. 캐시하지 않는다 — 초안은 운영자 한 사람의 작업물이고,
 * 저장할 때마다 달라진다. course_catalog 뷰는 게시된 클래스만 담아서 courses를 직접 읽는다.
 * 평점·후기 수·수강생 수는 공개 화면과 같은 기준(course_catalog 뷰의 정의)으로 직접 센다 —
 * 뷰는 게시된 클래스만 담아서, 공개했다가 초안으로 내린 클래스(후기·수강권이 남아 있다)를
 * 뷰로 읽으면 실제 후기를 보여 주면서 평점·수강생은 0으로 그린다. 후기는 같은 목록을 싣는다.
 */
export async function getCoursePreview(
  courseId: string,
  locale: string,
): Promise<
  (Omit<CourseDetail, 'canReview' | 'myReview'> & { draftUpdatedAt: string | null }) | null
> {
  // 운영자 **본인 세션**으로 읽는다 — 화면의 role 확인 뒤 권한이 회수돼도 조회 시점의 RLS
  // (관리자 정책)가 다시 막는다. service_role로 읽으면 앞선 확인이 유일한 관문이 된다.
  const admin = await createClient();
  const [courseRes, lessonsRes, draftRes, ratingsRes, studentsRes, reviewsRes] = await Promise.all([
    admin
      .from('courses')
      .select(
        'id, slug, title, description, thumbnail_url, price_krw, list_price_krw, category, level, tags, page_sections',
      )
      .eq('id', courseId)
      .maybeSingle(),
    // 공개 상세와 같은 조회 — 미리보기에서 확인한 커리큘럼이 학생에게 그대로 보여야 한다.
    selectCourseLessons(admin, courseId),
    admin
      .from('course_page_drafts')
      .select('sections, updated_at')
      .eq('course_id', courseId)
      .maybeSingle(),
    // 별점별 건수만 DB가 센다(head) — 평점 행을 읽으면 PostgREST 행 상한에서 잘린다.
    Promise.all(
      [1, 2, 3, 4, 5].map((star) =>
        admin
          .from('reviews')
          .select('*', { count: 'exact', head: true })
          .eq('course_id', courseId)
          .eq('rating', star),
      ),
    ),
    // 관리자 RLS(enrollments_select_own의 is_admin)로 전체 수강권이 보인다.
    admin
      .from('enrollments')
      .select('*', { count: 'exact', head: true })
      .eq('course_id', courseId)
      .eq('status', 'active'),
    admin
      .from('reviews')
      .select(REVIEW_COLUMNS)
      .eq('course_id', courseId)
      .order('created_at', { ascending: false })
      .limit(REVIEW_LIMIT),
  ]);

  // 조회 실패를 "초안 없음"·"빈 커리큘럼"으로 삼키면 운영자가 낡거나 빠진 내용을
  // 게시 직전 확인본으로 믿게 된다 — 실패는 던진다(편집기 로드와 같은 규칙).
  const course = unwrap(courseRes, '미리보기 클래스');
  if (!course) return null;
  const lessons = (unwrap(lessonsRes, '미리보기 차시') ?? []) as DetailLessonRow[];
  const draftRow = unwrap(draftRes, '미리보기 초안');
  const ratingError = ratingsRes.find((r) => r.error)?.error;
  if (ratingError) throw new Error(`미리보기 평점 조회 실패: ${ratingError.message}`);
  const ratings = summarizeRatingCounts(ratingsRes.map((r) => r.count ?? 0));
  if (studentsRes.error) throw new Error(`미리보기 수강생 조회 실패: ${studentsRes.error.message}`);
  const reviews = toReviewItems(unwrap(reviewsRes, '미리보기 후기'));

  // 초안 → 공개본 순. 둘 다 없으면 게시 전 공개 화면과 같은 폴백(null)이다.
  const page = parseCoursePage(draftRow?.sections) ?? parseCoursePage(course.page_sections);

  const row: CatalogRow = {
    ...course,
    rating: ratings.rating,
    review_count: ratings.count,
    students_count: studentsRes.count ?? 0,
    duration_sec: lessons.reduce((sum, l) => sum + (l.duration_sec ?? 0), 0),
    lesson_count: lessons.length,
  };

  return {
    course: toClassItem(row, locale),
    courseId: course.id,
    chapters: buildDetailChapters(lessons, locale),
    reviews,
    pageSections: page ? toSectionViews(page, locale) : null,
    // 미리보기가 편집기가 확인한 버전과 같은 초안인지 대조하는 데 쓴다.
    draftUpdatedAt: draftRow?.updated_at ?? null,
  };
}
