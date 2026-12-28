import type { CoursePage } from '@/lib/course-page/schema';
import type { SectionView } from '@/lib/course-page/view';

export interface ClassItem {
  id: string;
  title: string;
  instructor: string;
  description: string;
  price: number;
  originalPrice: number;
  rating: number;
  reviewCount: number;
  thumbnail: string;
  category: string;
  level: '초급' | '중급' | '상급';
  duration: string;
  studentsCount: number;
  tags: string[];
  /** 추천 진단 대상. 캐시된 옛 값에는 없을 수 있다. */
  quizLevels?: string[];
  quizTastes?: string[];
}

export interface CurriculumLesson {
  id: string;
  title: string;
  duration: string;
  order: number;
  isFree: boolean;
  videoUrl: string;
}

export interface CurriculumChapter {
  id: string;
  title: string;
  order: number;
  lessons: CurriculumLesson[];
}

export interface Review {
  id: string;
  classId: string;
  userName: string;
  rating: number;
  date: string;
  content: string;
  avatar: string;
}

/** 상세 화면 커리큘럼 차시 — 서버(DB)에서 파생, 잠긴 차시 포함. */
export interface DetailLesson {
  id: string;
  title: string;
  /** mm:ss 표기(재생시간 미상이면 '--:--'). */
  duration: string;
  /** DB is_preview — 비구매자 무료 미리보기 허용 여부. */
  isPreview: boolean;
  /** Mux 영상 준비 여부. */
  hasVideo: boolean;
}

export interface DetailChapter {
  id: string;
  title: string;
  lessons: DetailLesson[];
}

/** 상세 화면 후기 항목 — reviews + profiles 조인 결과. */
export interface ReviewItem {
  id: string;
  userName: string;
  avatar: string;
  rating: number;
  /** YYYY.MM.DD 표기. */
  date: string;
  content: string;
}

/** 상세 페이지 서버 로드 결과(클래스 메타 + 커리큘럼 + 후기). */
export interface CourseDetail {
  course: ClassItem;
  /** courses.id(uuid) — ClassItem.id는 라우팅 키인 slug라 후기 API에는 쓸 수 없다. */
  courseId: string;
  chapters: DetailChapter[];
  reviews: ReviewItem[];
  /**
   * 강사가 구성한 상세페이지 섹션(게시본을 현재 로케일로 매핑, 숨김·빈 섹션 제외).
   * 게시한 적이 없으면 null — 화면은 대표 요약 + 커리큘럼으로 폴백한다.
   */
  pageSections: SectionView[] | null;
  /** 활성 수강권 보유 여부 — 후기 작성 폼 노출 조건(DC-60). */
  canReview: boolean;
  /** 이미 작성한 본인 후기(클래스당 1건). 없으면 null. */
  myReview: MyReview | null;
}

/** 로그인 사용자가 이 클래스에 남긴 후기. */
export interface MyReview {
  id: string;
  rating: number;
  content: string;
}

/** 운영자 대시보드 KPI(실집계). 전환율 카드는 방문자 추적 데이터 부재로 제외(DC-50). */
export interface AdminKpi {
  /** 당월/누적 유효 매출(paid 주문 합, KRW). */
  salesTotal: number;
  /** 누적 active 수강권 수. */
  studentsTotal: number;
  /** 전체 active 수강권 평균 진도율(%). */
  completionRate: number;
}

/** 운영자 클래스 관리 테이블 행(admin_course_stats 파생). */
export interface AdminClassRow {
  /** courses.id(UUID) — 실 CRUD 대상. */
  id: string;
  title: string;
  instructor: string;
  /** courses.created_at(ISO). */
  createdAt: string;
  price: number;
  listPrice: number;
  status: 'draft' | 'published';
  salesCount: number;
  revenue: number;
  activeEnrollments: number;
  /** 평균 진도율(%). */
  completionRate: number;
}

/** 운영자 주문·환불 목록 행. */
export interface AdminOrderRow {
  id: string;
  /** 구매자 표기(이메일 또는 이름). */
  buyer: string;
  /** 클래스명(로케일 반영). */
  courseTitle: string;
  amount: number;
  status: 'pending' | 'paid' | 'failed' | 'canceled' | 'refunded';
  /** 결제 완료 시각(ISO, 없으면 생성 시각). */
  paidAt: string | null;
  /** 환불(취소) 시각(ISO). */
  canceledAt: string | null;
}

