import DetailScreen from '@/components/DetailScreen';
import { getCoursePreview } from '@/lib/catalog';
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
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  const profile = await getProfile();
  if (!profile) redirect(`/${locale}/login`);
  if (profile.role !== 'admin') redirect(`/${locale}`);
  if (!z.guid().safeParse(id).success) notFound();

  const detail = await getCoursePreview(id, locale);
  if (!detail) notFound();

  return (
    <>
      {/* 운영자 전용 화면이라 안내 문구는 한국어 리터럴이다(운영자 콘솔 — i18n 범위 밖). */}
      <p className="sticky top-0 z-50 bg-brown text-cream text-xs font-semibold text-center px-4 py-2.5">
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
