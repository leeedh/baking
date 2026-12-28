---
paths:
  - "src/lib/course-page/**"
  - "src/components/admin/page-editor/**"
  - "src/components/admin/CourseEditor.tsx"
  - "src/components/course-page/**"
  - "src/app/api/admin/courses/*/page/**"
  - "src/app/**/admin/courses/*/preview/**"
  - "src/lib/catalog.ts"
  - "supabase/migrations/*course_page*"
---

# 클래스 상세페이지 섹션 (강사 직접 제작형)
상세페이지는 탭이 아니라 **롱폼 섹션**이다. 강사가 고르는 것은 섹션 순서·숨김·**배경 톤**(`light`/`white`/`dark`)·**배치(variant)**뿐이고, 서체·색·여백은 렌더러(`components/course-page/CoursePageSections.tsx`)와 `lib/course-page/tones.ts`가 정한다 — HTML·인라인 스타일을 저장하지 않는다. 스키마는 `lib/course-page/schema.ts`(섹션 종류마다 하나, `hero` 맨 위 고정, 자동 섹션 `hero`·`curriculum`은 숨김 불가, 사진은 우리 스토리지 origin의 `course-images/pages/<courseId>/` URL만 — 스키마는 `pages/`까지, 저장·게시 라우트가 `pageImagesBelongTo`로 **그 클래스 폴더**까지 검사).

**초안과 공개본이 분리돼 있다**: 초안은 `course_page_drafts`(운영자 전용, 자동저장 `PUT /api/admin/courses/[id]/page`), 공개본은 `courses.page_sections`(게시 `POST …/page/publish`만 쓴다). 초안을 별도 테이블에 둔 이유는 자동저장이 `courses`를 쓰지 않아 **캐시 무효화를 일으키지 않게** 하려는 것 — 편집기는 떠날 때(앱 내부 이동은 `beforeunload`가 안 뜬다) 남은 변경을 `keepalive` PUT으로 보내고, 초안 조회 실패는 대체 내용으로 덮지 않고 던진다(편집기 로드·작성본 미리보기 모두). 저장·게시는 DB 함수 `save_course_page_draft`·`publish_course_page`(service_role 전용, invoker)가 **버전 확인과 쓰기를 한 트랜잭션에서** 한다 — 같은 탭의 요청은 편집 세션 id + 순번(seq)으로 순서를 정하고(그래서 떠날 때의 keepalive가 진행 중인 저장을 앞질러도 안전), 다른 탭과는 `expectedUpdatedAt`(마지막으로 확인한 초안 시각)으로 겨뤄 다르면 409 `page-draft-stale`. 게시는 클래스 행을 잠가 늦은 요청이 새 게시를 되돌리지 못한다. 게시 라우트는 편집기가 보낸 버전 **문자열을 그대로** 함수에 넘겨 DB가 마이크로초까지 비교한다 — 앱 쪽 시각 비교(`status.ts`의 `toMicros`)도 `Date.parse`(밀리초)를 쓰지 말 것. 떠날 때의 keepalive는 본문 64KiB 한도가 있어, 저장 안 된 변경은 먼저 localStorage에 백업하고 다음에 열 때 **같은 초안에서 출발했을 때만** 복구한다(`lib/course-page/draft-backup.ts`). 백업은 **탭(세션)마다 다른 키**(`course-page-draft-backup:u:<operatorId>:<courseId>:<session>` — 운영자별로 나뉘고 로그아웃하면 모두 지운다)에 두고 — 한 칸을 나눠 쓰면 다른 탭의 유일한 사본을 덮는다 — 복구 후보가 여럿이면 최근 것을 올리고 나머지는 편집기에 "다른 수정본"으로 남긴다. **다른 창 저장에 밀린 사본도 자동으로 지우지 않는다**(자동 복구만 안 할 뿐 — 그 탭의 유일한 사본일 수 있다). 지우는 것은 형식이 깨졌거나 서버와 내용이 같은 백업, 그리고 운영자가 고른 버리기뿐이다. `course_page_drafts`는 운영자 세션에 **SELECT만** 열려 있다(쓰기는 버전 확인 RPC만 — 직접 UPDATE로 `updated_at`을 그대로 두고 내용만 바꾸면 버전 검사가 무력해진다). 백업에는 탭의 편집 세션 id도 남겨, 서버 초안을 마지막으로 쓴 것이 같은 탭(`editor_session`)이면 기준 시각이 달라도 선행 저장으로 보고 복구한다. 미리보기는 `?rev=`(편집기가 확인한 버전)로 묶여 지금 초안과 다르면 충돌 안내를 띄운다. 버전 문자열은 라우트에서 `DraftRevisionSchema`로 형식만 검사하고 변형 없이 DB에 넘긴다. 저장이 실패하면(응답 유실 포함) 서버 상태를 모르므로 성공 응답 전까지 "저장본과 같으니 건너뛴다"는 지름길을 쓰지 않는다(`lib/course-page/autosave-policy.ts`). **`course-images` 업로드 한도는 4MiB**(`COURSE_IMAGE_MAX_BYTES`) — 버킷은 5MiB지만 사진이 Vercel 함수(요청 본문 4.5MB 한도)를 거치므로 그보다 작게 둔다. 서버 라우트로 파일을 받는 새 업로드를 만들 때도 같은 한도를 지킬 것. 게시 라우트는 `.from('courses')` 대신 RPC로 쓰므로 `cache-tags.test`의 `CATALOG_WRITE_RPCS`가 감시 대상에 붙들어 둔다 — 카탈로그 반영 테이블을 쓰는 RPC를 새로 만들면 여기 추가할 것. 공개 섹션은 별도 캐시(`getPublicPageSections`)이고 조회 실패는 던져 캐시되지 않게 한 뒤 캐시 밖(`getCourseDetail`)에서 폴백한다. 초안 쓰기에 `revalidateTag`를 붙이지 말고, 공개본 쓰기(courses)는 `cache-tags.test.ts`가 자동 감시한다. 게시 시각에는 복사한 초안의 `updated_at`을 기록한다(`lib/course-page/status.ts`의 "게시 안 된 수정" 판정이 그 비교다). 공개본은 상세에서만 따로 읽는다 — `CATALOG_COLUMNS`(목록과 공유)에 넣지 말 것. 게시본이 없거나 형식이 어긋나면 대표 요약 + 커리큘럼으로 폴백한다.