/** DC-97 · 1:1 비공개 문의(DB-T-11). 작성자 화면·운영자 큐가 같은 형태를 쓴다. */
export interface InquiryRow {
  id: string;
  category: string;
  subject: string;
  body: string;
  status: 'open' | 'answered' | 'closed';
  answerBody: string | null;
  answeredAt: string | null;
  createdAt: string;
  /** 운영자 화면에서만 채워진다(작성자 표기). 작성자 본인 화면에서는 null. */
  authorLabel: string | null;
}

export interface AdminDashboard {
  kpi: AdminKpi;
  classes: AdminClassRow[];
  orders: AdminOrderRow[];
  /** 운영자 문의 큐(미답변 우선). */
  inquiries: InquiryRow[];
  categories: AdminCategory[];
}

/** 운영자 대시보드의 강좌 카테고리 행. */
export interface AdminCategory {
  id: string;
  nameKo: string;
  nameEn: string;
  /** 이 카테고리를 쓰는 클래스 수(초안 포함). */
  courseCount: number;
}

/** 운영자 화면의 자료 행(Storage 경로는 노출하지 않음). */
export interface AdminMaterial {
  id: string;
  title: string;
  sizeBytes: number | null;
}

/** 운영자 차시 편집용 행(lessons 원본, i18n 텍스트는 ko/en 분리 노출). */
export interface AdminLesson {
  id: string;
  titleKo: string;
  titleEn: string;
  chapterIndex: number;
  chapterTitleKo: string;
  chapterTitleEn: string;
  orderIndex: number;
  durationSec: number | null;
  isPreview: boolean;
  /** Mux 영상 준비 여부(재생 ID는 노출하지 않음). */
  hasVideo: boolean;
  /**
   * 아직 인코딩 중인 Mux Direct Upload ID. 편집기가 재진입 시 이 값으로 폴링을 이어간다
   * (완료·실패 시 서버가 null로 지운다). 업로드 ID는 재생 권한과 무관하다.
   */
  pendingUploadId: string | null;
  /** Mux 인코딩 실패 사유(DC-111). 영상이 정상 연결되면 지워진다. */
  muxError: string | null;
  /** 차시에 등록된 레시피 자료(DC-58). */
  materials: AdminMaterial[];
}

/** 편집기의 클래스 정보 폼 값(i18n 텍스트는 ko/en 분리 노출). */
export interface AdminCourseInfo {
  id: string;
  titleKo: string;
  titleEn: string;
  descriptionKo: string;
  descriptionEn: string;
  category: string;
  level: string;
  quizLevels: string[];
  quizTastes: string[];
  priceKrw: number;
  listPriceKrw: number | null;
  thumbnailUrl: string;
  status: 'draft' | 'published';
}

/** 편집기의 상세페이지 상태(초안 + 게시 시각). */
export interface AdminCoursePage {
  /** 편집 대상. 초안이 없으면 공개본, 그것도 없으면 기본 템플릿. */
  draft: CoursePage;
  /** 초안 저장 시각(없으면 아직 저장한 초안이 없다). */
  draftUpdatedAt: string | null;
  /** 초안을 마지막으로 쓴 편집 세션(탭). 브라우저 백업 복구 판정에 쓴다. */
  draftSession: string | null;
  /**
   * 초안 행은 있는데 형식이 깨져 공개본·템플릿으로 대신 열었다. 화면 내용이 서버 초안과
   * 다르므로 저장된 것으로 보면 안 된다(그대로 게시하면 깨진 행을 검증하다 422가 난다).
   */
  draftInvalid: boolean;
  /** 마지막 게시 시각(없으면 한 번도 게시하지 않았다). */
  publishedAt: string | null;
}

/** 클래스 통합 편집기 서버 로드 결과(클래스 정보 + 커리큘럼 + 상세페이지). */
export interface AdminCourseEditorData {
  course: AdminCourseInfo;
  lessons: AdminLesson[];
  page: AdminCoursePage;
  /** 선택할 수 있는 카테고리(한국어 이름, 표시 순). */
  categories: string[];
}
