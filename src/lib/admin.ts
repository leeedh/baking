import 'server-only';

import { BRAND_INSTRUCTOR } from '@/lib/brand';
import { defaultCoursePage } from '@/lib/course-page/defaults';
import { parseCoursePage } from '@/lib/course-page/schema';
import { pickLocale } from '@/lib/i18n-json';
import { getAdminInquiries } from '@/lib/inquiries';
import { createAdminClient } from '@/lib/supabase/admin';
import { unwrap } from '@/lib/supabase/query';
import { createClient } from '@/lib/supabase/server';
import type {
  AdminCategory,
  AdminClassRow,
  AdminCourseEditorData,
  AdminDashboard,
  AdminLesson,
  AdminMaterial,
  AdminOrderRow,
} from '@/types';

const STATS_COLUMNS =
  'course_id, title, price_krw, list_price_krw, status, sales_count, gross_krw, active_enrollments, avg_completion, created_at';

type StatsRow = {
  course_id: string;
  title: unknown;
  price_krw: number | null;
  list_price_krw: number | null;
  status: string | null;
  sales_count: number | null;
  gross_krw: number | null;
  active_enrollments: number | null;
  avg_completion: number | null;
  created_at: string | null;
};

function toClassRow(row: StatsRow, locale: string): AdminClassRow {
  return {
    id: row.course_id,
    title: pickLocale(row.title, locale),
    createdAt: row.created_at ?? '',
    instructor: BRAND_INSTRUCTOR,
    price: row.price_krw ?? 0,
    listPrice: row.list_price_krw ?? row.price_krw ?? 0,
    status: row.status === 'published' ? 'published' : 'draft',
    salesCount: row.sales_count ?? 0,
    revenue: row.gross_krw ?? 0,
    activeEnrollments: row.active_enrollments ?? 0,
    // 뷰의 avg_completion은 0~1 비율 → 화면 표기용 백분율(%).
    completionRate: Math.round(Number(row.avg_completion ?? 0) * 1000) / 10,
  };
}

/**
 * 운영자 대시보드 데이터 — admin_course_stats 뷰(security_invoker=on)를 쿠키 클라이언트로
 * 조회한다. RLS상 운영자만 전체 집계를 읽는다(호출부 admin/page.tsx가 role 가드로 이중 보호).
 *
 * 전체 KPI는 클래스별 행에서 재집계한다:
 *   - salesTotal   = Σ gross_krw
 *   - studentsTotal = Σ active_enrollments
 *   - completionRate = 수강권 수 가중 평균(= active 수강권 전체의 진도율 평균과 동일)
 */
export async function getAdminDashboard(locale: string): Promise<AdminDashboard> {
  const supabase = await createClient();
  const data = unwrap(
    await supabase
      .from('admin_course_stats')
      .select(STATS_COLUMNS)
      .order('gross_krw', { ascending: false }),
    '운영 통계',
  );

  const classes = ((data ?? []) as StatsRow[]).map((row) => toClassRow(row, locale));

  const salesTotal = classes.reduce((sum, c) => sum + c.revenue, 0);
  const studentsTotal = classes.reduce((sum, c) => sum + c.activeEnrollments, 0);
  const weightedCompletion = classes.reduce(
    (sum, c) => sum + c.completionRate * c.activeEnrollments,
    0,
  );
  const completionRate =
    studentsTotal > 0 ? Math.round((weightedCompletion / studentsTotal) * 10) / 10 : 0;

  const [orders, inquiries, categories] = await Promise.all([
    getRecentOrders(locale),
    getAdminInquiries(),
    getAdminCategories(),
  ]);

  return {
    kpi: { salesTotal, studentsTotal, completionRate },
    classes,
    orders,
    inquiries,
    categories,
  };
}

/**
 * 카테고리와 사용 중인 클래스 수(초안 포함). 읽기뿐이라 **운영자 본인 세션**으로 조회한다 —
 * 호출부의 role 가드에 더해 RLS가 한 번 더 막는다.
 */
async function getAdminCategories(): Promise<AdminCategory[]> {
  const supabase = await createClient();
  const rows = await supabase
    .from('course_categories')
    .select('id, name_ko, name_en')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  // 행을 받아 세면 API 응답 상한(max_rows)에서 잘린다 — 개수만 따로 묻는다.
  return Promise.all(
    (unwrap(rows, '카테고리') ?? []).map(async (c) => {
      const used = await supabase
        .from('courses')
        .select('id', { count: 'exact', head: true })
        .eq('category', c.name_ko);
      unwrap(used, '클래스 카테고리');
      return { id: c.id, nameKo: c.name_ko, nameEn: c.name_en, courseCount: used.count ?? 0 };
    }),
  );
}

