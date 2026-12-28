'use client';

import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';
import { useAdminMutation } from '@/hooks/useAdminMutation';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { type EditorMenu, courseBlockers } from '@/lib/course-editor/blockers';
import type { CoursePage } from '@/lib/course-page/schema';
import { pageStatus } from '@/lib/course-page/status';
import { formatDateTime } from '@/lib/format';
import type { AdminCourseInfo, AdminCoursePage, AdminLesson } from '@/types';
import { AlertTriangle, ArrowLeft, ExternalLink } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import CourseInfoForm from './CourseInfoForm';
import CurriculumBoard from './CurriculumBoard';
import ThumbnailPanel from './ThumbnailPanel';
import PageSectionsEditor from './page-editor/PageSectionsEditor';
import { type SaveState, useAutosave } from './page-editor/useAutosave';

/**
 * 클래스 통합 편집기 — 등록과 관리가 같은 화면이다.
 *
 * 왼쪽 메뉴(기본정보 · 상세페이지 · 커리큘럼 · 가격 · 공개 관리)를 자유롭게 오간다.
 * 단계를 강제하지 않는 이유: 베이킹 강사는 영상부터 올릴 수도, 완성품 사진부터 준비할
 * 수도 있다. 대신 '공개 관리'의 확인 목록이 빠진 것과 고칠 메뉴를 알려 준다.
 *
 * 상세페이지는 초안에 자동저장되고, 헤더의 게시 버튼을 눌러야 수강생 화면이 바뀐다.
 * 기본정보·가격·커리큘럼은 지금처럼 저장 즉시 반영된다(가격은 구매 카드에 바로 쓰인다).
 *
 * 패널은 언마운트하지 않고 숨긴다 — 메뉴를 옮겨도 저장하지 않은 입력이 사라지지 않게.
 * 운영자 콘솔이라 문구는 한국어 리터럴이다(i18n 범위 밖 — CLAUDE.md).
 */

const MENUS: Array<{ key: EditorMenu; label: string }> = [
  { key: 'info', label: '기본정보' },
  { key: 'page', label: '상세페이지' },
  { key: 'curriculum', label: '커리큘럼' },
  { key: 'price', label: '가격' },
  { key: 'publish', label: '공개 관리' },
];

const SAVE_LABEL: Record<SaveState, string> = {
  saved: '초안 저장됨',
  dirty: '저장 대기 중…',
  saving: '초안 저장 중…',
  error: '초안 저장 실패',
};

const PANEL = 'bg-white rounded-2xl border border-brown-light shadow-sm p-6';

