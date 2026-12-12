# Atelier Crème — 남은 작업 계획 (Implementation Plan)

> **작성일**: 2026-07-08 · **개정**: 2026-12-12 (9/17 이후 진행분 반영 — DC-33·109·114·69·71·플라밍고 히어로·Hallmark 폴리시, 남은 작업 재정렬) / 2026-09-17 (Sprint 1 정리 — EPIC-E/H/J 상태 정정, 잔여를 Jira DC-113~115로 등록) / 2026-07-29 (정보구조 개편·문의사항 정본 편입 — EPIC-M/N 신설) / 2026-07-27 (EPIC-C~G·L 완료, 도서·강사 정본화 반영 / Jira DC 동기화)
> **기준 문서**: PRD v1.1(정본) · TechSpec v1.1(정본) · DBSchema v1.0(정본) · UXGuide v2.0(as-built)
> **목적**: 가이드 문서(목표 스펙)와 현재 코드(`src/`)를 비교해 **남은 구현 작업**을 정리한다.
>
> 📐 **문서 관계**: PRD·TechSpec·DBSchema는 **정본(to-be)**, UXGuide는 **현재 프로토타입의 as-built 기록**이다. 따라서 아래 갭은 **결함이 아니라 정본이 정의한 예정 작업**이다.
>
> 🗓 **진행 이력**:
> - 2026-07-08 **EPIC-A 완료** — Vite SPA → Next.js 15 App Router 이관(`feat/nextjs-migration`, 커밋 `e5f2efb`). 9개 화면 라우트화, next-intl `/[locale]` 골격, Zustand 목업 스토어, GSAP `ssr:false`+reduced-motion, pnpm+Biome 전환.
> - 2026-07-08 **EPIC-B 완료** — Supabase 스키마(10테이블·함수·트리거·뷰·RLS) 마이그레이션 작성 + `sowoo` 프로젝트(`ptwgrmdtzdphervuanxi`)에 적용·검증(커밋 `1edeeaf`). 리뷰에서 `admin_course_sales` 팬아웃 버그 발견·수정.
> - 2026-07-09 **EPIC-C 완료** — Supabase Auth 이메일 로그인/가입·세션(@supabase/ssr)·role 라우트 가드(커밋 `68a8e76`). 프로덕션 빌드 대상 브라우저 검증(관리자/학생/비로그인 시나리오). OAuth는 배선만(프로바이더 설정 대기).
> - 2026-07-10 **EPIC-D 구현** — TossPayments v2 위젯(테스트 키), 서버 주문생성/승인검증/웹훅, `validate_coupon` 서버 산출, enrollments 실연동(my-classes/detail/learn). 위젯·쿠폰 브라우저 검증 완료, 결제→수강권 e2e는 `SUPABASE_SERVICE_ROLE_KEY` 설정 대기.
> - 2026-07-21 **EPIC-C 마감** — Google OAuth 프로바이더 설정·검증 완료(커밋 `d7ce7c8`). Apple 로그인은 유료 멤버십 제약으로 스코프 제외.
> - 2026-07-24 **EPIC-E/F/G 완료** — 보안 영상(Mux 서명 재생·워터마크·진도, 커밋 `1eae935`), 운영자 콘솔 실연동(클래스·차시·업로드·KPI, `91ea246`), 학습 자료·후기(서명 URL 다운로드·후기 CRUD, `e6bea9a`). 카탈로그·상세·미리보기 실데이터도 연동(`31fc866`).
> - 2026-07-25 **EPIC-D 환불** — 운영자 환불(PG 취소·수강권 회수·접근 차단, 커밋 `0a9a9f6`). = Jira DC-34/35, 스토리 DC-15 완료.
> - 2026-07-27 **EPIC-L 착수** — 도서 외부 커머스 CTA 전환 + `books` 데이터 연동(`src/lib/books.ts`), 강사 소개 i18n화(`instructor.*` 메시지). = Jira DC-66/68 구현. DC-67은 실제 판매 URL 확보 대기(플레이스홀더 게이팅으로 CTA 비활성).
> - 2026-08-12 **EPIC-I 성능 축 완료** — 카탈로그 캐싱(DC-51). 공개 조회를 `unstable_cache`+태그 `catalog`으로 감싸고 쓰기 라우트 6곳이 `revalidateTag`로 무효화. 쿠키 없는 `lib/supabase/public.ts` 신설, 상세는 공개부/세션부 분리. 홈 575ms→40ms. 회귀 방지 게이트 `lib/cache-tags.test.ts`(무효화 누락·캐시 내 쿠키 클라이언트 사용을 소스 스캔으로 차단).
> - 2026-09-16 **Mux 웹훅(DC-111)** — 인코딩 완료를 폴링 대신 `POST /api/mux/webhook` 통보로 수신, 교체 업로드 경합 2건 처리. `/landing` 스크럽 히어로 후보 병합(`208c748`, noindex·내비 미연결).
> - 2026-09-17 **Sprint 1 정리** — Jira 미완료 대조. DC-70·33·30·21은 완료 기준 미충족으로 코멘트만 기록(상태 유지). Jira에 없던 잔여를 DC-113(접근성)·DC-114(advisor 보안 지적)·DC-115(랜딩 채택 결정)로 등록.
> - 2026-09-17 **결제 실패 안내·서버 오류 다국어화(DC-33·109)** — 사유별 안내와 `describeProblem`/`useProblemMessage`로 `detail` 직접 노출 제거(`16d971c`).
> - 2026-09-18 **DC-114 advisor 보안 정리** — RLS 헬퍼를 `private` 스키마로 이전(`public.*`는 anon 실행권 없는 INVOKER 래퍼), `course_catalog` invoker 전환(`ddb5d42`). **DC-69 Husky+lint-staged 커밋 게이트**(`a112870`).
> - 2026-09-21 **DC-71 Playwright 로그인 스모크**(`d9b158e`, 프로덕션 빌드 3101 포트 + E2E 전용 계정 멱등 생성). 모바일 스크럽 강등 수정(`67ace2e`).
> - 2026-10-01 **Motion 13 도입** — `MotionProvider`(LazyMotion strict), 모달·토스트 퇴장 애니메이션·랜딩 CTA 프레스 피드백(`9fc6f89`), 퇴장 중 포커스 버그 수정(`524a5f9`), 모바일 주소창 접힘 스크럽 덜컹임 수정(`043d000`).
> - 2026-10-21 **홈 히어로를 플라밍고 스크롤 스크럽으로 교체**(`04604d7`, `/landing2` 비교 경로 거쳐 확정). 구 `MeringueHero`는 미마운트.
> - 2026-11-17~24 **Hallmark 폴리시 + 선택적 구조 재설계**(홈·클래스·소개, `fb2784c`), 코드 리뷰 후속(금액 로케일 포맷·진행 막대·미사용 코드, `0c3bf63`), 모바일 플라밍고 잘림·문구 정렬 정리(`b11b9ff`) → main 병합 `0c531f0`.

