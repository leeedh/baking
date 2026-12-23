'use client';

import CoursePageSections, { SectionFrame } from '@/components/course-page/CoursePageSections';
import { useToast } from '@/components/ui/Toast';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/AuthProvider';
import { cn } from '@/lib/cn';
import type { Tone } from '@/lib/course-page/schema';
import { TONE_STYLES } from '@/lib/course-page/tones';
import type { SectionView } from '@/lib/course-page/view';
import { formatCount, formatKrw } from '@/lib/format';
import { CheckCircle2, ChevronRight, CirclePlay, Clock, Lock, Play, Star } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import type { ClassItem, DetailChapter, MyReview, ReviewItem } from '../types';
import ReviewForm from './ReviewForm';

interface DetailScreenProps {
  /** 서버(course_catalog)에서 로드한 클래스 메타. */
  course: ClassItem;
  /** courses.id(uuid) — 후기 API용. course.id는 라우팅 키인 slug다. */
  courseId: string;
  /** 서버(lessons)에서 로드한 커리큘럼(잠긴 차시 포함). */
  chapters: DetailChapter[];
  /** 서버(reviews)에서 로드한 후기 목록. */
  reviews: ReviewItem[];
  /** 후기 작성 자격(활성 수강권 보유). */
  canReview: boolean;
  /** 이미 작성한 본인 후기(없으면 null). */
  myReview: MyReview | null;
  /** 서버에서 enrollments로 판별한 활성 수강권 보유 여부 */
  purchased: boolean;
  /**
   * 강사가 구성한 상세페이지 섹션(게시본, 숨김·빈 섹션 제외). null이면 아직 게시한 적이
   * 없는 클래스 — 대표 요약과 커리큘럼만 그린다(기존 소개 문단은 대표 요약 안에 있다).
   */
  pageSections: SectionView[] | null;
  /** 운영자 작성본 미리보기 — 결제·재생으로 이동하지 않는다. */
  previewMode?: boolean;
}

/** 게시본이 없는 클래스의 섹션 구성. */
const FALLBACK_SECTIONS: SectionView[] = [
  { type: 'hero', tone: 'light' },
  { type: 'curriculum', tone: 'white' },
];

const ANCHOR = {
  intro: 'class-intro',
  curriculum: 'class-curriculum',
  reviews: 'class-reviews',
} as const;

