'use client';

import { useScrollScrub } from '@/hooks/useScrollScrub';
import { Link, useRouter } from '@/i18n/navigation';
import { beatOpacity, clamp } from '@/lib/scrub/progress';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
// 홈(`/`)은 `LandingScreen` 없이 이 히어로만 쓰므로 스타일을 직접 가져온다.
import './landing.css';

/**
 * 스크럽 자산. 자체 촬영본으로 교체할 때 이 네 값만 바꾸면 된다.
 *
 * 원본은 `assets/source/slyfox_dessert_final.mp4`에 있다 — 런타임에 쓰지 않으므로
 * `public/` 밖에 둔다(공개 URL로 서빙되면 타사 광고 영상을 그대로 호스팅하는 셈이다).
 * 원본은 10.125초에 키프레임이 단 2개라 임의 지점 seek에 최대 120ms가 걸렸다.
 * 아래 파일은 0~7.2초를 잘라 전 프레임 키프레임(all-intra)으로 재인코딩한 것이다
 * (실측 seek 2~8ms).
 *
 * **7.2초를 넘기지 말 것** — 원본은 케이크가 타사 브랜드(SLYFOX) 아이스크림 통으로
 * 모핑하며 끝난다. 로고가 또렷해지는 건 8.6초지만 통 테두리는 이미 7.5초에 잡히고,
 * 7.3초까지는 턴테이블이 깨끗하다(프레임 확인). 7.2초는 그 안쪽 여유다.
 */
const SCRUB_SRC = '/landing/cake-scrub.mp4';
const SCRUB_POSTER = '/landing/cake-poster.webp';
const SCRUB_DURATION = 7.2;
const SCRUB_FPS = 24;

/**
 * 스크럽 자산 묶음. 기본값은 위 케이크 영상이고, `/landing2`처럼 영상만 바꾼
 * 비교 경로가 이 네 값을 넘긴다. **카피와 비트 구간(BEATS)은 공유한다** —
 * 비교 대상이 영상 하나로 좁혀져야 판단이 가능하다.
 *
 * `poster`는 없을 수 있다(정지 프레임을 뽑아 두지 않은 영상). 그때 모션 감소
 * 분기는 영상 대신 빈 자리만 남긴다 — 영상을 CSS로 숨기면 브라우저가 그대로
 * 받아 가므로, 요소 자체를 내보내지 않는 쪽이 맞다.
 */
export interface ScrubAsset {
  src: string;
  poster?: string;
  /** 스크럽에 쓸 길이(초). 영상 전체보다 짧게 잘라 쓸 수 있다. */
  duration: number;
  fps: number;
  /**
   * 스크롤 거리 배율(기본 1). 트랙에서 핀 한 장을 뺀 **스크럽 구간**에만 곱한다 —
   * 1.3이면 같은 영상을 1.3배 더 긴 스크롤로 감는다. 진행률·비트 구간은 트랙 높이로
   * 정규화되므로 카피 타이밍도 함께 늘어난다.
   */
  scrollScale?: number;
  /**
   * 영상 배율(기본 1). 1보다 작으면 영상을 축소해 가장자리에 핀 배경(크림)이 드러난다 —
   * **배경을 크림에 맞춘 영상에서만 쓸 것**(그렇지 않으면 경계가 사각형으로 보인다).
   */
  zoom?: number;
  /**
   * 세로 뷰포트(가로:세로 ≤ 1)에서 cover 대신 contain으로 전체 프레임을 맞춘 뒤 곱하는 배율.
   * 피사체가 가로로 넓어 cover로 채우면 양끝이 잘리는 영상에만 쓴다 — **배경을 크림에 맞춘
   * 영상에서만**(위아래로 드러나는 영상 경계가 핀 배경과 이어져야 한다). 지정하면 세로 화면에서
   * `zoom`은 무시된다. 좌우 넘침은 핀의 `overflow: hidden`이 자른다.
   */
  portraitScale?: number;
}

const DEFAULT_ASSET: ScrubAsset = {
  src: SCRUB_SRC,
  poster: SCRUB_POSTER,
  duration: SCRUB_DURATION,
  fps: SCRUB_FPS,
};