/**
 * 운영자 주문·환불 목록 — 최근 결제/환불 주문을 service_role로 조회한다(호출부가 role 가드).
 * 환불 대상을 찾기 위한 목록이라 paid/refunded/canceled만 노출한다(pending/failed 제외).
 */
export async function getRecentOrders(locale: string, limit = 50): Promise<AdminOrderRow[]> {
  const admin = createAdminClient();
  const ordersResult = await admin
    .from('orders')
    .select(
      'id, user_id, amount_krw, status, paid_at, canceled_at, created_at, profiles(display_name), courses(title)',
    )
    .in('status', ['paid', 'refunded', 'canceled'])
    .order('created_at', { ascending: false })
    .limit(limit);

  return ((unwrap(ordersResult, '주문 목록') ?? []) as unknown as OrderJoinRow[]).map((row) => ({
    id: row.id,
    // profiles에 이메일이 없어(auth.users 소재) display_name 우선, 없으면 user_id 앞자리로 식별.
    buyer: row.profiles?.display_name ?? `${row.user_id.slice(0, 8)}…`,
    courseTitle: pickLocale(row.courses?.title, locale),
    amount: row.amount_krw ?? 0,
    status: (row.status ?? 'paid') as AdminOrderRow['status'],
    paidAt: row.paid_at ?? row.created_at ?? null,
    canceledAt: row.canceled_at ?? null,
  }));
}

type OrderJoinRow = {
  id: string;
  user_id: string;
  amount_krw: number | null;
  status: string | null;
  paid_at: string | null;
  canceled_at: string | null;
  created_at: string | null;
  profiles: { display_name: string | null } | null;
  courses: { title: unknown } | null;
};

/** jsonb {ko,en}에서 특정 로케일 문자열만 안전 추출(빈 값 폴백). */
function pickRaw(value: unknown, key: 'ko' | 'en'): string {
  if (value && typeof value === 'object' && key in (value as Record<string, unknown>)) {
    const v = (value as Record<string, unknown>)[key];
    return typeof v === 'string' ? v : '';
  }
  return '';
}

/**
 * 클래스 통합 편집기 데이터 — 클래스 정보 + lessons 전체를 순서대로. service_role로 조회하되
 * 호출부(admin 페이지)가 role 가드로 보호한다. mux_playback_id는 hasVideo로만 노출.
 */