---

## 0. 현황 요약 (Executive Summary)

| 구분 | 가이드 문서(목표) | 현재 코드(as-built) |
|------|------------------|--------------------|
| 프레임워크 | Next.js 15 App Router (SSR/RSC/ISR) | ✅ **Next.js 15 App Router** (이관 완료, `/[locale]` 라우팅) |
| 백엔드/DB | Supabase (Postgres + Auth + Storage + RLS) | 🔄 **스키마 적용됨**(EPIC-B) — 10테이블·RLS·함수·뷰 `sowoo` 프로젝트에 생성. 프런트 연동은 EPIC-C~G |
| 인증 | Supabase Auth (이메일+OAuth, role) | ✅ **Supabase Auth**(이메일+Google)·세션·role 가드. Apple 제외 |
| 결제 | TossPayments 서버검증+Webhook 멱등 | ✅ **Toss v2 위젯 + 서버 주문/승인검증/웹훅**(테스트 키). 실가맹 키 교체만 남음 |
| 영상 | Mux 서명 재생 URL + 워터마크 | ✅ **Mux 서명 재생·워터마크·웹훅**(EPIC-E). 실제 업로드→재생 사람 검증만 남음 |
| 진도/수강권 | DB `progress`/`enrollments` + RLS | ✅ **enrollments·progress 실연동**(`POST /api/progress`, 서버 clamp) |
| i18n | next-intl 라우팅 기반 | ✅ **고객 화면 문구 메시지화 완료**(EPIC-K). 강좌 DB 콘텐츠 영문화(DC-108)만 남음 |
| 화면 UI | 9개 화면 스펙(도서 F-19·강사 F-18 정본 편입) | ✅ **9개 화면 라우트화 완료**, 반응형 ✅ |

> ℹ️ **스택은 정본과 일치**: Tailwind CSS **4.x**(`@theme` 토큰)와 **GSAP + ScrollTrigger**(히어로 줌 리빌, `MeringueHero` = TS-COMP-S6)는 TechSpec §1 정본 스택 → 이관 후에도 유지(GSAP는 `ssr:false`+reduced-motion 가드 적용됨).

**결론**: 프레임워크 이관(EPIC-A)과 데이터 스키마(EPIC-B)가 완료되어 "UI 프로토타입 → 풀스택 제품" 전환의 **기반이 마련됐다**. 남은 핵심은 스키마 위에 **인증·결제·영상보안(EPIC-C/D/E)을 얹어 목업을 실데이터로 교체**하는 것이다.

---

## 1. 갭 분석 (Gap Matrix)

기능 영역별 목표 스펙 대비 현재 상태와 남은 작업.

| 영역 | 스펙 ID | 현재 | 갭(남은 작업) |
|------|---------|------|--------------|
| 다국어 i18n | PRD-F-01, TS-ADR-07 | ✅ next-intl 골격 완료(`/ko`·`/en`, ~40키 이전, Header·Hero·Catalog 적용). 나머지 화면 KO 하드코딩 | **전 문자열 메시지화(EPIC-K)**, 통화/날짜 로케일 포맷 |
| 카탈로그·상세·미리보기 | PRD-F-02 | UI 완성, 목업 데이터(Zustand). **DB 테이블 생성됨** | Supabase 데이터 연동(`course_catalog` 뷰), `is_preview` 게이팅 서버화 |
| 강사 소개 | PRD-F-18, TS-COMP-12 | UI 완성(`InstructorScreen`), KO 하드코딩 | 정적 콘텐츠 i18n화 + 정본 라우팅(`features/instructor`) |
| 도서 상품 | PRD-F-19, TS-COMP-11, DB-T-10 | UI 완성(`BooksScreen`) + 가짜 `alert()` 구매 | **외부 커머스 링크(`external_purchase_url`) 전환**, `books` 데이터 연동(자체 결제·배송 없음) |
| 쿠폰 할인 | PRD-F-04, TS-ADR-08, DB-T-09 | 클라 계산(`BAKING10` ₩15,000 정액) | `coupons` 테이블 + **서버 할인 산출·검증** |
| 통화 현지화 | PRD-NF-06, TS-ADR-05 | `₩` 단일 표기 | KRW 청구 + `≈ NT$` 참고가 병기(`<PriceTag/>`) |
| 회원 인증 | PRD-F-03 | 목업 로그인 | Supabase Auth(이메일+Google), role, 세션 |
| 결제 | PRD-F-04/04.1/04.2 | 목업 | TossPayments 결제창, 서버 검증, Webhook 멱등 |
| 수강권(영구) | PRD-F-05 | state 배열 | `enrollments` 테이블 + `grant_enrollment` 멱등 발급 |
| 보안 영상 | PRD-F-06/06.1/06.2 | 네이티브 video | Mux Player, 서명 JWT, 워터마크, 다운로드 방어 |
| 플레이어·진도 | PRD-F-07 | 로컬 카운트 | `progress` upsert(디바운스), 이어보기 위치 복원 |
| 운영자 콘텐츠 관리 | PRD-F-08 | 목업 CRUD | 실제 CRUD + Mux 업로드 + 가격/공개 설정 |
| 레시피 자료 | PRD-F-09 | 목업 토스트 | `materials` + Storage 서명 URL(수강권 게이팅) |
| 후기·평점 | PRD-F-10 | 읽기 전용 목업 | `reviews` 작성(수강자 한정) + 집계 |
| 운영 대시보드 | PRD-F-11 | 목업 KPI | `admin_course_sales` 뷰 기반 실집계 |
| 환불 | PRD-F-12 | 없음 | 주문 취소 + `enrollment.status='refunded'` 흐름 |
| 접근성 | PRD-NF-08 | 초기 수준 | WCAG AA(포커스/키보드/SR/대비/reduced-motion) |
| 성능 | PRD-NF-01/02 | 클라 렌더 | SSG/ISR, TanStack Query, DB 인덱스 |
| 관측성 | TS §6.4 | 없음 | Sentry, Supabase Logs, 분석 이벤트(M-01~05) |
| 정보구조·내비 | PRD-F-20 | ✅ 홈(게이트웨이)·`/about`·`/classes` 3면 분리, `sections/` 9개 컴포넌트, 검색 `/classes?q=` 이관, `/instructor`→`/about` 리다이렉트 | (완료 — 잔여: 분리 섹션 카피 메시지화는 EPIC-K) |
| 문의사항 | PRD-F-21 | ✅ `inquiries`·RLS(owner-or-admin)·TS-API-14/15·`/inquiries`·운영 대시보드 답변 큐 | (완료 — 잔여: 2계정 수동 e2e 확인) |