export default function DetailScreen({
  course,
  courseId,
  chapters,
  reviews,
  canReview,
  myReview,
  purchased,
  pageSections,
  previewMode = false,
}: DetailScreenProps) {
  const cls = course;
  const router = useRouter();
  const { isLoggedIn } = useAuth();
  const t = useTranslations('detail');
  const toast = useToast();
  const locale = useLocale() as 'ko' | 'en';

  // 목록 본체는 /classes다 — 홈은 브랜드 게이트웨이라 그리드가 없다(DC-96, 코드리뷰 M-9).
  const onNavigateToCatalog = () => router.push('/classes');
  const onNavigateToPayment = (id: string) => {
    if (previewMode) return;
    if (!isLoggedIn) {
      // 토스트는 레이아웃에 있어 아래 내비게이션 뒤에도 남는다.
      toast({ tone: 'info', message: t('loginRequired') });
      router.push('/login');
      return;
    }
    router.push(`/checkout/${id}`);
  };
  const onStartPreview = (classIdArg: string, lessonId: string) => {
    if (previewMode) return;
    router.push(`/learn/${classIdArg}?lesson=${lessonId}`);
  };

  const curriculum = chapters;

  // Total lessons count
  const totalLessons = curriculum.reduce((acc, curr) => acc + curr.lessons.length, 0);

  // 첫 미리보기 차시 / 첫 차시 — 서버가 내려준 is_preview 기준(클라이언트 단독 가드 없음).
  // 미리보기 차시가 없으면 firstPreviewLessonId는 빈 값 → 미리보기 CTA는 disabled 처리(잠긴
  // 차시로 보내지 않는다).
  const allLessons = curriculum.flatMap((ch) => ch.lessons);
  const firstPreviewLessonId = allLessons.find((l) => l.isPreview)?.id ?? '';
  // 미리보기 차시가 하나도 없으면 미리보기를 **광고하지 않는다**. 예전에는 버튼만 disabled로
  // 두고 "1차시 무료 미리보기" 문구와 맛보기 버튼은 그대로 떠서, 볼 수 없는 것을 볼 수 있는
  // 것처럼 약속했다(운영자가 올린 차시는 기본이 잠금이라 이게 기본 상태였다).
  const hasPreview = firstPreviewLessonId !== '';
  const firstLessonId = allLessons[0]?.id ?? '';

  // 정가(list_price)가 판매가보다 클 때만 할인/취소선 노출 — 정가 미설정 시 0%·NaN% 표기 방지.
  const discountPercent =
    cls.originalPrice > cls.price ? Math.round((1 - cls.price / cls.originalPrice) * 100) : 0;

  // 사이트가 채우는 섹션 — 강사는 위치·배경 톤만 고른다. 글자색은 톤에서 오므로 여기에
  // text-brown 같은 고정 색을 두지 않는다(어두운 톤에서 글자가 사라진다).
  const renderHero = (tone: Tone) => {
    const ts = TONE_STYLES[tone];
    return (
      <SectionFrame tone={tone} id={ANCHOR.intro}>
        <div
          id="cover-video-wrapper"
          className="relative aspect-[16/9] bg-black rounded-2xl overflow-hidden shadow-lg border-2 border-white group"
        >
          <img
            referrerPolicy="no-referrer"
            src={cls.thumbnail}
            alt={cls.title}
            className="w-full h-full object-cover brightness-75"
          />
          {hasPreview && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-black/30">
              {/* 미리보기 재생은 서버 게이팅되는 학습 페이지(재생 토큰 API가 is_preview 검증)로 이동. */}
              <button
                disabled={previewMode}
                onClick={() => onStartPreview(cls.id, firstPreviewLessonId)}
                className="disabled:opacity-60 disabled:cursor-not-allowed w-16 h-16 rounded-full bg-terracotta/90 hover:bg-terracotta text-cream flex items-center justify-center shadow-2xl hover:scale-110 transition-transform cursor-pointer"
              >
                <Play size={26} className="ml-1 fill-white" />
              </button>
              <span className="mt-3 text-xs bg-brown text-cream px-3 py-1 rounded-full font-medium">
                {t('previewCta')}
              </span>
            </div>
          )}

          {/* Corner Badge */}
          <span className="absolute top-4 left-4 bg-gold-deep text-white text-xs font-bold px-3 py-1 rounded-md shadow-md">
            {t('levelBadge', { level: cls.level })}
          </span>
        </div>

        {/* Title & Instructor information */}
        <div className="space-y-3 mt-5">
          <h1 className="font-serif text-2xl sm:text-3xl font-extrabold leading-snug">
            {cls.title}
          </h1>
          <div className={cn('flex flex-wrap items-center gap-4 text-xs font-sans', ts.sub)}>
            <div className={cn('flex items-center gap-1.5 font-bold', ts.accent)}>
              <Star size={14} className="fill-current" aria-hidden />
              <span>{t('ratingSummary', { rating: cls.rating, count: cls.reviewCount })}</span>
            </div>
            <span>•</span>
            <span>{t('studentsCount', { count: formatCount(cls.studentsCount, locale) })}</span>
          </div>

          {cls.description && (
            <p className={cn('text-sm leading-relaxed font-light break-keep', ts.sub)}>
              {cls.description}
            </p>
          )}

          {/* Micro card of instructor */}
          <div className="flex items-center gap-4 p-4 bg-white border border-brown-light rounded-xl mt-4 text-brown">
            <div className="w-12 h-12 rounded-full bg-gold/10 border-2 border-gold/30 flex items-center justify-center font-serif text-gold-deep font-bold text-lg">
              Chef
            </div>
            <div>
              <h4 className="text-sm font-bold text-brown">
                {t('chefName', { name: cls.instructor })}
              </h4>
              <p className="text-xs text-brown-medium mt-0.5">{cls.instructorTitle}</p>
            </div>
          </div>
        </div>
      </SectionFrame>
    );
  };

  const renderCurriculum = (tone: Tone) => (
    <SectionFrame tone={tone} id={ANCHOR.curriculum}>
      <h2 className="font-serif text-xl font-bold mb-5">
        {t('tabCurriculum', { count: totalLessons })}
      </h2>
      <div className="space-y-6">
        {hasPreview && (
          <div className="flex justify-between items-center bg-cream p-3 rounded-lg border border-brown-light mb-2">
            <span className="text-xs font-semibold text-terracotta">{t('previewNotice')}</span>
          </div>
        )}

        <div className="space-y-4">
          {curriculum.map((chapter) => (
            <div
              key={chapter.id}
              className="bg-white text-brown border border-brown-light rounded-xl overflow-hidden shadow-sm"
            >
              <div className="bg-cream/50 p-4 border-b border-brown-light flex justify-between items-center">
                <h4 className="font-serif text-sm font-bold text-brown">{chapter.title}</h4>
                <span className="text-[11px] text-gold-deep font-semibold">
                  {t('chapterLessons', { count: chapter.lessons.length })}
                </span>
              </div>

              <div className="divide-y divide-brown-light">
                {chapter.lessons.map((lesson) => {
                  // 무료 배지는 미리보기 차시만, 열림 여부는 구매 여부까지 본다.
                  // 예전엔 구매 여부를 무시해 **수강 중인 학생에게도 전부 잠금**으로
                  // 보였다(플레이어는 옳게 판정하고 있어 화면끼리 어긋났다).
                  const isFreePreview = lesson.isPreview;
                  const unlocked = lesson.isPreview || purchased;
                  return (
                    <div
                      key={lesson.id}
                      className={`p-4 flex items-center justify-between text-xs sm:text-sm hover:bg-cream/20 transition-colors ${
                        isFreePreview ? 'bg-gold/5 font-medium' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {unlocked ? (
                          <span className="text-terracotta animate-pulse">
                            <CirclePlay size={18} />
                          </span>
                        ) : (
                          <span className="text-brown-medium/60">
                            <Lock size={16} />
                          </span>
                        )}
                        <div>
                          <span className="text-xs text-brown">{lesson.title}</span>
                          {isFreePreview && (
                            <span className="ml-2 inline-block bg-terracotta text-white text-[11px] px-1.5 py-0.5 rounded font-bold">
                              {t('freeBadge')}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs text-brown-medium font-mono">
                          <Clock size={11} className="inline mr-0.5" />
                          {lesson.duration}
                        </span>
                        {unlocked ? (
                          <button
                            id={`preview-btn-${lesson.id}`}
                            disabled={previewMode}
                            onClick={() => onStartPreview(cls.id, lesson.id)}
                            className="disabled:opacity-60 disabled:cursor-not-allowed px-3 py-2 min-h-[36px] bg-terracotta hover:bg-terracotta-deep text-white text-xs font-bold rounded cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {t('watchNow')}
                          </button>
                        ) : (
                          <span className="text-xs text-brown-medium/50 whitespace-nowrap shrink-0">
                            {t('locked')}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </SectionFrame>
  );

  return (
    <div id="detail-screen" className="bg-cream py-8 px-4 sm:px-8 max-w-7xl mx-auto pb-28 lg:pb-8">
      {/* Navigation Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-brown-medium mb-6">
        <button
          type="button"
          onClick={onNavigateToCatalog}
          className="hover:underline cursor-pointer rounded px-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {t('breadcrumbHome')}
        </button>
        <ChevronRight size={12} />
        <span className="font-semibold text-terracotta">{cls.category}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* 왼쪽: 섹션 바로가기 + 강사가 구성한 롱폼 섹션 + 안내 + 후기 */}
        <div className="lg:col-span-8 space-y-6">
          {/* 섹션 바로가기 — 예전의 탭 자리. 롱폼이라 내용은 모두 펼쳐져 있고 위치만 옮긴다. */}
          <nav
            aria-label={t('sectionNavLabel')}
            // 헤더 막대 바로 아래(--site-header-h, Header가 실측) — 고정 top-16은 sm 이상에서 헤더에 가렸다.
            className="sticky top-[var(--site-header-h)] z-30 -mx-1 flex gap-1 overflow-x-auto rounded-xl bg-cream/95 p-1 backdrop-blur-md"
          >
            {[
              { id: ANCHOR.intro, label: t('tabIntro') },
              { id: ANCHOR.curriculum, label: t('tabCurriculum', { count: totalLessons }) },
              { id: ANCHOR.reviews, label: t('tabReviews', { count: reviews.length }) },
            ].map((a) => (
              <a
                key={a.id}
                href={`#${a.id}`}
                className="shrink-0 rounded-lg px-4 py-2.5 text-xs sm:text-sm font-semibold text-brown-medium hover:bg-white hover:text-terracotta-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {a.label}
              </a>
            ))}
          </nav>

          <CoursePageSections
            sections={pageSections ?? FALLBACK_SECTIONS}
            renderAuto={(type, tone) =>
              type === 'hero' ? renderHero(tone) : renderCurriculum(tone)
            }
          />

          <SectionFrame tone="white" className="border border-brown-light">
            <h2 className="font-serif text-lg font-bold text-terracotta-deep mb-2">
              {t('noticeHeading')}
            </h2>
            <p className="text-xs text-brown-medium leading-relaxed">{t('noticeBody')}</p>
          </SectionFrame>

          <SectionFrame tone="white" id={ANCHOR.reviews} className="border border-brown-light">
            <h2 className="font-serif text-xl font-bold mb-5">{t('reviewsHeading')}</h2>
            <div className="space-y-6">
              <div className="flex items-center gap-4 bg-cream p-4 rounded-xl border border-brown-light mb-4">
                <div className="text-center p-2">
                  <span className="block text-3xl font-serif font-extrabold text-terracotta">
                    {cls.rating}
                  </span>
                  <span className="text-[11px] text-brown-medium">{t('ratingLabel')}</span>
                </div>
                <div className="h-10 w-px bg-brown-light" />
                <p className="text-xs text-brown-medium leading-relaxed break-keep">
                  {t('reviewsIntro')}
                </p>
              </div>

              {/* key: 서버가 내려준 후기가 바뀌면 폼 입력 상태를 새로 초기화한다. */}
              <ReviewForm
                key={myReview?.id ?? 'new'}
                courseId={courseId}
                canReview={canReview}
                myReview={myReview}
              />

              <div className="space-y-4 divide-y divide-brown-light">
                {reviews.length === 0 ? (
                  <div className="text-center py-8 text-xs text-brown-medium/60">
                    {t('reviewsEmpty')}
                  </div>
                ) : (
                  reviews.map((rev) => (
                    <div key={rev.id} className="pt-4 space-y-2 first:pt-0">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <img
                            referrerPolicy="no-referrer"
                            src={rev.avatar}
                            alt={rev.userName}
                            className="w-8 h-8 rounded-full border border-brown-light"
                          />
                          <div>
                            <span className="text-xs font-bold text-brown">{rev.userName}</span>
                            <div className="flex items-center text-gold-deep transform scale-90 -translate-x-1.5">
                              {[1, 2, 3, 4, 5].map((starPosition) => (
                                <Star
                                  key={starPosition}
                                  size={10}
                                  className={
                                    starPosition <= rev.rating ? 'fill-gold' : 'opacity-20'
                                  }
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] text-brown-medium font-mono">{rev.date}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-brown-medium leading-relaxed font-light pl-10">
                        {rev.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </SectionFrame>
        </div>

        {/* Right Area: Purchase details Float Sticky Box */}
        <div className="lg:col-span-4 sticky top-24">
          <div className="bg-white rounded-2xl border-2 border-terracotta p-6 shadow-xl space-y-6">
            <div className="inline-block bg-terracotta/10 text-terracotta text-xs font-bold px-3 py-1 rounded-md">
              {t('passBadge')}
            </div>

            <div className="space-y-1">
              {discountPercent > 0 && (
                <span className="block text-xs text-brown-medium/70 line-through">
                  {formatKrw(cls.originalPrice, locale)}
                </span>
              )}
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-serif font-extrabold text-brown">
                  {formatKrw(cls.price, locale)}
                </span>
                <span className="text-sm font-bold text-gold-deep">{t('vatIncluded')}</span>
              </div>
              {discountPercent > 0 && (
                <p className="text-[11px] text-terracotta font-bold">
                  {t('discountNote', { percent: discountPercent })}
                </p>
              )}
            </div>

            <div className="h-px bg-brown-light" />

            {/* Lifetime Access highlights */}
            <div className="space-y-3">
              {(t.raw('perks') as string[]).map((perk) => (
                <div key={perk} className="flex items-start gap-2 text-xs text-brown-medium">
                  <CheckCircle2 size={15} className="text-terracotta mt-0.5 shrink-0" />
                  <span>{perk}</span>
                </div>
              ))}
            </div>

            {/* CTA Buy Buttons */}
            {purchased ? (
              <div className="space-y-2">
                <div className="bg-emerald-50 text-emerald-800 p-2 text-xs rounded text-center font-medium border border-emerald-200">
                  {t('ownedNotice')}
                </div>
                <button
                  disabled={previewMode}
                  onClick={() => onStartPreview(cls.id, firstLessonId)}
                  className="disabled:opacity-60 disabled:cursor-not-allowed w-full py-3 bg-brown hover:bg-terracotta text-white font-bold text-xs sm:text-sm rounded-xl shadow transition-colors cursor-pointer text-center block"
                >
                  {t('goToPlayer')}
                </button>
              </div>
            ) : (
              <button
                id="btn-buy-now"
                disabled={previewMode}
                onClick={() => onNavigateToPayment(cls.id)}
                className="w-full disabled:opacity-60 disabled:cursor-not-allowed py-3.5 bg-terracotta hover:bg-terracotta-deep text-white font-extrabold text-sm rounded-xl shadow-lg hover:shadow-xl transition-[color,background-color,border-color,box-shadow,opacity,transform] hover:-translate-y-0.5 cursor-pointer text-center block"
              >
                {t('buyNow')}
              </button>
            )}

            {hasPreview && (
              <button
                onClick={() =>
                  document
                    .getElementById(ANCHOR.curriculum)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="w-full py-2 bg-transparent hover:bg-cream text-brown-medium font-semibold text-xs rounded-lg border border-brown-light transition-colors cursor-pointer text-center block"
              >
                {t('previewFirst')}
              </button>
            )}

            <p className="text-xs text-center text-brown-medium leading-normal">
              {t('refundNote')}
            </p>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Row for Quick Purchase Conversion on Mobile Devices */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-brown-light p-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-bar flex items-center justify-between gap-3 px-4">
        <div className="flex flex-col">
          <span className="text-[11px] font-bold text-terracotta">LIFETIME ACCESS PASS</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-serif font-extrabold text-brown">
              {formatKrw(cls.price, locale)}
            </span>
            {discountPercent > 0 && (
              <span className="text-[11px] text-gold-deep font-bold">
                {t('discountBadge', { percent: discountPercent })}
              </span>
            )}
          </div>
        </div>

        {purchased ? (
          <button
            disabled={previewMode}
            onClick={() => onStartPreview(cls.id, curriculum[0]?.lessons[0]?.id || '')}
            className="disabled:opacity-60 disabled:cursor-not-allowed px-5 py-3 min-h-[44px] bg-brown text-white font-bold text-xs rounded-xl shadow cursor-pointer text-center whitespace-nowrap"
          >
            {t('goToPlayerShort')}
          </button>
        ) : (
          <button
            id="mobile-sticky-buy"
            disabled={previewMode}
            onClick={() => onNavigateToPayment(cls.id)}
            className="px-6 py-3 min-h-[44px] bg-terracotta hover:bg-terracotta-deep text-white font-extrabold text-xs rounded-xl shadow-md text-center whitespace-nowrap cursor-pointer"
          >
            {t('buyNowShort')}
          </button>
        )}
      </div>
    </div>
  );
}