export default function CourseEditor({
  operatorId,
  course,
  initialLessons,
  initialPage,
  categories,
}: {
  /** 백업을 운영자별로 나누는 키(공용 브라우저에서 다른 운영자의 사본을 보지 않게). */
  operatorId: string;
  course: AdminCourseInfo;
  initialLessons: AdminLesson[];
  initialPage: AdminCoursePage;
  /** 기본정보에서 고를 수 있는 카테고리. */
  categories: string[];
}) {
  const locale = useLocale();
  const lessons = initialLessons;
  const { busy, error, setError, runMutation } = useAdminMutation();

  const [menu, setMenu] = useState<EditorMenu>('info');
  const [page, setPage] = useState<CoursePage>(initialPage.draft);
  // 진행 중인 섹션 사진 업로드 수 — 0이 아니면 게시·미리보기를 막는다(사진이 아직 초안에 없다).
  const [uploading, setUploading] = useState(0);
  // 같은 수의 동기 사본 — 게시·미리보기는 저장(flush)을 기다리는 동안 새 업로드가 시작됐는지
  // 저장 뒤에 다시 봐야 하는데, 클릭 시점의 상태값은 그 사이 바뀌지 않는다.
  const uploadingNow = useRef(0);
  const trackUploads = useCallback((pending: number) => {
    uploadingNow.current = pending;
    setUploading(pending);
  }, []);
  // 팝업이 막혀 미리보기 창을 못 열었을 때의 주소 — 편집기 탭을 옮기지 않고 링크로 내준다.
  const [blockedPreviewUrl, setBlockedPreviewUrl] = useState<string | null>(null);
  // 버리기를 확인 중인 사본의 키 — 그 사본이 이 수정의 유일한 사본일 수 있어 한 번 더 묻는다.
  // 확인 창에 보인 버전(savedAt)도 함께 들고 가 버리기 직전에 다시 대조한다.
  const [discardTarget, setDiscardTarget] = useState<{ key: string; savedAt: number } | null>(null);
  const autosave = useAutosave(
    operatorId,
    course.id,
    page,
    initialPage.draftUpdatedAt,
    initialPage.draftSession,
    initialPage.draftInvalid,
    setPage,
  );

  // 사진 업로드 중에는 떠나지 못하게 한다. 업로드가 끝나야 주소가 초안에 들어가므로 그 전까지
  // 자동저장은 'saved'라 useAutosave의 이탈 경고가 뜨지 않고, 백업에도 사진이 없다 — 떠나면
  // 고른 사진이 말없이 사라진다. 탭 닫기는 beforeunload로, 앱 내부 링크(beforeunload가 안 뜬다)는
  // 클릭을 캡처 단계에서 막고 안내한다.
  const toast = useToast();
  useEffect(() => {
    if (uploading === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(a instanceof HTMLAnchorElement) || a.hasAttribute('download')) return;
      if (a.target && a.target !== '_self') return; // 새 창은 이 탭을 떠나지 않는다.
      const url = new URL(a.href, window.location.href);
      // 다른 사이트로 가는 링크는 문서 이동이라 beforeunload가 경고한다.
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search)
        return;
      e.preventDefault();
      e.stopPropagation();
      toast({ tone: 'error', message: '사진을 올리는 중입니다. 업로드가 끝난 뒤 이동해 주세요.' });
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [uploading, toast]);

  // 브라우저 뒤로 가기는 같은 문서 안의 기록 이동이라 위의 두 가드를 거치지 않는다. 기록을
  // 끼워 넣어 막으면 앞으로 가기 기록이 지워지므로 막지 않는다 — 대신 편집기가 사라진 뒤에
  // 끝난 업로드의 결과를 자동저장의 이탈 경로(백업 + 같은 세션의 다음 저장)로 초안에 넣는다.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { applyAfterLeave } = autosave;
  const editPage = useCallback(
    (update: (p: CoursePage) => CoursePage) => {
      if (mounted.current) setPage(update);
      else applyAfterLeave(update);
    },
    [applyAfterLeave],
  );

  const [boardError, setBoardError] = useState<string | null>(null);
  // 보드가 effect에서 부르므로 신원이 고정돼야 한다(매 렌더 새 함수면 effect가 매번 돈다).
  const handleBoardError = useCallback((message: string | null) => setBoardError(message), []);

  const published = course.status === 'published';
  const status = pageStatus(autosave.draftUpdatedAt, initialPage.publishedAt);
  // 화면에만 있고 아직 저장되지 않은 변경도 "게시할 것"에 포함한다(게시 직전에 flush한다).
  const pagePending = status !== 'synced' || autosave.state !== 'saved';
  const blockers = courseBlockers({ course, lessons, page, pageStatus: status });

  const toggleClassStatus = async () => {
    // 게시 전에 막지는 않는다 — 판단은 운영자 몫이고, 대신 무엇이 빠졌는지 보여준다.
    await runMutation(
      () =>
        fetch(`/api/admin/courses/${course.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: published ? 'draft' : 'published' }),
        }),
      { successMessage: published ? '초안으로 내렸습니다.' : '클래스를 공개했습니다.' },
    );
  };

  const publishPage = async () => {
    // 게시는 서버의 초안을 복사한다 — 화면에만 있는 변경을 먼저 저장해야 함께 게시된다.
    // 저장이 확인한 초안 시각을 함께 보낸다 — 다른 탭이 그 사이 저장했으면 서버가 거부한다.
    const revision = await autosave.flush();
    if (!revision) {
      setError('초안을 저장하지 못해 게시하지 않았습니다. 저장 오류를 확인해 주세요.');
      return;
    }
    // 저장을 기다리는 사이 사진을 골랐다면 그 사진은 이 버전에 없다 — 빠진 채 게시하지 않는다.
    if (uploadingNow.current > 0) {
      setError('사진을 올리는 중이라 게시하지 않았습니다. 업로드가 끝난 뒤 다시 게시해 주세요.');
      return;
    }
    await runMutation(
      () =>
        fetch(`/api/admin/courses/${course.id}/page/publish`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expectedUpdatedAt: revision }),
        }),
      { successMessage: '상세페이지를 게시했습니다.' },
    );
  };

  const openPreview = async () => {
    // 팝업 차단을 피하려고 클릭 순간에 창부터 연다. 미리보기는 저장된 초안을 읽으므로
    // 저장을 마친 뒤 주소를 넣는다.
    setBlockedPreviewUrl(null);
    const win = window.open('', '_blank');
    // 저장이 실패하면 미리보기는 옛 초안을 보여 준다 — 창을 닫고 편집기의 저장 오류를 보게 한다.
    const revision = await autosave.flush();
    if (!revision) {
      win?.close();
      return;
    }
    if (uploadingNow.current > 0) {
      win?.close();
      toast({
        tone: 'error',
        message: '사진을 올리는 중입니다. 업로드가 끝난 뒤 미리보기 해 주세요.',
      });
      return;
    }
    // 확인한 버전을 실어 보낸다 — 그 사이 다른 탭이 저장했다면 미리보기가 충돌을 알린다.
    const url = `/${locale}/admin/courses/${course.id}/preview?rev=${encodeURIComponent(revision)}`;
    // 팝업이 막혔다고 이 탭을 미리보기로 옮기면 안 된다 — flush는 섹션만 저장하므로 기본 정보
    // 폼(제목·가격 등)의 저장 안 한 입력이 언마운트와 함께 사라진다. 링크를 대신 내준다.
    if (win) win.location.href = url;
    else setBlockedPreviewUrl(url);
  };

  return (
    <div className="bg-cream py-8 px-4 sm:px-8 max-w-7xl mx-auto min-h-screen">
      <Link
        href="/admin"
        className="inline-flex items-center gap-1 text-xs font-semibold text-brown-medium hover:text-terracotta-deep mb-4"
      >
        <ArrowLeft size={14} aria-hidden /> 대시보드로
      </Link>

      <header className="flex flex-wrap justify-between items-start gap-4 mb-6">
        <div className="min-w-0">
          <span className="text-xs font-bold text-gold-deep tracking-wider block">
            CLASS EDITOR
          </span>
          <h1 className="font-serif text-2xl font-bold text-brown break-keep">
            {course.titleKo || '(제목 없음)'}
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
            <span
              className={cn(
                'px-2 py-0.5 rounded-full font-bold',
                published ? 'bg-emerald-50 text-emerald-800' : 'bg-brown-light text-brown-medium',
              )}
            >
              클래스 {published ? '공개 중' : '초안'}
            </span>
            <span
              className={cn(
                'px-2 py-0.5 rounded-full font-bold',
                status === 'none'
                  ? 'bg-brown-light text-brown-medium'
                  : status === 'behind'
                    ? 'bg-terracotta/10 text-terracotta-deep'
                    : pagePending
                      ? 'bg-gold/15 text-gold-deep'
                      : 'bg-emerald-50 text-emerald-800',
              )}
            >
              상세페이지{' '}
              {status === 'none'
                ? '게시 전'
                : status === 'behind'
                  ? '다른 창에서 더 새 버전이 게시됨 — 새로고침해 주세요'
                  : pagePending
                    ? '게시 안 된 수정 있음'
                    : '게시됨'}
            </span>
            <span className="text-brown-medium" aria-live="polite">
              {SAVE_LABEL[autosave.state]}
            </span>
            {autosave.state === 'error' && (
              <button
                type="button"
                onClick={() => void autosave.retry()}
                className="font-bold text-terracotta-deep underline cursor-pointer"
              >
                다시 시도
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={uploading > 0}
            onClick={() => void openPreview()}
            className="disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 min-h-11 px-4 rounded-lg border border-brown-light bg-white text-xs font-bold text-brown hover:border-terracotta cursor-pointer"
          >
            <ExternalLink size={13} aria-hidden /> 작성본 미리보기
          </button>
          <button
            type="button"
            disabled={busy || !pagePending || uploading > 0}
            onClick={() => void publishPage()}
            className="min-h-11 px-4 rounded-lg bg-terracotta text-white text-xs font-bold hover:bg-terracotta-deep disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {uploading > 0
              ? '사진 업로드 중…'
              : status === 'none'
                ? '상세페이지 게시'
                : '변경사항 게시'}
          </button>
        </div>
      </header>

      {blockedPreviewUrl && (
        <section
          aria-label="미리보기 창 차단"
          className="mb-6 rounded-lg border border-gold/40 bg-gold/10 px-4 py-3 text-xs text-brown space-y-2"
        >
          <p>
            브라우저가 새 창을 막아 미리보기를 열지 못했습니다. 아래 링크로 열어 주세요 — 편집 중인
            내용은 이 창에 그대로 남습니다.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={blockedPreviewUrl}
              target="_blank"
              rel="noreferrer noopener"
              onClick={() => setBlockedPreviewUrl(null)}
              className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-lg bg-terracotta text-white font-bold hover:bg-terracotta-deep"
            >
              <ExternalLink size={13} aria-hidden /> 작성본 미리보기 열기
            </a>
            <button
              type="button"
              onClick={() => setBlockedPreviewUrl(null)}
              className="min-h-11 px-2 font-bold text-brown-medium underline cursor-pointer"
            >
              닫기
            </button>
          </div>
        </section>
      )}

      {autosave.replacePending && (
        <section
          aria-label="읽지 못한 초안"
          className="mb-6 rounded-lg border border-gold/40 bg-gold/10 px-4 py-3 text-xs text-brown space-y-2"
        >
          <p className="font-bold">저장된 초안을 읽지 못했습니다.</p>
          <p>
            형식이 맞지 않는 초안이라 {initialPage.publishedAt ? '지금 공개본' : '기본 템플릿'}을
            대신 열었습니다. 원래 초안은 서버에 그대로 남아 있고, 아래 버튼을 누르기 전에는 저장·
            미리보기·게시하지 않습니다(고친 내용은 이 브라우저에만 백업됩니다).
          </p>
          <button
            type="button"
            onClick={autosave.confirmReplace}
            className="min-h-11 px-4 rounded-lg bg-terracotta text-white font-bold hover:bg-terracotta-deep cursor-pointer"
          >
            이 내용으로 초안 바꾸기
          </button>
        </section>
      )}

      {(error || boardError || autosave.error) && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-terracotta/30 bg-terracotta/10 px-4 py-3 text-xs font-semibold text-terracotta-deep space-y-1"
        >
          {/* 정보 저장·커리큘럼·초안 저장 실패는 원인이 달라 하나로 덮으면 안 된다. */}
          {error && <p>{error}</p>}
          {boardError && <p>{boardError}</p>}
          {autosave.error && <p>{autosave.error}</p>}
        </div>
      )}

      <div className="flex flex-wrap gap-6 items-start">
        <nav aria-label="클래스 편집 메뉴" className="flex-[1_1_180px] max-w-full md:max-w-[220px]">
          <ul className="flex md:flex-col gap-1 overflow-x-auto">
            {MENUS.map((m) => {
              const count = blockers.filter((b) => b.menu === m.key).length;
              return (
                <li key={m.key} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setMenu(m.key)}
                    aria-current={menu === m.key ? 'page' : undefined}
                    className={cn(
                      'w-full min-h-11 flex items-center justify-between gap-3 px-3 rounded-lg text-sm text-left text-brown cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                      menu === m.key ? 'bg-brown-light font-bold' : 'hover:bg-white',
                    )}
                  >
                    {m.label}
                    {count > 0 && m.key !== 'publish' && (
                      <span className="text-[11px] font-bold text-terracotta-deep">
                        확인 {count}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex-[999_1_560px] min-w-0">
          <div hidden={menu !== 'info'} className="space-y-6">
            <section className={PANEL}>
              <h2 className="font-serif text-lg font-bold text-brown mb-4">기본정보</h2>
              <CourseInfoForm course={course} part="info" categories={categories} />
            </section>
            <section className={PANEL}>
              <h2 className="font-serif text-lg font-bold text-brown mb-1">커버 이미지</h2>
              <p className="text-[11px] text-brown-medium mb-4">
                온라인 클래스 목록과 상세 화면 상단에 그대로 쓰입니다. 가로형(16:9)을 권장합니다.
              </p>
              <ThumbnailPanel courseId={course.id} thumbnailUrl={course.thumbnailUrl} />
            </section>
          </div>

          <div hidden={menu !== 'page'}>
            {autosave.otherBackups.length > 0 && (
              <section
                aria-label="다른 창의 저장되지 않은 수정본"
                className="mb-4 rounded-xl border border-gold-deep/40 bg-ivory p-4 text-sm text-brown"
              >
                <p className="font-semibold mb-1">
                  저장되지 못한 다른 수정본이 {autosave.otherBackups.length}개 있습니다.
                </p>
                <p className="text-xs text-brown-medium mb-3">
                  직접 고르기 전에는 지우지 않습니다. 바꾸면 지금 화면을 이 목록에 사본으로 남기므로
                  지금 내용은 사라지지 않습니다.
                </p>
                <ul className="space-y-2">
                  {autosave.otherBackups.map((b) => (
                    <li key={b.key} className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-brown-medium">
                        {formatDateTime(new Date(b.savedAt).toISOString(), 'ko')}에 남긴 수정본
                        {b.stale &&
                          ' · 그 뒤 초안이 다시 저장됨(바꾸면 지금 초안을 덮지만 지금 화면은 사본으로 남습니다)'}
                      </span>
                      {/* 업로드 중에 바꾸면 끝난 사진이 새로 올린 수정본에 붙고, 떠나는 사본에는
                          빠진다 — 미리보기·게시처럼 업로드가 끝날 때까지 막는다. */}
                      <button
                        type="button"
                        disabled={uploading > 0}
                        title={
                          uploading > 0 ? '사진 업로드가 끝난 뒤 바꿀 수 있습니다.' : undefined
                        }
                        onClick={() =>
                          void autosave.applyOtherBackup(b.key, () => uploadingNow.current > 0)
                        }
                        className="min-h-11 px-3 rounded-lg border border-brown-light bg-white text-xs font-bold hover:border-terracotta cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        이 수정본으로 바꾸기
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscardTarget({ key: b.key, savedAt: b.savedAt })}
                        className="min-h-11 px-3 rounded-lg text-xs font-bold text-brown-medium hover:text-terracotta-deep cursor-pointer"
                      >
                        버리기
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <ConfirmDialog
              open={discardTarget !== null}
              title="이 수정본을 버릴까요?"
              description="저장되지 못한 수정의 유일한 사본일 수 있습니다. 버리면 되돌릴 수 없습니다."
              confirmLabel="버리기"
              destructive
              onConfirm={() => {
                if (
                  discardTarget &&
                  !autosave.discardOtherBackup(discardTarget.key, discardTarget.savedAt)
                ) {
                  toast({
                    tone: 'info',
                    message:
                      '그 사이 이 수정본이 다시 저장돼 버리지 않았습니다. 목록의 시각을 확인한 뒤 다시 골라 주세요.',
                  });
                }
                setDiscardTarget(null);
              }}
              onCancel={() => setDiscardTarget(null)}
            />
            <PageSectionsEditor
              courseId={course.id}
              page={page}
              onChange={editPage}
              lessonCount={lessons.length}
              onUploadsChange={trackUploads}
            />
          </div>

          <section hidden={menu !== 'curriculum'}>
            <h2 className="font-serif text-lg font-bold text-brown mb-1">커리큘럼</h2>
            <p className="text-[11px] text-brown-medium mb-4">
              영상을 올려 보관함에 쌓은 뒤 챕터로 끌어다 배치합니다. 각 차시에 실습 참고서(PDF)를
              붙일 수 있습니다.
            </p>
            <CurriculumBoard courseId={course.id} lessons={lessons} onError={handleBoardError} />
          </section>

          <section hidden={menu !== 'price'} className={PANEL}>
            <h2 className="font-serif text-lg font-bold text-brown mb-1">가격</h2>
            <p className="text-[11px] text-brown-medium mb-4">
              저장하면 구매 카드에 바로 반영됩니다(상세페이지 게시와 별개입니다).
            </p>
            <CourseInfoForm course={course} part="price" />
          </section>

          <section hidden={menu !== 'publish'} className={cn(PANEL, 'space-y-5')}>
            <div>
              <h2 className="font-serif text-lg font-bold text-brown mb-1">공개 관리</h2>
              <p className="text-xs text-brown-medium leading-relaxed">
                클래스 공개는 목록과 결제를 여닫습니다. 상세페이지 게시는 소개 내용만 바꿉니다 —
                공개 중인 클래스도 수정본을 다듬은 뒤 게시할 수 있습니다.
              </p>
            </div>

            {blockers.length > 0 ? (
              <div className="rounded-lg border border-gold/40 bg-gold/10 px-4 py-3">
                <p className="inline-flex items-center gap-1 text-xs font-bold text-gold-deep mb-2">
                  <AlertTriangle size={13} aria-hidden /> 공개 전에 확인하세요
                </p>
                <ul className="space-y-1">
                  {blockers.map((b) => (
                    <li key={b.message}>
                      <button
                        type="button"
                        onClick={() => setMenu(b.menu)}
                        className="text-left text-xs text-brown-medium underline decoration-brown-light underline-offset-2 hover:text-terracotta-deep cursor-pointer"
                      >
                        {b.message}{' '}
                        <span className="font-bold">
                          → {MENUS.find((m) => m.key === b.menu)?.label}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs font-semibold text-emerald-800">확인할 항목이 없습니다.</p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void toggleClassStatus()}
              className={cn(
                'min-h-11 px-4 text-xs font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-50',
                published
                  ? 'bg-cream border border-brown-light text-brown-medium hover:border-terracotta'
                  : 'bg-terracotta text-white hover:bg-terracotta-deep',
              )}
            >
              {published ? '클래스를 초안으로 내리기' : '클래스 공개하기'}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