---

## 2. 남은 작업 — Epic 단위

각 Epic은 우선순위(P0=출시 필수 / P1=출시 직후 / P2=v1.1+)와 참조 ID를 포함.

### EPIC-A · 플랫폼 기반 마이그레이션 (P0) — ✅ **완료** (2026-07-08)
- ✅ Next.js 15 App Router 이관, `/[locale]` 라우팅(next-intl), 9개 화면 라우트화(`src/app/[locale]/*`).
- ✅ 전역 state → Zustand 목업 스토어(`src/lib/store.ts`), GSAP `ssr:false`+reduced-motion, pnpm+Biome.
- **재배치 결정**: `features/*` 모듈 재배치는 리프트&시프트 원칙상 **의도적 보류**(현 `components/` 평면 유지 — 백엔드 Epic 착수 시 재검토). lib 초기화(`supabase/mux/toss/sentry`)는 EPIC-A에 몰지 않고 **각 소비 Epic으로 재배치**: supabase→EPIC-B, mux→EPIC-E, toss→EPIC-D, sentry→EPIC-I(첫 소비 시점에 생성해 빈 파일 방지).
- **참조**: TS-ADR-01/07, TS §2.4, TS-COMP-10

### EPIC-B · 데이터 레이어 (P0) — ✅ **스키마 적용 완료** (2026-07-08, `sowoo`=`ptwgrmdtzdphervuanxi`)
- ✅ **10개 테이블**·enum(CHECK)·인덱스(DB-IDX-01~15) 생성 (DB-MIG-01). `coupons`(DB-T-09)·`books`(DB-T-10) 포함.
- ✅ `courses` 신규 컬럼(`list_price_krw`·`category`·`level`·`tags`·`instructor_title`), `lessons` 챕터 비정규화(`chapter_index`·`chapter_title`).
- ✅ 함수/트리거/뷰: `is_admin`·`has_course_access`·`grant_enrollment`(멱등)·`set_updated_at`·`handle_new_user`·`admin_course_sales` + 신설 **`course_catalog` 뷰**(파생지표 `rating`/`review_count`/`students_count`/`duration_sec` 집계, `security_invoker`로 published만 노출) (DB-MIG-02).
- ✅ 전체 RLS 정책(DB-MIG-03). `coupons` 서버 전용, `books`/`courses` public-read.
- ✅ 목업 `data.ts` → `supabase/seed.sql`(3개 클래스·커리큘럼·4후기·BAKING10 쿠폰·2도서 + 시드 계정 5). 로컬 마이그레이션 파일은 `supabase/migrations/`(4개)에 버전 관리, TS 타입은 `supabase/database.types.ts`.
- ✅ **하드닝(DB-MIG-04)**: `grant_enrollment`/`handle_new_user` RPC 실행권한 회수(자가발급 방지), `set_updated_at` search_path 고정, RLS `auth.uid()`→`(select …)` 최적화. **검증 완료**(원격 `sowoo`): 멱등 발급·`has_course_access`·`is_admin` 통과, `course_catalog` anon=published만(draft 미노출).
- **잔여 advisor(수용/이연)**: `course_catalog`는 의도적 SECURITY DEFINER(published 공개집계 목적, draft·PII 미노출 검증됨) → ERROR지만 수용. `is_admin`/`has_course_access` RPC 노출은 RLS 평가에 필요해 유지(WARN). Auth "leaked password protection"은 프로젝트 설정 토글 → EPIC-C에서 활성화 권장. admin `for all` 중복정책 WARN은 DBSchema 정본과 일치.
- **비고**: `books`는 `orders`/`enrollments`와 **연결하지 않는다**(내부 판매 아님). `lessons.mux_playback_id`는 NULL(EPIC-E 전까지 실영상 없음, 의도된 갭).
- **남은 것**: 프런트엔드 화면의 실제 Supabase 쿼리 연동 → EPIC-C~G에서 진행. Supabase JS 클라이언트(`src/lib/supabase/*`)는 EPIC-C 착수 시 생성.
- **참조**: DBSchema 전체, TS-ADR-02

### EPIC-C · 인증 (P0) — ✅ **완료** (2026-07-09, 커밋 `68a8e76`)
- ✅ Supabase Auth 이메일 로그인/가입(`@supabase/ssr` 쿠키 세션), `profiles` 자동 생성 트리거 연동.
- ✅ role(student/admin) 서버 라우트 가드: `/admin`(role), `/checkout`·`/my-classes`(인증), `/learn`·`/classes`는 공개(미리보기 퍼널).
- ✅ 목업 로그인 state 제거(`useAuth`로 교체), 미들웨어에 세션 갱신 합성.
- ✅ **완료** (2026-07-21): Google OAuth 프로바이더 설정·검증 완료. Apple 로그인은 Apple Developer Program 유료 멤버십($99/년) 결제가 필요해 스코프에서 제외.
- 🔲 잔여: Leaked-password 보호 토글.
- **참조**: PRD-F-03, TS-COMP-02, DB-T-01, DB-TRG-01

### EPIC-D · 결제 → 수강권 (P0) — ✅ **구현 완료** (2026-07-10, 테스트 키)
- ✅ TossPayments **v2 결제위젯**(`@tosspayments/tosspayments-sdk`, 샌드박스 키) — 결제수단·약관 위젯 렌더, `PaymentScreen` 목업 결제 대체.
- ✅ `POST /api/payments/create-order` — **금액 서버 산출**(코스 가격+쿠폰) pending 주문 생성, 중복 수강 차단.
- ✅ `POST /api/payments/confirm` — 주문 소유·금액 재검증 → Toss 승인 → `grant_enrollment` 멱등 발급(TS-API-10).
- ✅ `POST /api/payments/webhook` — 페이로드 불신뢰·Toss 재조회로 무결성 확보, 멱등, 취소→refunded 전이 기초(TS-API-11).
- ✅ **쿠폰 서버 계산(TS-ADR-08)**: `validate_coupon` RPC(SECURITY DEFINER, 열거 방지) — 표시·확정 동일 산출식. `orders.coupon_code/discount_krw` 추적 컬럼(DB-MIG-06/07).
- ✅ **통화 현지화(TS-ADR-05)**: EN 로케일에 `≈ NT$` 참고가 병기(비청구 근사).
- ✅ 수강권 실연동: `my-classes`/`classes/[id]`/`learn/[id]`가 서버에서 enrollments 조회(`src/lib/enrollments.ts`), 스토어 목업 구매상태 제거.
- 🔲 잔여: **결제→수강권 e2e 검증**(`SUPABASE_SERVICE_ROLE_KEY` 설정 대기), 실 가맹 키 교체, 웹훅 엔드포인트 등록(배포 후).
- **참조**: PRD-F-04/04.1, PRD-NF-06, TS-ADR-05/08, TS-API-10/11/20, DB-T-05/06/09

