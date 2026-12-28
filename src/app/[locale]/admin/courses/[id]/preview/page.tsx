import DetailScreen from '@/components/DetailScreen';
import { Link } from '@/i18n/navigation';
import { getCoursePreview } from '@/lib/catalog';
import { previewMatches } from '@/lib/course-page/status';
import { getProfile } from '@/lib/supabase/server';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';

// 세션 쿠키 role 가드 + 초안을 캐시 없이 읽는다 → 요청마다 동적 렌더.
export const dynamic = 'force-dynamic';

/**
 * 운영자 작성본 미리보기 — 저장된 상세페이지 초안을 수강생 화면과 **같은 컴포넌트**로
 * 그린다. 결제·재생 버튼은 동작하지 않는다(previewMode).
 *
 * getCoursePreview는 service_role로 미게시 클래스까지 읽으므로 role 가드가 먼저 와야 한다.
 * 인증 뒤 화면이라 색인 대상이 아니다(상위 admin/courses/[id]/loading.tsx의 soft-404 허용).
 */
export default async function AdminCoursePreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ rev?: string | string[] }>;
}) {
  const { locale, id } = await params;
  const { rev } = await searchParams;
  const profile = await getProfile();
  if (!profile) redirect(`/${locale}/login`);
  if (profile.role !== 'admin') redirect(`/${locale}`);
  if (!z.guid().safeParse(id).success) notFound();

  const detail = await getCoursePreview(id, locale);
  if (!detail) notFound();

  // 편집기가 확인한 버전(?rev=)과 지금 초안이 다르면 다른 탭이 그 사이 저장한 것이다 —
  // 편집기 화면과 다른 내용을 "내 작성본"으로 보여 주지 않고 충돌을 알린다.
  if (!previewMatches(typeof rev === 'string' ? rev : null, detail.draftUpdatedAt)) {
    return (
      <div className="bg-cream min-h-screen flex items-center justify-center px-4">
        <div className="max-w-md text-center">
          <p className="text-brown font-semibold mb-2">다른 창에서 초안이 바뀌었습니다.</p>
          <p className="text-sm text-brown-medium mb-6">
            지금 편집기 화면과 저장된 초안이 달라 미리보기를 보여 드리지 않았습니다. 편집기를
            새로고침해 최신 초안을 불러온 뒤 다시 미리보기 해 주세요.
          </p>
          <Link
            href={`/admin/courses/${id}`}
            className="text-sm font-semibold text-terracotta-deep underline"
          >
            편집기로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* 운영자 전용 화면이라 안내 문구는 한국어 리터럴이다(운영자 콘솔 — i18n 범위 밖). */}
      {/* 고정하지 않는다 — 사이트 헤더(sticky, z-40)와 같은 top-0에 겹쳐 메뉴 버튼을 가렸다. */}
      <p className="bg-brown text-cream text-xs font-semibold text-center px-4 py-2.5">
        작성본 미리보기 — 아직 게시하지 않은 수정 내용도 보입니다. 결제·재생 버튼은 동작하지
        않습니다.
      </p>
      <DetailScreen
        course={detail.course}
        courseId={detail.courseId}
        chapters={detail.chapters}
        reviews={detail.reviews}
        canReview={false}
        myReview={null}
        purchased={false}
        pageSections={detail.pageSections}
        previewMode
      />
    </>
  );
}
