'use client';

import { cn } from '@/lib/cn';
import type { Tone } from '@/lib/course-page/schema';
import { TONE_STYLES } from '@/lib/course-page/tones';
import type { SectionView } from '@/lib/course-page/view';
import { ChevronDown, ImagePlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';

/**
 * 강사가 구성한 상세페이지 섹션 렌더러 — 수강생 상세와 운영자 편집기 미리보기가 공유한다.
 *
 * 디자인은 전부 여기서 정한다. 섹션 데이터에는 톤·배치 이름만 있고, 서체·색·여백은
 * 이 컴포넌트와 lib/course-page/tones가 책임진다.
 *
 * 반응형은 뷰포트가 아니라 **컨테이너** 폭(`@container`, `@md:`)으로 건다. 편집기 미리보기를
 * 모바일 폭으로 좁혔을 때도 실제 휴대폰 화면처럼 접혀야 하기 때문이다.
 *
 * hero·curriculum처럼 사이트가 채우는 섹션은 `renderAuto`가 그린다(가격·차시는 이미
 * DetailScreen이 가진 데이터라 여기로 끌어오지 않는다).
 */
interface Props {
  sections: SectionView[];
  renderAuto: (type: 'hero' | 'curriculum', tone: Tone) => ReactNode;
  /** 편집기 미리보기에서 예시 내용에 붙이는 표시. 수강생 화면은 넘기지 않는다. */
  sampleLabel?: string;
  /** 갤러리 예시의 표시 — 고칠 입력란이 없어 문구가 다르다. */
  photoSampleLabel?: string;
}

export default function CoursePageSections({
  sections,
  renderAuto,
  sampleLabel,
  photoSampleLabel,
}: Props) {
  return (
    <div className="@container space-y-6">
      {sections.map((s) => {
        if (s.type === 'hero' || s.type === 'curriculum') {
          return <div key={s.type}>{renderAuto(s.type, s.tone)}</div>;
        }
        const badge = s.type === 'gallery' ? photoSampleLabel : sampleLabel;
        return (
          <SectionFrame key={s.type} tone={s.tone}>
            {s.sample && badge && <SampleBadge label={badge} />}
            {s.type === 'gallery' && <Gallery section={s} />}
            {s.type === 'skills' && <Skills section={s} />}
            {s.type === 'audience' && <Audience section={s} />}
            {s.type === 'materials' && <Materials section={s} sampleLabel={sampleLabel} />}
            {s.type === 'faq' && <Faq section={s} />}
          </SectionFrame>
        );
      })}
    </div>
  );
}

/** 톤이 정하는 섹션 바탕. 자동 섹션(hero·curriculum)도 같은 틀을 쓴다. */
export function SectionFrame({
  tone,
  className,
  id,
  children,
}: {
  tone: Tone;
  className?: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      // 앵커로 왔을 때 헤더와 섹션 바로가기(약 3rem) 두 막대 아래에서 시작한다.
      className={cn(
        'rounded-2xl p-4 @md:p-8 scroll-mt-[calc(var(--site-header-h)+4rem)]',
        TONE_STYLES[tone].section,
        className,
      )}
    >
      {children}
    </section>
  );
}

function SampleBadge({ label }: { label: string }) {
  return (
    <p className="mb-3 inline-block rounded-full border border-dashed border-current px-2.5 py-0.5 text-[11px] font-bold opacity-70">
      {label}
    </p>
  );
}

/** 아직 올리지 않은 사진 자리(편집기 미리보기 전용). */
function PhotoPlaceholder({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'grid place-items-center rounded-xl border-2 border-dashed border-current opacity-40',
        className,
      )}
    >
      <ImagePlus size={28} />
    </div>
  );
}