export async function getCourseEditor(courseId: string): Promise<AdminCourseEditorData | null> {
  const admin = createAdminClient();

  const course = unwrap(
    await admin
      .from('courses')
      .select(
        'id, title, description, category, level, quiz_levels, quiz_tastes, price_krw, list_price_krw, thumbnail_url, status',
      )
      .eq('id', courseId)
      .maybeSingle(),
    '클래스',
  );
  if (!course) return null;

  const [{ data }, { data: materialRows }, pageRows, categories] = await Promise.all([
    admin
      .from('lessons')
      .select(
        'id, title, chapter_index, chapter_title, order_index, duration_sec, is_preview, mux_playback_id, mux_upload_id, mux_error',
      )
      .eq('course_id', courseId)
      .order('order_index', { ascending: true }),
    admin
      .from('materials')
      .select('id, lesson_id, title, size_bytes, lessons!inner(course_id)')
      .eq('lessons.course_id', courseId)
      .order('created_at', { ascending: true }),
    getCoursePageRows(courseId),
    getAdminCategories(),
  ]);

  // 자료를 차시별로 묶는다(운영자 화면은 ko 표기 기준).
  const materialsByLesson: Record<string, AdminMaterial[]> = {};
  for (const m of (materialRows ?? []) as unknown as Array<{
    id: string;
    lesson_id: string;
    title: unknown;
    size_bytes: number | null;
  }>) {
    const list = materialsByLesson[m.lesson_id] ?? [];
    list.push({ id: m.id, title: pickLocale(m.title, 'ko'), sizeBytes: m.size_bytes });
    materialsByLesson[m.lesson_id] = list;
  }

  const lessons: AdminLesson[] = (data ?? []).map((l) => ({
    id: l.id,
    titleKo: pickRaw(l.title, 'ko'),
    titleEn: pickRaw(l.title, 'en'),
    chapterIndex: l.chapter_index,
    chapterTitleKo: pickRaw(l.chapter_title, 'ko'),
    chapterTitleEn: pickRaw(l.chapter_title, 'en'),
    orderIndex: l.order_index,
    durationSec: l.duration_sec,
    isPreview: l.is_preview,
    hasVideo: !!l.mux_playback_id,
    // 완료·실패 시 status 라우트가 null로 지우므로, 남아 있으면 곧 진행 중이라는 뜻이다.
    // 재생 ID 유무로 거르면 안 된다 — 영상 "교체" 업로드는 이미 재생 ID가 있는 차시에서 시작한다.
    pendingUploadId: l.mux_upload_id,
    // DC-111 · 웹훅이 남긴 인코딩 실패 사유. 실패 시점에 운영자가 화면에 없었을 수 있어
    // 응답이 아니라 DB에서 가져온다.
    muxError: l.mux_error,
    materials: materialsByLesson[l.id] ?? [],
  }));

  return {
    course: {
      id: course.id,
      titleKo: pickRaw(course.title, 'ko'),
      titleEn: pickRaw(course.title, 'en'),
      descriptionKo: pickRaw(course.description, 'ko'),
      descriptionEn: pickRaw(course.description, 'en'),
      category: course.category ?? '',
      level: course.level ?? '',
      quizLevels: course.quiz_levels,
      quizTastes: course.quiz_tastes,
      priceKrw: course.price_krw ?? 0,
      listPriceKrw: course.list_price_krw,
      thumbnailUrl: course.thumbnail_url ?? '',
      status: course.status === 'published' ? 'published' : 'draft',
    },
    lessons,
    page: pageRows,
    categories: categories.map((c) => c.nameKo),
  };
}

/**
 * 상세페이지 초안·게시 상태. 편집 대상은 초안 → 공개본 → 기본 템플릿 순으로 고른다
 *
 * 초안·공개본은 **운영자 본인 세션**으로 읽는다 — 페이지의 role 가드에 더해 `course_page_drafts`의
 * 관리자 SELECT 정책이 조회 시점에 한 번 더 막는다(가드 통과 뒤 권한이 회수된 경우).
 * service_role로 바꾸지 말 것(작성본 미리보기 `getCoursePreview`와 같은 이중 방어).
 *
 * (처음 여는 클래스는 템플릿에서 시작하고, 게시만 해 두고 초안이 없는 경우도 이어서 고친다).
 *
 * 형식이 어긋난 jsonb는 버리고 다음 후보로 넘어간다 — 편집기가 열리지 않는 것보다
 * 템플릿에서 다시 시작하는 편이 낫다. 단 **조회 실패**는 대체하지 않고 던진다.
 */
async function getCoursePageRows(courseId: string): Promise<AdminCourseEditorData['page']> {
  const session = await createClient();
  const [draftRes, publishedRes] = await Promise.all([
    session
      .from('course_page_drafts')
      .select('sections, updated_at, editor_session')
      .eq('course_id', courseId)
      .maybeSingle(),
    session
      .from('courses')
      .select('page_sections, page_published_at')
      .eq('id', courseId)
      .maybeSingle(),
  ]);

  // 조회 실패를 "초안 없음"으로 삼키면 대체 내용으로 열린 편집기의 다음 자동저장이
  // 기존 초안을 통째로 덮는다 — 실패는 던져서 편집기를 아예 열지 않는다.
  const draftRow = unwrap(draftRes, '상세페이지 초안');
  const publishedRow = unwrap(publishedRes, '상세페이지 공개본');

  const draft = parseCoursePage(draftRow?.sections);
  const published = parseCoursePage(publishedRow?.page_sections);
  return {
    draft: draft ?? published ?? defaultCoursePage(),
    // 형식이 깨진 초안이라도 행이 있으면 그 시각을 버전으로 넘긴다 — null로 넘기면 저장
    // 함수가 "초안을 못 본 탭"으로 판정해 409만 계속 낸다(덮어써서 고칠 길이 막힌다).
    draftUpdatedAt: draftRow?.updated_at ?? null,
    draftSession: draftRow?.editor_session ?? null,
    draftInvalid: draftRow != null && draft === null,
    publishedAt: publishedRow?.page_published_at ?? null,
  };
}