/**
 * 카피 한 덩어리가 온전히 보이는 진행률 구간. 사이는 교차 페이드로 메운다.
 * 영상 구간과 맞춰 뒀다 — 01 진입(민무늬 케이크) · 02 피핑 · 03 딸기 · 04 완성.
 */
const BEATS = [
  { start: 0, end: 0.18, fadeIn: false },
  { start: 0.24, end: 0.44 },
  { start: 0.5, end: 0.68 },
  { start: 0.74, end: 1, fadeOut: false },
] as const;
const FINALE = BEATS.length - 1;
const FADE = 0.06;

type Beat = { title: string; emphasis: string; body: string };

export default function LandingScrubHero({ asset = DEFAULT_ASSET }: { asset?: ScrubAsset }) {
  const t = useTranslations('landing.scrub');
  const router = useRouter();
  const [query, setQuery] = useState('');

  /**
   * 프레임마다 바뀌는 값은 **상태로 두지 않는다.** 진행률을 state로 올렸더니
   * 프레임당 전체 트리 리렌더가 걸려 rAF가 초당 1프레임까지 떨어졌다(실측).
   * 아래 ref들에 직접 스타일을 쓴다. 상태는 한 번만 뒤집히는 두 개뿐이다.
   */
  const beatRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hintRef = useRef<HTMLParagraphElement | null>(null);
  const meterRef = useRef<HTMLDivElement | null>(null);

  // 보이지 않는 CTA로 Tab 포커스가 빨려 들어가지 않게 하는 스위치. 경계에서 한 번만 바뀐다.
  const [finaleReady, setFinaleReady] = useState(false);

  const onFrame = useCallback((progress: number) => {
    for (let i = 0; i < BEATS.length; i++) {
      const el = beatRefs.current[i];
      if (!el) continue;
      const beat = BEATS[i];
      const opacity = beatOpacity(progress, beat.start, beat.end, FADE, {
        fadeIn: 'fadeIn' in beat ? beat.fadeIn : true,
        fadeOut: 'fadeOut' in beat ? beat.fadeOut : true,
      });
      el.style.opacity = String(opacity);
      // 투명해진 카피가 클릭·드래그를 가로채지 않게 한다.
      el.style.pointerEvents = opacity < 0.05 ? 'none' : '';
    }

    if (hintRef.current) {
      hintRef.current.style.opacity = String(clamp(1 - progress / 0.08));
    }
    if (meterRef.current) {
      meterRef.current.style.transform = `scaleY(${progress})`;
    }

    setFinaleReady((prev) => {
      const next = progress >= BEATS[FINALE].start - FADE;
      return prev === next ? prev : next;
    });
  }, []);

  const { trackRef, videoRef, active, reduced, failed, readDiagnostics } = useScrollScrub({
    duration: asset.duration,
    fps: asset.fps,
    onFrame,
  });

  /**
   * `?debug=scrub` 진단 배지.
   *
   * 실기기 모바일에서 스크럽이 정적 폴백으로 내려앉았는데, 원격 디버깅(chrome://inspect)이
   * 불가능한 환경이라 원인을 좁힐 근거가 없었다. 이 배지는 훅의 판정 근거를 화면에 띄워
   * 기기에서 눈으로 확인하게 한다. 쿼리가 없으면 트리 자체를 만들지 않는다.
   *
   * `useSearchParams()`를 쓰지 않는 이유 — Next 15에서 Suspense 경계를 요구해 이 페이지의
   * 프리렌더를 통째로 흔든다. 진단 도구 하나 때문에 라우트 렌더 모드를 바꿀 이유가 없다.
   * 라벨을 한국어로 쓰지 않는 것도 의도다(`messages.test.ts`의 하드코딩 한글 검사 대상).
   */
  const [debug, setDebug] = useState<string | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('debug') !== 'scrub') return;
    const tick = () => {
      const d = readDiagnostics();
      setDebug(
        `${d.phase} · ${d.reason} · rs=${d.readyState} ns=${d.networkState} ` +
          `buf=${d.buffered.toFixed(2)}s play=${d.playRejection ?? 'ok'} ` +
          `vv=${Math.round(window.visualViewport?.height ?? 0)} ih=${window.innerHeight}`,
      );
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [readDiagnostics]);

  /**
   * 핀이 붙을 자리를 실측해 CSS 변수로 넘긴다.
   * 사이트 헤더는 `sticky top-0 z-40`(`Header.tsx`)이고 높이가 뷰포트 폭에 따라
   * 61~169px로 출렁인다(실측). 여기에 랜딩 프레임의 여백·테두리까지 더해지므로
   * 고정 오프셋으로는 맞출 수 없다. 보정이 없으면 핀 상단이 헤더에 가리고,
   * 스크롤 0에서 하단 액션 바가 첫 화면 밖으로 접힌다.
   */
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const header = document.querySelector('header');

    let lastTop = Number.NaN;
    let lastInset = Number.NaN;

    const sync = () => {
      const headerHeight = Math.round(header?.getBoundingClientRect().height ?? 0);
      // 문서 기준 트랙 상단 = 스크롤 0에서 프레임이 밀려 있는 양.
      const inset = Math.round(track.getBoundingClientRect().top + window.scrollY);
      // 값이 그대로면 쓰지 않는다 — `--landing-pin-inset`은 핀의 `height: calc()`에 물려
      // 있어, 같은 값을 다시 써도 레이아웃이 무효화된다. 이 효과는 읽기 직후 쓰는
      // read→write라 연속 발화 구간에서 강제 동기 레이아웃이 이벤트마다 걸린다.
      if (headerHeight === lastTop && inset === lastInset) return;
      lastTop = headerHeight;
      lastInset = inset;
      track.style.setProperty('--landing-pin-top', `${headerHeight}px`);
      track.style.setProperty('--landing-pin-inset', `${inset}px`);
    };

    sync();

    // 리사이즈만 듣고 끝내면 안 된다 — 웹폰트가 늦게 도착하며 헤더가 한 번 더 커지는데
    // (768px에서 내비가 두 줄로 접히며 80px → 169px, 실측) 그때 다시 재지 않으면
    // 첫 화면에서 액션 바가 그만큼 잘린다. ResizeObserver가 그 리플로를 잡는다.
    const observer = new ResizeObserver(sync);
    if (header) observer.observe(header);
    window.addEventListener('resize', sync);

    // **`visualViewport`의 resize는 일부러 듣지 않는다.** 두 값 모두 주소창과 무관하다 —
    // `--landing-pin-top`은 헤더 높이(뷰포트 **폭**과 폰트에만 의존), `--landing-pin-inset`은
    // 랜딩 프레임의 여백(정적 레이아웃 값)이다. 반면 `inset`의 측정식
    // `rect.top + scrollY`는 시각 뷰포트가 애니메이션 중이 아닐 때만 유효하다 —
    // 모바일 Chrome이 주소창을 접는 동안 `rect.top`은 그 오프셋을 따라가는데 `scrollY`는
    // 레이아웃 뷰포트 기준이라 둘이 어긋나고, 오염된 inset이 핀 높이에 그대로 반영돼
    // 몇 프레임 출렁인다(사용자 보고 "덜컹"). 다시 추가하지 말 것.

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [trackRef]);

  const beats = t.raw('beats') as Beat[];

  const goSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/classes?q=${encodeURIComponent(q)}` : '/classes');
  };

  /**
   * 스크럽이 꺼져 있으면(모션 감소·JS 미실행) 인라인 불투명도를 아무도 쓰지 않아
   * 모든 카피가 그대로 보인다. 진행률에 따라 마운트를 바꾸지 않는 이유이기도 하다 —
   * 스크린리더에는 스크롤 진행률이라는 개념이 없다.
   */
  const setBeatRef = (i: number) => (el: HTMLDivElement | null) => {
    beatRefs.current[i] = el;
  };

  return (
    <section
      ref={trackRef}
      aria-labelledby="landing-scrub-heading"
      className="landing-scrub relative"
      /* SSR부터 'on' — hydration 뒤에 배치를 바꾸면 stage가 통째로 밀린다(CLS 0.409 실측). */
      data-scrub={reduced || failed ? 'off' : 'on'}
      data-portrait-fit={asset.portraitScale ? true : undefined}
      style={
        {
          ...(asset.scrollScale && { '--landing-scrub-scale': asset.scrollScale }),
          ...(asset.zoom && { '--landing-scrub-zoom': asset.zoom }),
          ...(asset.portraitScale && {
            '--landing-scrub-portrait-scale': asset.portraitScale,
          }),
        } as React.CSSProperties
      }
    >
      <div className="landing-scrub__pin bg-cream text-brown">
        {reduced ? (
          /* 모션 감소: 스크럽을 포기한 사용자에게 7MB짜리 mp4를 내려보낼 이유가 없다.
             CSS로 숨기기만 하면 브라우저는 그대로 받아 간다 — 요소 자체를 바꾼다. */
          asset.poster ? (
            <img src={asset.poster} alt="" aria-hidden="true" className="landing-scrub__video" />
          ) : (
            <div aria-hidden="true" className="landing-scrub__video bg-cream" />
          )
        ) : (
          <video
            ref={videoRef}
            src={asset.src}
            poster={asset.poster}
            muted
            playsInline
            /* `auto`도 `metadata`도 첫 화면에서 7MB를 통째로 끌어온다 —
               Chromium은 metadata에도 0부터 전체 범위를 range 요청한다(실측).
               `none`이면 훅이 트랙을 화면에서 만나 load()를 부를 때까지 한 바이트도 받지
               않고, 모션 감소 사용자는 아예 받지 않는다. 끝내 안 오면 훅이 정적으로 강등한다.
               **로딩 트리거를 play()로 되돌리지 말 것** — 모바일 Chrome이 미디어 정책으로
               거부하면 요청 자체가 사라져 스크럽이 통째로 죽는다(`useScrollScrub.ts` 참조). */
            preload="none"
            disablePictureInPicture
            aria-hidden="true"
            tabIndex={-1}
            className="landing-scrub__video"
          />
        )}

        {/* 좌우 비네트 — 가운데 케이크는 건드리지 않고 가장자리만 눌러 카피를 띄운다. */}
        <div aria-hidden className="landing-scrub__vignette" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-2/5 bg-gradient-to-b from-cream via-cream/55 to-transparent"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-cream via-cream/70 to-transparent"
        />
        {/*
          다음 섹션으로 넘어가는 다크 그라디언트를 여기 깔지 않는다. 시도해 봤지만
          이 구간의 텍스트는 전부 밝은 면 기준(gold-deep·brown)이라, 아래를 어둡게
          덮는 순간 지표 라벨·검색 placeholder·CTA가 통째로 묻혔다. 핀이 풀리면서
          다음 섹션(hero-ink)이 그대로 올라오는 편이 정직하다.
        */}
        <div className="landing-scrub__stage">
          {/*
            상시 액션 레이어 — 스크럽 진행률과 무관하게 항상 살아 있다.
            검색과 1차 CTA를 finale(진행률 0.68 = 화면 두 장 남짓)에 가둬 뒀더니
            첫 화면에서 아무 데도 갈 수 없었고, 키보드로는 아예 도달하지 못했다.
            홈 `MeringueHero`의 #hero-fixed-action-bar와 같은 역할이다.
            **여기에 둔 것을 finale에 복제하지 말 것** — finale가 열리는 순간
            같은 aria-label을 가진 검색 입력이 두 개 노출된다.
          */}
          <div className="landing-scrub__actions flex flex-col sm:flex-row sm:items-center gap-3 px-6 py-4 sm:px-12 lg:px-16">
            <form onSubmit={goSearch} className="relative flex-1 sm:max-w-xs">
              <Search
                size={14}
                className="absolute left-0 top-1/2 -translate-y-1/2 text-gold-deep"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('searchPlaceholder')}
                aria-label={t('searchAria')}
                className="w-full border-0 border-b border-edge bg-transparent pl-7 pr-3 py-3 min-h-[44px] text-sm text-brown placeholder:text-brown-medium/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
            </form>
            <Link
              href="/classes"
              className="inline-flex items-center justify-center min-h-[44px] px-7 bg-brown text-cream text-sm font-bold hover:bg-brown-deep landing-cta cursor-pointer"
            >
              {t('ctaEnter')}
            </Link>
          </div>

          {/* 01 — 진입. h1은 하나뿐이고 처음부터 보인다(LCP 텍스트). */}
          <div ref={setBeatRef(0)} className="landing-scrub__beat landing-scrub__beat--top">
            <h1
              id="landing-scrub-heading"
              className="font-landing text-[2.1rem] sm:text-5xl lg:text-[3.4rem] font-medium leading-[1.12] tracking-tight text-brown break-keep"
            >
              <span className="block">{t('title1')}</span>
              <span className="block italic font-normal text-gold-deep">{t('title2')}</span>
            </h1>
            <p className="mt-5 max-w-md text-sm leading-relaxed text-brown-medium font-light break-keep">
              {t('desc')}
            </p>
          </div>

          {/*
            02~04를 한 칸(grid cell)에 겹쳐 위쪽을 맞춘다. 셋 다 아래 끝에만 고정하면 키 차이만큼
            제목 높이가 어긋난다. 칸 높이는 가장 큰 문구가 정하므로 뷰포트·번역 길이가 바뀌어도
            세 제목이 같은 높이에 선다.
            04에 있던 지표 띠(수강생·평점·소장 기간)는 뺐다 — 04만 키가 커져 02·03 아래에
            180px(390폭) 빈자리가 생겼다. 다시 넣으면 그 빈자리도 되돌아온다.
            정적 배치에서는 `display: contents`라 문구가 그대로 세로로 쌓인다(`landing.css`).
          */}
          <div className="landing-scrub__beats">
            {/* 02~03 — 공정 해설. 피핑·마감 구간에 맞춰 교차한다. */}
            {beats.map((beat, i) => (
              <div
                key={beat.title}
                ref={setBeatRef(i + 1)}
                className="landing-scrub__beat landing-scrub__beat--bottom"
              >
                <p className="font-landing text-2xl sm:text-3xl lg:text-4xl leading-[1.2] text-brown break-keep">
                  <span className="block">{beat.title}</span>
                  <span className="block italic text-gold-deep">{beat.emphasis}</span>
                </p>
                <p className="mt-4 max-w-sm text-sm leading-relaxed text-brown-medium font-light break-keep">
                  {beat.body}
                </p>
              </div>
            ))}

            {/* 04 — 완성. 셰프 소개로 전환을 받는다. 검색·1차 CTA는 상시 액션 레이어에 있다. */}
            <div
              ref={setBeatRef(FINALE)}
              className="landing-scrub__beat landing-scrub__beat--finale"
              inert={active && !finaleReady}
            >
              <p className="font-landing text-2xl sm:text-3xl lg:text-4xl leading-[1.2] text-brown break-keep">
                <span className="block">{t('finaleTitle')}</span>
                <span className="block italic text-gold-deep">{t('finaleEmphasis')}</span>
              </p>

              {/* 검색과 `ctaEnter`는 상시 액션 레이어로 올라갔다. 여기 남은 보조 CTA 하나만
                  inert가 가리므로, 투명한 동안 Tab 포커스가 빨려 들어가지 않는다. */}
              <div className="mt-6">
                <Link
                  href="/about"
                  className="inline-flex items-center justify-center min-h-[44px] px-7 border border-gold-deep/60 text-gold-deep text-sm font-semibold hover:border-gold-deep hover:bg-gold-deep/10 landing-cta cursor-pointer"
                >
                  {t('ctaChef')}
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* 진행 인디케이터 — 스크롤바를 시각적으로 되풀이할 뿐이라 장식으로 둔다. */}
        {active && (
          <div
            aria-hidden
            className="pointer-events-none absolute right-4 sm:right-6 top-1/2 hidden h-32 w-px -translate-y-1/2 bg-brown/15 sm:block"
          >
            <div ref={meterRef} className="h-full w-px origin-top scale-y-0 bg-gold-deep" />
          </div>
        )}

        {debug && (
          <p className="pointer-events-none absolute left-2 right-2 top-2 z-50 bg-brown/90 px-2 py-1 font-mono text-[10px] leading-snug text-cream break-all">
            {debug}
          </p>
        )}

        {/* 스크롤 힌트 — 시작 부근에서만. */}
        {active && (
          <p
            ref={hintRef}
            aria-hidden
            className="landing-scrub__hint pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 text-xs text-brown-medium"
          >
            {t('scrollHint')}
          </p>
        )}
      </div>
    </section>
  );
}