**작성 전 예시는 편집기의 미리보기와 입력란 표시에만 있다**(`lib/course-page/sample.ts`의 `toPreviewViews`·`sampleRows`) — 저장값·게시·수강생 화면에 넣지 말 것. 입력란의 예시 행은 값이 빈 항목에 표시 문구를 `WeakMap`으로 연결한 것이라, 고친 칸만 저장된다. 배우는 기술의 추가 설명은 `desc`를 두고 `moreDescs`에 쌓는다(기존 초안·게시본이 변환 없이 열리게).

렌더러는 뷰포트가 아니라 **컨테이너 쿼리**(`@container`·`@md:`)로 반응한다 — 편집기 미리보기를 모바일 폭으로 좁혔을 때 실제 휴대폰처럼 접히게 하려는 것이니 `sm:`/`md:`로 바꾸지 말 것. 자동 섹션(hero·curriculum) 안에 `text-brown` 같은 고정 글자색을 두면 어두운 톤에서 글자가 사라진다 — 톤 클래스를 상속받게 할 것. 운영자 작성본 미리보기는 `/[locale]/admin/courses/[id]/preview`(`getCoursePreview`, **운영자 본인 세션**·무캐시 — role 가드 + 조회 시점 관리자 RLS의 이중 방어. service_role로 바꾸지 말 것).

**`flush()`·`save()`를 기다린 뒤에는 진행 중 업로드를 다시 확인할 것** — 게시·미리보기·사본 바꾸기가 대상이며, 클릭 시점 상태값이 아니라 `uploadingNow` ref를 본다.

**알려진 한계(고치지 않기로 함)**: 업로드 중 강좌 삭제, 또는 업로드 후 재확인 조회 실패에 파일 삭제 실패가 겹치면 참조 없는 공개 사진이 Storage에 남을 수 있다.