function Heading({
  tone,
  eyebrow,
  children,
}: { tone: Tone; eyebrow?: string; children: ReactNode }) {
  return (
    <header className="mb-5 space-y-1">
      {eyebrow && (
        <span className={cn('block text-xs font-bold tracking-wide', TONE_STYLES[tone].accent)}>
          {eyebrow}
        </span>
      )}
      <h2 className="font-serif text-xl @md:text-2xl font-bold break-keep">{children}</h2>
    </header>
  );
}

type Of<T extends SectionView['type']> = Extract<SectionView, { type: T }>;

function Gallery({ section }: { section: Of<'gallery'> }) {
  const t = useTranslations('detail.sections');
  const tone = TONE_STYLES[section.tone];
  const photos = section.variant === 'single' ? section.photos.slice(0, 1) : section.photos;
  return (
    <>
      <Heading tone={section.tone} eyebrow={t('galleryEyebrow')}>
        {t('galleryTitle')}
      </Heading>
      <ul
        className={cn(
          section.variant === 'scroll'
            ? 'flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2'
            : section.variant === 'two'
              ? 'grid grid-cols-1 @md:grid-cols-2 gap-3'
              : 'grid grid-cols-1 gap-3',
        )}
      >
        {photos.map((p, i) => (
          <li
            key={`${i}-${p.url}`}
            className={cn(
              section.variant === 'scroll' && 'shrink-0 basis-[78%] @md:basis-[46%] snap-start',
            )}
          >
            <figure className="space-y-2">
              {p.url ? (
                <img
                  src={p.url}
                  alt={p.alt}
                  loading="lazy"
                  className="w-full aspect-[4/3] object-cover rounded-xl"
                />
              ) : (
                <PhotoPlaceholder className="w-full aspect-[4/3]" />
              )}
              {p.caption && (
                <figcaption className={cn('text-xs break-keep', tone.sub)}>{p.caption}</figcaption>
              )}
            </figure>
          </li>
        ))}
      </ul>
    </>
  );
}