### EPIC-E · 보안 영상 재생 (P0) — ✅ **완료** (2026-07-24, 커밋 `1eae935` / Mux 웹훅 2026-09-16 DC-111 검토중)
> 아래 목록은 착수 전 설계다. 실제 구현: `POST /api/playback/token`(명칭 변경) · `components/player/SecureVideoPlayer.tsx` · `WatermarkOverlay.tsx` · `POST /api/progress` · `POST /api/mux/webhook`. 잔여: 플레이어 키보드 단축키(DC-113), 실제 업로드→재생 사람 검증(CodeReview §12 #13).
- `@mux/mux-player-react` 도입, `POST /api/video/playback-token`(수강권 확인 후 서명 JWT).
- `<WatermarkOverlay>` — 사용자 식별자 부분 마스킹(`j***@e***`) 오버레이.
- 다운로드/우클릭 방어, 비구매자 `is_preview` 차시만 재생.
- 진도 저장: `timeupdate` 디바운스(~10s) → `progress` upsert, 이어보기 위치 복원.
- 현재 `PlayerScreen`의 UI(사이드바·진도바·PDF·노트)는 유지, 영상 코어만 교체.
- **참조**: PRD-F-06/06.1/06.2/07, TS-ADR-03/04, TS-API-12, TS-COMP-S1/S2, DB-T-07

### EPIC-F · 운영자 콘솔 실동작 (P1) — ✅ **완료** (2026-07-24, 커밋 `91ea246`)
- ✅ 클래스/차시 CRUD, Mux 직접 업로드(진행률·인코딩 폴링), 가격·공개(status) 설정, 순서 변경(`reorder_lessons`).
- ✅ KPI를 신설 `admin_course_stats` 뷰로 실집계(DB-MIG-08) — 매출·수강생·완주율. 목업 KPI 제거.
- ✅ 자료 첨부는 EPIC-G에서 이어서 구현(`LessonManager`의 차시별 PDF 관리 UI).
- **참조**: PRD-F-08/F-11, TS-COMP-06/09, DB-V-01

### EPIC-G · 자료·후기 (P1) — ✅ **구현 완료** (2026-07-24)
- ✅ **Storage**: `course-materials` **비공개 버킷**(20MB·`application/pdf` 한정, DB-MIG-09). `storage.objects`에 클라이언트 정책을 두지 않아 **정책 부재 = 기본 차단**이 방어선이며, 업로드·서명 URL 발급 모두 service_role 라우트를 경유한다. `materials`에 `size_bytes`·`mime_type` 추가.
- ✅ **다운로드**: `GET /api/materials/[id]/download` — 재생 토큰 API와 동일한 이중 방어(RLS `materials_select_enrolled` → `has_course_access()` 재확인) 후 **60초 서명 URL** 발급. 영상과 달리 `is_preview` 예외 없음(자료는 수강권 전용).
- ✅ **운영자**: `POST /api/admin/materials`(multipart, PDF·20MB 검증, 메타 등록 실패 시 업로드 롤백) / `DELETE /api/admin/materials/[id]`(Storage → 메타 순 삭제). `LessonManager`에 차시별 자료 목록·추가·삭제 UI.
- ✅ **후기**: `POST/PATCH/DELETE /api/reviews` — 권한 판정을 전부 DB에 위임(anon+쿠키 클라이언트). `23505`→409(클래스당 1건), `42501`→403(비수강자). `ReviewForm`(별점+본문, 작성/수정/삭제) + `getCourseDetail`이 `canReview`/`myReview` 산출.
- ✅ **집계**: `course_catalog` 뷰가 이미 `rating`/`review_count`를 파생하므로 후기 등록 후 `router.refresh()`만으로 카탈로그·상세에 반영(추가 작업 없음).
- ✅ **플레이어**: 가짜 PDF 토스트 제거 → 현재 차시의 실제 자료 목록. 실패는 `alert()` 대신 인라인 메시지(EPIC-I 방향 정렬).
- ✅ **원격 검증**(`sowoo`): 자료 노출 = 수강자 1 / 비수강자 0 / anon 0, **수강권 `refunded` 전이 시 0**(EPIC-H 연계 확인). 후기 = 비수강자 `42501`, 중복 `23505`, 정상 등록 시 `course_catalog` 평점 4.0/1건 → 4.5/2건 갱신. 신규 advisor 없음.
- ✅ **코드리뷰 반영(2026-07-24)**:
  - 운영자 우회 — `has_course_access`가 enrollments만 보는 탓에 RLS(`is_admin` 분기)가 허용한 운영자를 앱이 되막던 문제. 다운로드 API와 `getLearnPageData` 모두 `is_admin`을 함께 확인해, 운영자가 자기가 올린 자료를 검증할 수 있다.
  - **CSRF** — 미들웨어 matcher가 `/api`를 제외하고 Route Handler엔 Next의 보호가 없다. multipart는 프리플라이트도 없어 SameSite 쿠키 한 겹에만 기대므로, `assertSameOrigin()`(`src/lib/api/origin.ts`)을 신설해 자료·후기 라우트의 상태 변경 메서드에 적용. Origin 부재는 통과(서버 간 호출), 불일치는 403.
  - PDF **매직바이트(`%PDF-`) 검증** 추가 — `file.type`·버킷 `allowed_mime_types` 모두 클라이언트가 준 값을 신뢰하기 때문.
  - 자료 삭제를 **행 → Storage 순**으로 변경(고아 파일이 남을지언정, 파일 없는 행이 남아 수강생 다운로드가 깨지는 쪽을 피한다).
  - `DELETE /api/reviews`를 본문 대신 `?courseId=` 쿼리로(일부 프록시가 DELETE 본문을 버림), 빈 후기 본문은 `''` 대신 NULL 저장, `prompt()` 제거 후 인라인 제목 입력, `formatBytes` 공용화(`src/lib/format.ts`), `ReviewForm`에 `key`로 상태 재동기화.
- **잔여**: 자료 제목 다국어 입력(현재 ko 입력값을 en에 동일 적용), 새 UI 문구의 메시지 카탈로그화 → EPIC-K에서 처리. 기존 결제·진도 라우트에도 `assertSameOrigin` 적용 검토(현재는 JSON 프리플라이트가 방어).
- **참조**: PRD-F-09/F-10, TS-API-05/13, DB-T-04/08

### EPIC-L · 도서·강사 소개 (P1) — 🔄 **구현 완료** (2026-07-27, = Jira DC-11/DC-66·68)
- ✅ **도서(PRD-F-19)**: `BooksScreen`의 가짜 `alert()` 구매(2건)·다운로드 시뮬레이션·자체결제 state 제거 → **외부 커머스 `external_purchase_url` 새 탭 이동** CTA. `books`(DB-T-10) 실데이터를 `src/lib/books.ts`(`getBooks`, `catalog.ts` 패턴)로 서버 조회(published만), 페이지는 서버 컴포넌트화. "실물 배송/PDF 교부" 문구 → 외부 커머스 안내로 교체. 자체 결제·배송 없음.
- ✅ **강사(PRD-F-18)**: `InstructorScreen`(연혁·철학·Q&A) 정적 콘텐츠를 `messages/{ko,en}.json`의 `instructor.*`로 이관(배열은 `t.raw()`), EN 번역 신규 작성. 이미 `/[locale]/instructor` 하위라 라우팅 정본 충족. `#B1863C` 오타 정리(이 파일 한정, DC-57 부분 반영).
- ✅ **DC-67 완료(2026-07-28)**: 도서를 **추천 큐레이션**(외부 쿠팡 판매)으로 확정, 실제 쿠팡 파트너스 링크 2종(머랭 쿠키·마시멜로) 반영. MCP 데이터 쓰기 차단·정적 소수 도서 특성상 `books` 테이블 대신 **앱 상수 `src/lib/books-data.ts`**로 소스(파트너스 URL 원본 보존), `getBooks()`는 상수 읽도록 개편. 큐레이션 카피·파트너스 고지 문구 추가. 3번째 링크(9071474313)는 상품명 확보 후 추가 예정.
- **참조**: PRD-F-18/F-19, TS-COMP-11/12, DB-T-10

### EPIC-H · 환불 (P1) — ✅ **완료** (2026-07-25, 커밋 `0a9a9f6`, = Jira DC-34/35)
- 구현: `POST /api/admin/orders/[id]/refund` + webhook 취소가 공유 `refundOrder`(`lib/payments/orders.ts`)로 전이. 잔여: 쿠폰 결제 후 취소 시 `redeemed_count` 원복 사람 검증(§12 #15).
- 주문 취소 → `orders.status` 전이 + `enrollments.status='refunded'`(하드삭제 X) → `has_course_access` 자동 차단.
- **참조**: PRD-F-12, DB-T-06 비고

### EPIC-I · Cross-cutting 품질 (P0~P1) — 🔄 **접근성 축 완료**(2026-08-06, = Jira DC-54·55·56·57)
- ✅ **DC-54 모달·표 접근성**: `Modal`의 keydown effect가 `onClose` 아이덴티티에 묶여 있어 부모 리렌더마다 cleanup→재실행되며 포커스를 빼앗던 **실제 버그**를 수정(폼 모달에서 한 글자마다 포커스가 첫 필드로 튀어 입력이 불가능했다). 포커스 트랩이 `display:none` 노드를 잡던 문제, `ConfirmDialog`의 description 중복 낭독도 함께 정리. 운영자 표 2개에 sr-only `<caption>`·`th scope`·키보드 스크롤 가능한 `<section tabIndex={0}>` 적용.
- ✅ **DC-55 `alert()` 제거**: `ui/Toast.tsx` 신설(오류=assertive·나머지=polite로 라이브 리전 분리, hover/focus 시 타이머 정지). 레이아웃에 마운트해 내비게이션을 넘어 살아남는다. `DashboardScreen`·`LessonManager`에 복제돼 있던 `runMutation`을 `hooks/useAdminMutation`으로 통합하고 없던 성공 채널을 추가.
- ✅ **DC-56 색 대비**: `lib/color-contrast.ts` + 테스트가 `globals.css` 토큰을 직접 파싱해 WCAG AA를 잠근다. `gold-deep`이 cream 위 3.90:1로 미달이던 것을 `#89682d`(4.70:1)로 조정하고 밝은 배경의 `text-gold` 66줄을 전환. 모션 감소에서 로딩 스피너가 얼어붙던 문제는 `data-motion-essential` 예외로 해결. **모션 감소 자체는 이전에 이미 완료**(전역 CSS + JS 가드 2곳).
- ✅ **DC-57 hover 토큰**: 재확인 결과 오타 `#B1863C`와 임의값 hex는 `src/`에서 이미 사라졌고 hover 정본은 `lib/button-classes.ts`다. UXGuide §1.2의 낡은 서술을 정정. 남은 투명도 변형 난립(`hover:bg-cream` 7종)은 시각 회귀 대비 이득이 낮아 **의도적 제외**.
- 🔲 **잔여 접근성** → **Jira DC-113**: 플레이어 키보드 단축키, 모달 배경 `inert`(레이아웃 구조 변경 필요 — `aria-modal`로 스크린리더 요구는 충족), 표 인터랙티브 정렬(`aria-sort`).
- ✅ **DC-51 카탈로그 캐싱**(2026-08-12): `getCatalog`·`getCourseSummary`·상세 공개부를 `unstable_cache`(태그 `catalog`, 1시간)로 감싸고, 카탈로그 반영 테이블(courses·lessons·reviews)에 쓰는 6개 라우트가 `revalidateTag`로 무효화한다. 캐시 대상은 쿠키를 읽지 않는 신규 `lib/supabase/public.ts`를 쓴다 — 쿠키 접근이 있으면 `unstable_cache` 안에서 쓸 수 없고 세션이 캐시에 섞인다. 상세는 공개부(코스·커리큘럼·후기)와 세션부(`canReview`·`myReview`)를 갈라 후자만 요청 시점에 조회한다. **실측: 홈 575ms→40ms, 목록 225ms→30ms, 상세 410ms→20ms.**
  - ⚠️ **TanStack Query는 의도적 제외** — 이 앱은 서버 상태를 전부 RSC로 가져오고 전역 클라이언트 스토어가 없다(TechSpec의 TanStack/Zustand는 to-be 표기이며 둘 다 미설치). 도입해도 캐싱을 맡길 소비처가 없어 ISR+태그로 대체했다.
  - ⚠️ **프리렌더는 별개 문제** — `setRequestLocale`을 레이아웃에 넣어 `/login`·`/instructor`가 처음으로 정적 생성됐지만, 홈·`/about`·`/books`는 여전히 빌드 산출물에 HTML이 없다(원인 미규명, DC-51 이전부터 그랬다). 위 수치의 출처는 정적 셸이 아니라 Data Cache다.
- **성능 잔여**: DB 인덱스/RLS 최적화, 홈·소개 페이지 프리렌더 미달 원인 규명.
- ✅ **에러(P0)**: RFC 7807 응답, Error Boundary, 결제 실패 사유별 다국어 메시지(DC-33·109, 2026-09-17).
- **보안(P0)**: ✅ Zod 입력검증·Problem Details 적용. ✅ Supabase advisor 지적(`course_catalog` SECURITY DEFINER 뷰, RPC anon 실행 권한)은 **DC-114로 정리**(2026-09-18). 🔲 Auth 설정 점검 → DC-30.
- **관측성(P1)**: Sentry, Supabase Logs, 분석 이벤트(PRD-M-01~05).
- **참조**: PRD-NF-01/02/08, TS §6

### EPIC-J · 개발 인프라 (P0 병행)
- ✅ **pnpm, Biome** 전환 완료(EPIC-A). ✅ Supabase CLI 마이그레이션 구조(`supabase/migrations/`) 도입(EPIC-B).
- ✅ **Vitest** 도입(15파일 231건, 2026-09-17). 단 DC-70 수용 기준(쿠폰·수강권 멱등·금액 조작 테스트)은 DB RPC에 묶여 미충족.
- ✅ **Husky+lint-staged**(DC-69, 2026-09-18) — 스테이징 파일에만 biome + TS 변경 시 `tsc --noEmit`.
- ✅ **Playwright 로그인 스모크**(DC-71, 2026-09-21) — 학습·결제 흐름 E2E는 미착수.
- ✅ **CI 워크플로**(2026-12-12) — `.github/workflows/ci.yml`: lint(포맷터 끔)·typecheck·test·build(자리표시 env). 첫 GitHub 실행 확인 대기.
- 🔲 남은 것: 학습·시청 E2E 확장(DC-72, §12 학습 화면 9건 자동화), Vercel 환경 분리·CI에 E2E 연결(시크릿 필요).
- **참조**: TS §1.4, §7

### EPIC-K · i18n 완성 (P1) — ✅ **화면 문구 완료**(2026-08-05, = Jira DC-62·63·64·65)
- ✅ **전 고객 화면 메시지화**: 상세·결제·플레이어·로그인·문의·내 클래스 + DC-96으로 분리된 `sections/*` 전부. `/en`의 `about`·`books`·`inquiries`·`login`은 **한글 0자**로 확인.
- ✅ **DC-65 로케일 포맷**: `lib/format.ts`의 `formatKrw`·`formatCount`·`formatDate`·`formatDateTime`. 예전엔 로케일 없는 `toLocaleString()`(하이드레이션 불일치 위험)과 `toLocaleDateString('ko-KR')` 하드코딩이 섞여 있었다. 대만향 `≈ NT$` 참고가도 키로 이관.
- ✅ **회귀 방지**: `src/i18n/messages.test.ts` — ko/en 키 동등성 · 미참조 네임스페이스 · en 값의 한글 잔존 · `I18N_DONE` 컴포넌트의 하드코딩 한글 스캐너. 테스트 29 → 72건.
- ✅ **고아 키 정리**: DC-96 이전 단일 랜딩용 `pillars`·`grid`·`btn` 네임스페이스(키 33개) 제거.
- ✅ **계약 값 분리**: `lib/inquiry-categories.ts`·`lib/course-categories.ts` — API/DB에 저장되는 분류 값과 화면 라벨을 분리(라우트·화면에 중복돼 있던 목록도 단일화).
- 🔲 **잔여 — 강좌 콘텐츠 영문화(Jira DC-108)**: `pickLocale()`은 정상이나 DB의 `courses.title/description/instructor_title`·`lessons.title`에 `en` 값이 없어 `/en`에서도 강좌 제목·설명이 한국어다. **코드가 아니라 데이터** 문제로 별건 진행.
- 🔲 **운영자 콘솔 제외**(의도): `DashboardScreen`·`LessonManager`는 한국어 단일 사용자 대상.
- 🔲 zh-CN 확장 구조 준비(값은 v1.1).
- **참조**: PRD-F-01, PRD-NF-06, TS-ADR-05/07. Jira **DC-10**(에픽) · DC-62·63·64·65 · **DC-108**(잔여).

### EPIC-M · 정보구조 개편(홈/소개/온라인 클래스) (P1) — ✅ 완료(2026-07-29, = Jira DC-96)
- **목표**: 단일 랜딩(`CatalogScreen.tsx`, 966줄)에 뭉친 브랜드/클래스 콘텐츠를 **홈(게이트웨이)·소개(`/about`)·온라인 클래스(`/classes`)** 3면으로 분리해 운영자가 소개와 판매를 독립 관리.
- **섹션 배분**: 홈=히어로→요약 3카드→베스트 클래스 3개→수강생 아카이브→셰프 배너→뉴스레터. 소개=브랜드 철학 전문(3 pillars)→셰프 프로필·연혁·인터뷰→도서 CTA. 온라인 클래스=추천 퀴즈→검색·카테고리 필터→전체 그리드→FAQ.
- **작업**: 라우트 신설(`/`, `/about`, `/classes`), `CatalogScreen` → `sections/` 분해, **검색 state를 `/classes?q=`로 이관**(히어로 push / 페이지 `searchParams` 수신), **`/instructor` → `/about` 리다이렉트**(`nav.instructor` 키 정리), `Header` 내비 순서 확정(소개 → 온라인 클래스 → 도서 상점 → 문의사항 → 내 클래스), `<NewsletterCTA>` 공통 추출, **prefetch 목록 갱신**(홈=`/classes`·`/about`).
- **i18n**: 분리 대상 섹션은 KO 하드코딩 다수 → **분리를 먼저**, 전면 메시지화는 EPIC-K와 연계한 별도 작업으로.
- **참조**: PRD-F-20, TS-COMP-13/14/S7, TS-ADR-01/07. Jira **DC-96**.

### EPIC-N · 문의사항(1:1 비공개) (P1) — ✅ 완료(2026-07-29, = Jira DC-97)
- **목표**: **로그인 회원 전용 1:1 비공개 문의** + 운영자 답변. 반복 문의는 **FAQ 사전 안내**로 감축.
- **DB**: `DB-MIG-10` — `inquiry_status` enum·`inquiries`(DB-T-11)·인덱스·RLS(owner-or-admin)·`set_updated_at`. (MCP `execute_sql` 쓰기 차단 유의 — `apply_migration`으로 DDL 적용 후 `generate_typescript_types` 재생성.)
- **API**: `POST /api/inquiries`(TS-API-14, 회원·`assertSameOrigin`·Zod, `user_id` 서버 주입), `PATCH /api/admin/inquiries/[id]`(TS-API-15, `requireAdmin` 답변·상태 전이). 목록·상세는 RSC RLS 조회(TS-API-07).
- **UI**: `/inquiries` = FAQ 사전 안내 블록 + 회원 문의 폼·내 문의 목록·상세(답변 표시). 운영자 콘솔에 미답변 큐·답변 UI.
- **참조**: PRD-F-21, DB-T-11, TS-API-07/14/15, TS-COMP-13. Jira **DC-97**.

---

## 3. 데이터 모델 정합성 정리 (병행 필요)

현재 `src/types.ts`·`data.ts`가 DBSchema와 구조가 다르므로 이관 시 매핑 필요.

| 현재(프로토타입) | 스펙(DB) | 조치 |
|------------------|---------|------|
| `ClassItem.instructor: string` | 단일 브랜드 상수(`courses`에 강사명 미저장, `instructor_title` jsonb만) | 강사명 문자열 → 브랜드 고정 상수 |
| `ClassItem.level 초급/중급/상급`, `category`, `tags` | `courses`에 `level`·`category`·`tags`·`instructor_title` 컬럼 **정본 추가됨** | 매핑 단순화(구조 정합) |
| `originalPrice`(취소선) | `courses.list_price_krw` **정본 추가됨** | 직결 매핑 |
| `CurriculumChapter/Lesson` 2계층 | `lessons.chapter_index`·`chapter_title` **비정규화(정본 확정)** | 별도 `chapters` 테이블 불필요(부가속성 필요 시 승격) |
| `Review.userName/avatar` | `reviews`(user_id FK) | profiles 조인으로 대체 |
| 카드/상세 `rating`·`students`·`duration` | 컬럼 아님 → **뷰/집계로 파생(정본 확정)** | `course_catalog` 뷰 또는 캐시 컬럼 |
| ~~`CLASS_MANAGEMENT_DATA` 강사 불일치~~ | 카탈로그 "민소희" 단일 | ✅ **해소 완료** — `data.ts` 강사명 전부 "민소희"로 수정됨 |

> ℹ️ 이전 갭이던 대시보드 강사명 브랜드 불일치("엘리제 뒤퐁/장-뤽 마르탱")는 `src/data.ts` 수정으로 **이미 해결**됐다. 챕터 표현·파생지표 처리도 정본에서 설계 결정이 확정되어 남은 것은 이관 시 구조 매핑뿐이다.

---

## 4. 권장 실행 순서 (PRD Phased Rollout 정렬)

| 단계 | 포함 Epic | 산출 | PRD 단계 |
|------|-----------|------|---------|
| **1. 기반** | ✅ A · ✅ B · 🔄 J | Next.js 이관 ✅ + Supabase 스키마 ✅ + (CI 등 J 잔여) | (사전) |
| **2. Alpha** | ✅ C · ✅ D · **E**(다음) + I(성능/에러/보안) | 인증 ✅·결제 ✅·보안시청(잔여) | PRD-P-01 (Week 4) |
| **3. Beta** | F, G, K, L, **M, N** | 운영콘솔·자료·후기·i18n·도서·강사 완성 + **정보구조 개편·문의사항** | PRD-P-02 (Week 8) |
| **4. GA** | H, I(접근성/관측성) 마감 | 환불·품질·모니터링, M-01 달성 | PRD-P-03 (Week 12) |
| **5. v1.1** | 중국결제/zh-CN/DRM | 확장 | PRD-P-04 |

**v1.1+ (범위 밖, 참고)**: 알리페이·위챗(PRD-F-13), zh-CN(F-14), GFW 대응(F-15), 구독·번들(F-16), 정식 DRM(F-17).

---

## 5. 선결 결정 사항 (Open Decisions)

1. ~~**아키텍처 경로**~~ → ✅ **해소**: Next.js 15 App Router 이관 완료(EPIC-A).
2. **범위/속도** — 기능 EPIC(A~N) 구현 완료, DC-33·109·114·69·71도 완료. 다음은 **운영 안전망**(DC-73 CI → DC-53 Sentry → DC-30 Auth 설정) → **결제 GA 경로**(DC-31 사람 e2e·§12 #14~16 → 실 가맹 `live_` 키·웹훅 등록) → 품질(DC-72·70·21·108·113·115).
3. **결제 계정** — ✅ 개발은 **테스트(샌드박스) 키**로 진행(실결제 없음). 실 가맹(해외카드 MID) 계약 후 `live_` 키 교체 + 웹훅 URL 등록 필요(GA 전).
4. ~~**Supabase 계정**~~ → ✅ **해소**: `sowoo` 프로젝트(`ptwgrmdtzdphervuanxi`)에 스키마 적용. **Mux 계정**은 EPIC-E 착수 전 필요(별도 미해결). 로컬 검증용 Docker는 미설치(2026-07-08 확인) — 원격 프로젝트로 대체 검증 중.
5. **도서 외부 커머스 URL** — 네이버쇼핑/쿠팡 실제 판매 링크 미확보. `books.external_purchase_url`은 현재 시드에 **플레이스홀더**로 입력됨 → 실값 확보 후 갱신 필요.
6. **관리자 계정** — 시드의 `admin@ateliercreme.com`은 로컬 검증용. 실제 운영자 이메일 확정 필요.
7. **service_role 키** — 결제 확정(주문 생성·수강권 발급)에 필요. `.env.local`의 `SUPABASE_SERVICE_ROLE_KEY`에 대시보드 키 입력 대기(입력 즉시 결제 e2e 검증 가능).

> ✅ 기존 "프로토타입 데이터 정리(브랜드 불일치)" 결정 항목은 `data.ts` 수정으로 **해소**됨.

---

## 6. 참고 — 현재 잘 갖춰진 자산 (재사용 가능)

- 9개 화면의 완성도 높은 UI·에디토리얼 디자인, 모바일 반응형(최근 수정 완료).
- `PaymentScreen`(쿠폰·약관·요약), `PlayerScreen`(사이드바·진도바·노트), `DashboardScreen`(KPI·테이블·모달), `BooksScreen`(도서 카드), `InstructorScreen`(강사 소개) 등은 **UI 골격을 그대로 두고 데이터/로직만 실연동**하면 되는 구조(도서는 구매 CTA만 외부 링크로 교체).
- 디자인 토큰(`src/app/globals.css @theme`, Tailwind 4.x), GSAP 히어로 인터랙션(`MeringueHero`, `ssr:false`).
- **next-intl 골격**(`src/i18n/*`, `messages/{ko,en}.json`) — EPIC-K에서 전 화면 메시지 확장.
- **Zustand 목업 스토어**(`src/lib/store.ts`) — 인증(EPIC-C)·구매(EPIC-D)는 실데이터로 이관 완료. 남은 것은 카탈로그(`classesList`)뿐 → EPIC-F에서 `courses` 실 테이블로 교체.
- **Supabase 스키마**(`supabase/migrations/*`, `supabase/seed.sql`) — `data.ts` 목업이 시드로 이전됨. 인증·수강권·쿠폰은 실연동 완료, 카탈로그·진도·자료·후기는 EPIC-E~G에서 연동.
- **결제 파이프라인**(`src/app/api/payments/*`, `src/lib/payments/*`) — 주문/승인/웹훅·쿠폰 서버 산출. 실 가맹 시 키 교체만.

---

*EPIC-A·B·C·D·E·F·G·L·M·N 완료. **EPIC-K(i18n) 화면 문구 완료**(2026-08-05) — 잔여는 강좌 DB 콘텐츠 영문화(Jira **DC-108**)뿐이며 코드가 아니라 데이터 작업이다.*

*(2026-12-12 갱신) 남은 작업은 아래 **§7 우선순위 계획**을 따른다.*

*(이전 권장, 9/17 이전 기준) 다음 착수 권장: EPIC-I의 접근성 축(DC-54·55·56·57)은 2026-08-06 완료, **성능 축(DC-51)은 2026-08-12 완료**. 남은 것은 **DC-53 Sentry**(외부 DSN 발급 필요 — 코드리뷰 L-2에서 넣은 `console.error`를 제대로 대체할 자리)다. 그다음은 **EPIC-J 인프라(DC-12)** — DC-69 Husky, DC-71/72 Playwright, DC-73 CI. DC-71/72는 `CodeReview §12`의 수동 검증 18건 중 학습 화면 9건을 영구 자동화하므로 레버리지가 가장 크다.*

*외부 입력 대기: EPIC-D 결제 e2e(service_role 키)·실 가맹 키(§5-3/7), EPIC-L 도서 판매 URL(§5-5), DC-95 Supabase 대시보드 설정.*

*⚠️ **사람 검증 미완 누적**: `Docs/CodeReview-2026-07.md` §12에 18건이 모여 있다(결제 3건은 Toss 본인인증 때문에 자동화 불가).*

---

## 7. 남은 작업 우선순위 계획 (2026-12-12)

정렬 기준: **출시를 막는가** · **사람/외부 입력 없이 바로 할 수 있는가**. 기능 EPIC은 모두 구현됐고, 남은 것은 운영 안전망·출시 준비·품질이다.

### 1순위 — 바로 착수 가능, 이후 작업의 토대
| # | 작업 | 이유 | 필요한 입력 | 상태 |
|---|---|---|---|---|
| 1 | CI 파이프라인(lint·typecheck·test·build) | 검증이 로컬 pre-commit뿐이라 main에 깨진 코드를 막을 장치가 없다 | 없음(Vercel 환경 분리만 대시보드) | ✅ 워크플로 추가, 첫 실행 확인 대기 |
| 2 | 랜딩 후보 라우트 정리(`/landing`·`/landing2`) | 홈이 플라밍고로 확정돼 결정만 남음 | 삭제/유지 결정 | 🔲 |
| 3 | Auth 설정 점검(유출 비밀번호 보호 등) | 토글 수준이나 보안 효과 큼 | Supabase 대시보드 | 🔲 |

### 2순위 — 출시 차단(외부 대기가 길어 일찍 시작)
| # | 작업 | 비고 |
|---|---|---|
| 4 | Sentry 도입 | 결제·재생 토큰 오류가 지금은 `console.error`뿐. DSN만 받으면 코드는 반나절 |
| 5 | 해외카드 가맹 계약 진행 | 코드가 아니라 계약 — 리드타임이 길어 6의 선행 조건. 지금 시작 |
| 6 | 결제 사람 e2e → 실 가맹 `live_` 키 교체·웹훅 등록 | Toss 본인인증으로 자동화 불가. 실결제·쿠폰 취소 원복·전액 환불 3건 |
| 7 | 사람 검증 18건(`CodeReview-2026-07.md` §12) | 6과 같은 날 묶어서 진행 |

### 3순위 — 품질 보강(출시 전 권장)
| # | 작업 | 비고 |
|---|---|---|
| 8 | 결제·수강권 불변식 테스트 보강 | DB 없이 가능한 순수 판정 로직(`lib/payments/policy.ts` 등) 쪽 커버리지 확대 |
| 9 | E2E 확장(학습·시청) | 7의 학습 화면 9건을 영구 자동화 |
| 10 | 강좌 콘텐츠 영문화 | 코드가 아니라 DB 데이터. `/en` 품질에 직결 |
| 11 | 접근성 잔여 | 플레이어 키보드 단축키, 모달 배경 `inert`, 표 `aria-sort` |

### 4순위 — 출시 후로 미뤄도 됨
홈·`/about`·`/books` 프리렌더 원인 규명 · 분석 이벤트(PRD-M-01~05) · 결제·진도 라우트에 `assertSameOrigin` 확대 · 자료 제목 다국어 입력 · 도서 3번째 쿠팡 링크·운영자 계정 확정 · v1.1(알리페이/위챗, zh-CN, 구독, DRM).

### 진행 순서
1. **이번 주**: 1(CI)·2(랜딩 정리) → 5(가맹 계약) 병행 시작
2. **그다음**: 4(Sentry) → 3(대시보드 설정)
3. **계약이 풀리는 시점**: 6·7을 하루에 묶어 진행
4. **그 사이 빈 시간**: 8~11