function Skills({ section }: { section: Of<'skills'> }) {
  const t = useTranslations('detail.sections');
  const tone = TONE_STYLES[section.tone];
  const showPhoto =
    section.variant !== 'list' && (!!section.photoUrl || !!section.photoPlaceholder);
  return (
    <>
      <Heading tone={section.tone} eyebrow={t('skillsEyebrow')}>
        {t('skillsTitle')}
      </Heading>
      <div
        className={cn(
          'flex flex-col gap-6',
          showPhoto && (section.variant === 'right' ? '@md:flex-row-reverse' : '@md:flex-row'),
        )}
      >
        {showPhoto && section.photoUrl && (
          <img
            src={section.photoUrl}
            alt=""
            loading="lazy"
            className="w-full @md:w-2/5 aspect-[4/3] @md:aspect-auto object-cover rounded-xl"
          />
        )}
        {showPhoto && !section.photoUrl && (
          <PhotoPlaceholder className="w-full @md:w-2/5 aspect-[4/3] @md:aspect-auto" />
        )}
        <ol className="flex-1 space-y-4">
          {section.items.map((item, i) => (
            <li key={`${i}-${item.name}`} className="flex gap-3">
              <span
                className={cn('font-serif text-lg font-bold leading-6 w-7 shrink-0', tone.accent)}
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <div className="space-y-1">
                <p className="text-sm font-bold break-keep">{item.name}</p>
                {[item.desc, ...(item.moreDescs ?? [])].filter(Boolean).map((line, j) => (
                  <p
                    // 같은 문구가 반복될 수 있어 위치를 함께 쓴다.
                    key={`${j}-${line}`}
                    className={cn('text-xs leading-relaxed break-keep', tone.sub)}
                  >
                    {line}
                  </p>
                ))}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

function Audience({ section }: { section: Of<'audience'> }) {
  const t = useTranslations('detail.sections');
  const tone = TONE_STYLES[section.tone];
  return (
    <>
      <Heading tone={section.tone} eyebrow={t('audienceEyebrow')}>
        {t('audienceTitle')}
      </Heading>
      {section.variant === 'cards' ? (
        <ul className="grid grid-cols-1 @md:grid-cols-2 gap-3">
          {section.items.map((item, i) => (
            <li
              // 같은 문구가 반복될 수 있다(번역이 겹치는 경우 포함) — 문구만으로는 키가 겹친다.
              key={`${i}-${item}`}
              className={cn('rounded-xl p-4 text-sm leading-relaxed break-keep', tone.card)}
            >
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-2 text-sm leading-relaxed">
          {section.items.map((item, i) => (
            <li key={`${i}-${item}`} className="flex gap-2 break-keep">
              <span aria-hidden className={tone.accent}>
                —
              </span>
              {item}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Materials({ section, sampleLabel }: { section: Of<'materials'>; sampleLabel?: string }) {
  const t = useTranslations('detail.sections');
  const tone = TONE_STYLES[section.tone];
  const groups = [
    { key: 'required', label: t('materialsRequired'), items: section.required },
    { key: 'optional', label: t('materialsOptional'), items: section.optional },
  ].filter((g) => g.items.length > 0) as Array<{
    key: 'required' | 'optional';
    label: string;
    items: string[];
  }>;
  return (
    <>
      <Heading tone={section.tone} eyebrow={t('materialsEyebrow')}>
        {t('materialsTitle')}
      </Heading>
      <div
        className={cn(
          'grid grid-cols-1 gap-5',
          section.variant === 'two' && groups.length > 1 && '@md:grid-cols-2',
        )}
      >
        {groups.map((g) => (
          <div key={g.key} className="space-y-2">
            <h3 className={cn('text-xs font-bold', tone.accent)}>{g.label}</h3>
            {/* 두 묶음이 모두 예시면 섹션 표시 하나로 충분하다. */}
            {!section.sample && sampleLabel && section.sampleGroups?.includes(g.key) && (
              <SampleBadge label={sampleLabel} />
            )}
            <ul className="space-y-1.5 text-sm leading-relaxed">
              {g.items.map((item, i) => (
                <li key={`${i}-${item}`} className="break-keep">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

function Faq({ section }: { section: Of<'faq'> }) {
  const t = useTranslations('detail.sections');
  const tone = TONE_STYLES[section.tone];
  const [open, setOpen] = useState<number | null>(null);
  const idPrefix = useId();
  return (
    <>
      <Heading tone={section.tone} eyebrow={t('faqEyebrow')}>
        {t('faqTitle')}
      </Heading>
      <ul className="space-y-2">
        {section.items.map((item, i) => {
          const key = `${i}-${item.q}`;
          if (section.variant === 'plain') {
            return (
              <li key={key} className={cn('rounded-xl p-4 space-y-1.5', tone.card)}>
                <p className="text-sm font-bold break-keep">{item.q}</p>
                <p
                  className={cn('text-xs leading-relaxed break-keep whitespace-pre-line', tone.sub)}
                >
                  {item.a}
                </p>
              </li>
            );
          }
          const isOpen = open === i;
          const panelId = `${idPrefix}-faq-${i}`;
          return (
            <li key={key} className={cn('rounded-xl overflow-hidden', tone.card)}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : i)}
                aria-expanded={isOpen}
                aria-controls={panelId}
                className="w-full min-h-11 text-left px-4 py-3 flex justify-between items-center gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span className="text-sm font-bold break-keep">{item.q}</span>
                <ChevronDown
                  size={16}
                  aria-hidden
                  className={cn(
                    'shrink-0 transition-transform',
                    tone.accent,
                    isOpen && 'rotate-180',
                  )}
                />
              </button>
              {isOpen && (
                <p
                  id={panelId}
                  className={cn(
                    'px-4 pb-4 text-xs leading-relaxed break-keep whitespace-pre-line',
                    tone.sub,
                  )}
                >
                  {item.a}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
