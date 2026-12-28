'use client';

import CoursePageSections, { SectionFrame } from '@/components/course-page/CoursePageSections';
import { readError } from '@/lib/api/read-error';
import { cn } from '@/lib/cn';
import { SECTION_LABELS, variantLabel } from '@/lib/course-page/labels';
import { moveItem } from '@/lib/course-page/reorder';
import {
  type SampleRows,
  editedText,
  faqTexts,
  fieldMemory,
  gallerySampleCaptions,
  listTexts,
  orSample,
  removeAt,
  sampleRows,
  sampleText,
  skillTexts,
  toPreviewViews,
} from '@/lib/course-page/sample';
import {
  AUTO_SECTION_TYPES,
  type CoursePage,
  type I18nText,
  LIMITS,
  type PageSection,
  type SectionOf,
  type SectionType,
  TONES,
  type Tone,
  VARIANTS,
} from '@/lib/course-page/schema';
import { TONE_LABELS, TONE_STYLES } from '@/lib/course-page/tones';
import { hasContent } from '@/lib/course-page/view';
import { COURSE_IMAGE_MAX_BYTES, COURSE_IMAGE_MAX_LABEL } from '@/lib/storage/course-image';
import { ArrowDown, ArrowUp, Eye, EyeOff, ImagePlus, Plus, Trash2 } from 'lucide-react';
import {
  type ChangeEvent,
  type FocusEvent,
  type MouseEvent,
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

/**
 * 상세페이지 섹션 편집기 — 왼쪽은 섹션 목록과 선택한 섹션의 설정, 오른쪽은 수강생 화면
 * 미리보기다. 미리보기는 공개 화면과 **같은 렌더러**(CoursePageSections)를 쓴다.
 *
 * 강사가 고르는 디자인은 배경 톤과 배치뿐이다. 서체·색·여백은 사이트가 정한다.
 * 내용은 한국어만 입력한다 — 영문 콘텐츠는 별건(DC-108)이며, 기존 en 값은 보존한다.
 *
 * 상태는 상위(CourseEditor)가 쥔다 — 자동저장과 게시 버튼이 같은 값을 봐야 하기 때문이다.
 */

const INPUT =
  'w-full px-3 py-2 border border-brown-light rounded-lg text-sm bg-white text-brown ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const LABEL = 'block text-[11px] font-bold text-brown-medium mb-1';
const PILL =
  'min-h-11 px-3 rounded-lg border-2 bg-white text-xs font-bold text-brown cursor-pointer ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const ICON_BTN =
  'w-9 h-9 grid place-items-center rounded-lg border border-brown-light bg-white text-brown-medium ' +
  'hover:border-terracotta hover:text-terracotta-deep disabled:opacity-30 disabled:hover:border-brown-light ' +
  'disabled:hover:text-brown-medium cursor-pointer disabled:cursor-not-allowed';

const ITEM_ROW = 'flex gap-2 items-start rounded-xl border border-brown-light p-2.5';

const isAuto = (type: SectionType) => (AUTO_SECTION_TYPES as readonly string[]).includes(type);

/** ko만 고치고 en은 보존한다. */
const setKo = (t: I18nText, ko: string): I18nText => editedText({ ...t, ko });
const emptyText = (): I18nText => editedText({ ko: '' });
const filled = (t: I18nText) => t.ko.trim() !== '';
type SkillItem = SectionOf<'skills'>['items'][number];
type FaqItem = SectionOf<'faq'>['items'][number];

/**
 * 예시를 보일 수 있는 입력란. 예시는 실제 값처럼 보여 일부만 고칠 수 있고, 포커스하면 전체
 * 선택돼 바로 덮어쓸 수 있다. 예시 여부가 바뀌어도 DOM은 그대로라 한글 조합이 끊기지 않는다.
 */
function SampleField({
  text,
  onText,
  rows,
  ...props
}: {
  text: I18nText;
  onText: (next: I18nText) => void;
  /** 주면 textarea. */
  rows?: number;
  maxLength: number;
  placeholder?: string;
  'aria-label': string;
}) {
  const sample = sampleText(text);
  const badgeId = useId();
  const [memory] = useState(fieldMemory);
  if (sample) memory.see(sample);
  const field = {
    ...props,
    value: sample ?? text.ko,
    'aria-describedby': sample ? badgeId : undefined,
    className: cn(INPUT, sample && 'pr-12 border-dashed bg-cream text-brown-medium'),
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { inputType } = e.nativeEvent as InputEvent;
      const fromHistory = inputType === 'historyUndo' || inputType === 'historyRedo';
      onText(memory.input(text, e.target.value, fromHistory));
    },
    onFocus: (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (sample) e.currentTarget.select();
    },
    // 첫 클릭의 mouseup이 전체 선택을 풀지 않게 한다. 다시 누르면 커서를 놓을 수 있다.
    onMouseDown: (e: MouseEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (sample && document.activeElement !== e.currentTarget) {
        e.preventDefault();
        e.currentTarget.focus();
      }
    },
  };
  return (
    <div className="relative flex-1 min-w-0">
      {rows ? <textarea rows={rows} {...field} /> : <input {...field} />}
      {sample && (
        <span
          id={badgeId}
          className="pointer-events-none absolute right-2 top-2 text-[11px] font-bold text-brown-medium"
        >
          예시
        </span>
      )}
    </div>
  );
}

/** 짝이 맞아야 수강생 화면에 나오는 행의 안내. */
function PairNotice({ children }: { children: string }) {
  return <p className="text-[11px] font-semibold text-terracotta-deep">{children}</p>;
}

/** 아직 올리지 않은 사진 자리(저장되지 않는다). */
function PhotoSlot() {
  return (
    <span className="w-24 aspect-[4/3] shrink-0 grid place-items-center rounded-lg border border-dashed border-brown-light bg-cream text-brown-medium">
      <ImagePlus size={16} aria-hidden />
    </span>
  );
}

interface Props {
  courseId: string;
  page: CoursePage;
  /** 함수형 갱신 — 사진 업로드처럼 기다리는 사이에 다른 편집이 끼어도 덮어쓰지 않는다. */
  onChange: (update: (page: CoursePage) => CoursePage) => void;
  /** 미리보기의 자동 섹션 자리 표시에 쓴다. */
  lessonCount: number;
  /** 진행 중인 사진 업로드 수가 바뀔 때 — 편집기가 업로드 중 게시·미리보기를 막는 데 쓴다. */
  onUploadsChange?: (pending: number) => void;
}

/**
 * 진행 중인 사진 업로드 수를 편집기까지 올려 보내는 통로. 사진 URL은 업로드가 끝나야 초안에
 * 들어가므로, 그 전에 게시하면 사진이 빠진 초안이 게시된다.
 */
const UploadTracker = createContext<(delta: 1 | -1) => void>(() => {});

/** 사진을 올리는 섹션. */
type UploadSection = 'gallery' | 'skills';

/**
 * 섹션별 업로드 오류 — 리마운트 경계(이 편집기) 위에 둔다. 필드 컴포넌트에 두면 올리는 도중
 * 다른 섹션으로 옮겼을 때 실패가 언마운트된 상태에 기록돼, 돌아와도 안내가 없고 사진만 빠진다.
 */
const UploadErrors = createContext<{
  errors: Partial<Record<UploadSection, string>>;
  setError: (section: UploadSection, message: string | null) => void;
}>({ errors: {}, setError: () => {} });

export default function PageSectionsEditor({
  courseId,
  page,
  onChange,
  lessonCount,
  onUploadsChange,
}: Props) {
  const pendingUploads = useRef(0);
  const trackUpload = useCallback(
    (delta: 1 | -1) => {
      pendingUploads.current += delta;
      onUploadsChange?.(pendingUploads.current);
    },
    [onUploadsChange],
  );
  // 기술 섹션 사진의 마지막 조작 번호. 섹션을 바꾸면 SkillsFields가 다시 마운트돼 busy가 풀리므로
  // 업로드가 겹칠 수 있다 — 리마운트 경계 위에 두고, 더 새 조작(다른 업로드·사진 빼기)이 있으면
  // 늦게 끝난 옛 업로드 결과를 버린다.
  const skillsPhotoOp = useRef(0);
  // 갤러리에 올리는 중인 사진 수 — 같은 이유로 리마운트 경계 위에 둔다. 섹션을 바꿨다 돌아오면
  // GalleryFields의 busy가 풀려 남은 자리를 다시 내주고, 두 업로드가 모두 끝나면 늦은 쪽이
  // 상한에서 잘려 말없이 사라진다. 업로드를 시작하기 전에 이 수만큼 자리를 잡아 둔다.
  const galleryPendingRef = useRef(0);
  const [galleryPending, setGalleryPending] = useState(0);
  const reserveGallery = useCallback((delta: number) => {
    galleryPendingRef.current += delta;
    setGalleryPending(galleryPendingRef.current);
  }, []);
  const [uploadErrors, setUploadErrors] = useState<Partial<Record<UploadSection, string>>>({});
  const setUploadError = useCallback((section: UploadSection, message: string | null) => {
    setUploadErrors((prev) => {
      const next = { ...prev };
      if (message) next[section] = message;
      else delete next[section];
      return next;
    });
  }, []);
  const uploadErrorContext = useMemo(
    () => ({ errors: uploadErrors, setError: setUploadError }),
    [uploadErrors, setUploadError],
  );
  // 섹션을 바꿔도 어느 칸이 예시인지 남도록 편집기 최상위에서 한 번만 만든다.
  const [samples] = useState(sampleRows);
  const [selected, setSelected] = useState<SectionType>('gallery');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');

  const sections = page.sections;
  const current = sections.find((s) => s.type === selected) ?? sections[0];

  const replaceSections = (fn: (sections: PageSection[]) => PageSection[]) =>
    onChange((p) => ({ ...p, sections: fn(p.sections) }));
  const patch = <T extends SectionType>(type: T, fn: (s: SectionOf<T>) => SectionOf<T>) =>
    replaceSections((ss) => ss.map((s) => (s.type === type ? fn(s as SectionOf<T>) : s)));

  const move = (type: SectionType, delta: number) =>
    replaceSections((ss) => {
      const index = ss.findIndex((s) => s.type === type);
      const target = index + delta;
      // 0번은 대표 요약 고정 자리다(스키마 규칙과 같다).
      if (index < 1 || target < 1 || target >= ss.length) return ss;
      const next = ss.slice();
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  return (
    <UploadTracker.Provider value={trackUpload}>
      <UploadErrors.Provider value={uploadErrorContext}>
        <div className="flex flex-wrap gap-6 items-start">
          <div className="flex-[1_1_380px] min-w-0 space-y-4">
            <ol className="space-y-1.5" aria-label="상세페이지 섹션 순서">
              {sections.map((s, i) => {
                const on = s.type === current.type;
                const empty = !s.hidden && !hasContent(s);
                return (
                  <li
                    key={s.type}
                    className={cn(
                      'flex items-center gap-1.5 rounded-xl border p-1.5 bg-white',
                      on ? 'border-terracotta' : 'border-brown-light',
                      s.hidden && 'opacity-60',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelected(s.type)}
                      aria-current={on ? 'true' : undefined}
                      className="flex-1 min-w-0 min-h-11 flex items-center gap-3 px-2 text-left rounded-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <span className="w-6 text-xs text-brown-medium tabular-nums">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span className="flex-1 text-sm font-bold text-brown truncate">
                        {SECTION_LABELS[s.type]}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-bold px-2 py-0.5 rounded-full',
                          s.hidden
                            ? 'bg-brown-light text-brown-medium'
                            : empty
                              ? 'bg-terracotta/10 text-terracotta-deep'
                              : isAuto(s.type)
                                ? 'bg-brown-light text-brown-medium'
                                : TONE_STYLES[s.tone].section,
                        )}
                      >
                        {s.hidden
                          ? '숨김'
                          : empty
                            ? '비어 있음'
                            : isAuto(s.type)
                              ? '자동'
                              : TONE_LABELS[s.tone]}
                      </span>
                      {uploadErrors[s.type as UploadSection] && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-terracotta/10 text-terracotta-deep">
                          업로드 실패
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className={ICON_BTN}
                      aria-label={`${SECTION_LABELS[s.type]} 위로 이동`}
                      disabled={i <= 1}
                      onClick={() => move(s.type, -1)}
                    >
                      <ArrowUp size={14} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className={ICON_BTN}
                      aria-label={`${SECTION_LABELS[s.type]} 아래로 이동`}
                      disabled={i === 0 || i === sections.length - 1}
                      onClick={() => move(s.type, 1)}
                    >
                      <ArrowDown size={14} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className={ICON_BTN}
                      aria-label={
                        s.hidden
                          ? `${SECTION_LABELS[s.type]} 보이기`
                          : `${SECTION_LABELS[s.type]} 숨기기`
                      }
                      aria-pressed={s.hidden}
                      disabled={isAuto(s.type)}
                      onClick={() =>
                        replaceSections((ss) =>
                          ss.map((x) => (x.type === s.type ? { ...x, hidden: !x.hidden } : x)),
                        )
                      }
                    >
                      {s.hidden ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ol>

            <SectionSettings
              courseId={courseId}
              section={current}
              onTone={(tone) =>
                replaceSections((ss) =>
                  ss.map((x) => (x.type === current.type ? { ...x, tone } : x)),
                )
              }
              patch={patch}
              samples={samples}
              skillsPhotoOp={skillsPhotoOp}
              gallery={{
                pending: galleryPending,
                pendingRef: galleryPendingRef,
                reserve: reserveGallery,
              }}
            />
          </div>

          <section
            aria-labelledby="page-preview-heading"
            className="flex-[1_1_360px] min-w-0 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="page-preview-heading" className="text-sm font-bold text-brown">
                수강생 화면 미리보기
              </h3>
              <fieldset className="flex gap-1 p-1 rounded-lg bg-brown-light/60">
                <legend className="sr-only">미리보기 화면 폭</legend>
                {(['desktop', 'mobile'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={device === d}
                    onClick={() => setDevice(d)}
                    className={cn(
                      'min-h-9 px-3 rounded-md text-xs font-bold text-brown cursor-pointer',
                      device === d ? 'bg-white shadow-sm' : 'bg-transparent',
                    )}
                  >
                    {d === 'desktop' ? '데스크톱' : '모바일'}
                  </button>
                ))}
              </fieldset>
            </div>
            <div
              className={cn(
                'mx-auto max-h-[80vh] overflow-y-auto rounded-2xl border border-brown-light bg-cream p-3',
                device === 'mobile' ? 'w-[375px] max-w-full' : 'w-full',
              )}
            >
              <CoursePageSections
                sections={toPreviewViews(page, samples)}
                sampleLabel="예시 — 입력란에서 수정하면 반영됩니다"
                photoSampleLabel="예시 — 사진을 올리면 바뀝니다"
                renderAuto={(type, tone) => (
                  <SectionFrame tone={tone}>
                    <p className={cn('text-xs font-bold mb-1', TONE_STYLES[tone].accent)}>
                      사이트가 자동으로 채웁니다
                    </p>
                    <p className="font-serif text-lg font-bold">
                      {type === 'hero'
                        ? '커버 · 제목 · 강사 · 가격'
                        : `커리큘럼 · 차시 ${lessonCount}개`}
                    </p>
                    <p className={cn('text-xs mt-1', TONE_STYLES[tone].sub)}>
                      {type === 'hero'
                        ? '기본정보·가격 메뉴의 내용이 들어갑니다.'
                        : '커리큘럼 메뉴의 챕터·차시가 들어갑니다.'}
                    </p>
                  </SectionFrame>
                )}
              />
            </div>
            <p className="text-[11px] text-brown-medium leading-relaxed">
              예시는 입력란에서 수정한 내용만 저장됩니다. 수정하지 않으면 ‘비어 있음’으로 남고
              수강생 화면에 나오지 않습니다. 수정 내용은 초안에 자동 저장되고, 상단의 게시 버튼을
              눌러야 수강생 화면에 반영됩니다.
            </p>
          </section>
        </div>
      </UploadErrors.Provider>
    </UploadTracker.Provider>
  );
}

// ---------------------------------------------------------------------------

/** 갤러리에 올리는 중인 사진 자리(리마운트 경계 위에서 센다). */
type GalleryReservation = {
  pending: number;
  pendingRef: { current: number };
  reserve: (delta: number) => void;
};

function SectionSettings({
  courseId,
  section,
  onTone,
  patch,
  samples,
  skillsPhotoOp,
  gallery,
}: {
  courseId: string;
  section: PageSection;
  onTone: (tone: Tone) => void;
  patch: <T extends SectionType>(type: T, fn: (s: SectionOf<T>) => SectionOf<T>) => void;
  samples: SampleRows;
  skillsPhotoOp: { current: number };
  gallery: GalleryReservation;
}) {
  const variants: readonly string[] =
    section.type in VARIANTS ? VARIANTS[section.type as keyof typeof VARIANTS] : [];

  return (
    <div className="rounded-2xl border border-brown-light bg-white p-5 space-y-5">
      <div>
        <span className="text-[11px] font-bold text-gold-deep">선택한 섹션</span>
        <h3 className="font-serif text-lg font-bold text-brown">{SECTION_LABELS[section.type]}</h3>
      </div>

      {isAuto(section.type) && (
        <p className="rounded-lg bg-cream px-3 py-2.5 text-xs leading-relaxed text-brown-medium">
          이 섹션의 내용은 사이트가 자동으로 채웁니다.{' '}
          {section.type === 'hero'
            ? '커버·제목·소개·가격은 기본정보와 가격 메뉴에서 고칩니다. 대표 요약은 맨 위에 고정됩니다.'
            : '챕터와 차시는 커리큘럼 메뉴에서 고칩니다.'}{' '}
          배경 톤만 고를 수 있습니다.
        </p>
      )}

      <fieldset className="space-y-2">
        <legend className="text-xs font-bold text-brown mb-2">배경 톤</legend>
        <div className="flex flex-wrap gap-2">
          {TONES.map((tone) => (
            <button
              key={tone}
              type="button"
              aria-pressed={section.tone === tone}
              onClick={() => onTone(tone)}
              className={cn(
                PILL,
                'inline-flex items-center gap-2',
                section.tone === tone ? 'border-terracotta' : 'border-brown-light',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'w-4 h-4 rounded border border-brown-light',
                  TONE_STYLES[tone].section,
                )}
              />
              {TONE_LABELS[tone]}
            </button>
          ))}
        </div>
      </fieldset>

      {variants.length > 0 && 'variant' in section && (
        <fieldset className="space-y-2">
          <legend className="text-xs font-bold text-brown mb-2">배치</legend>
          <div className="flex flex-wrap gap-2">
            {variants.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={section.variant === v}
                onClick={() => patch(section.type, (s) => ({ ...s, variant: v }) as typeof s)}
                className={cn(
                  PILL,
                  section.variant === v ? 'border-terracotta' : 'border-brown-light',
                )}
              >
                {variantLabel(section.type, v)}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {section.type === 'gallery' && (
        <GalleryFields
          courseId={courseId}
          section={section}
          patch={patch}
          pending={gallery.pending}
          pendingRef={gallery.pendingRef}
          reserve={gallery.reserve}
        />
      )}
      {section.type === 'skills' && (
        <SkillsFields
          courseId={courseId}
          section={section}
          patch={patch}
          photoOp={skillsPhotoOp}
          sample={samples.skills}
        />
      )}
      {section.type === 'audience' && (
        <TextList
          label="추천 대상"
          hint={`한 항목에 ${LIMITS.audienceItem}자 이내, 최대 ${LIMITS.audience}개`}
          items={section.items}
          sample={samples.audience}
          max={LIMITS.audience}
          maxLength={LIMITS.audienceItem}
          placeholder="예: 페이스트리 결이 늘 무너졌던 분"
          onChange={(items) => patch('audience', (s) => ({ ...s, items }))}
        />
      )}
      {section.type === 'materials' && (
        <>
          <TextList
            label="꼭 필요한 재료 · 도구"
            hint={`한 항목에 ${LIMITS.materialItem}자 이내`}
            items={section.required}
            sample={samples.required}
            max={LIMITS.materials}
            maxLength={LIMITS.materialItem}
            placeholder="예: 무염버터 450g"
            onChange={(required) => patch('materials', (s) => ({ ...s, required }))}
          />
          <TextList
            label="있으면 좋은 것"
            items={section.optional}
            sample={samples.optional}
            max={LIMITS.materials}
            maxLength={LIMITS.materialItem}
            placeholder="예: 밀대 가이드"
            onChange={(optional) => patch('materials', (s) => ({ ...s, optional }))}
          />
        </>
      )}
      {section.type === 'faq' && <FaqFields section={section} patch={patch} sample={samples.faq} />}

      <p className="rounded-lg bg-cream px-3 py-2.5 text-[11px] leading-relaxed text-brown-medium">
        서체 · 색상 · 여백은 사이트 디자인이 정합니다. 어두운 톤을 고르면 강조색이 자동으로 밝은
        골드로 바뀌어 글자가 잘 보입니다.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------

/** 섹션 사진 업로드 — 버킷 pages/ 아래에 올리고 URL을 돌려준다. */
function usePhotoUpload(courseId: string, section: UploadSection) {
  const track = useContext(UploadTracker);
  const [busy, setBusy] = useState(false);
  const errors = useContext(UploadErrors);
  const error = errors.errors[section] ?? null;
  const setError = (message: string | null) => errors.setError(section, message);

  const upload = async (file: File): Promise<string | null> => {
    // 운영(Vercel)에서는 한도를 넘는 본문이 라우트에 닿기 전에 잘린다 — 보내기 전에 거른다.
    if (file.size > COURSE_IMAGE_MAX_BYTES) {
      setError(`${file.name}: 이미지는 ${COURSE_IMAGE_MAX_LABEL} 이하만 가능합니다.`);
      return null;
    }
    setBusy(true);
    setError(null);
    track(1);
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/page/images`, {
        method: 'POST',
        body: form,
      });
      if (!res.ok) {
        setError(`${file.name}: ${await readError(res)}`);
        return null;
      }
      return ((await res.json()) as { url: string }).url;
    } catch {
      setError(`${file.name}: 사진을 업로드하지 못했습니다. 네트워크 상태를 확인해 주세요.`);
      return null;
    } finally {
      setBusy(false);
      // 호출부가 돌려받은 URL을 초안에 넣은(그리고 렌더된) 뒤에 집계를 내린다 — 바로 내리면
      // 버튼이 풀린 순간과 사진이 초안에 들어간 순간 사이에 게시가 끼어들 수 있다. 여러 장을
      // 연달아 올리면 다음 업로드가 이 타이머보다 먼저 집계를 올려 중간에 0이 되지 않는다.
      setTimeout(() => track(-1), 0);
    }
  };

  return { busy, error, setError, upload };
}

function PhotoPicker({
  busy,
  label,
  multiple = false,
  onFiles,
}: {
  busy: boolean;
  label: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border-2 border-dashed border-brown-light bg-cream/40 text-xs font-bold text-brown-medium hover:border-terracotta disabled:opacity-50 cursor-pointer"
      >
        <ImagePlus size={14} aria-hidden /> {busy ? '업로드 중…' : label}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
}

function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-lg border border-terracotta/30 bg-terracotta/10 px-3 py-2 text-xs font-semibold text-terracotta-deep"
    >
      {message}
    </p>
  );
}

function GalleryFields({
  courseId,
  section,
  patch,
  pending,
  pendingRef,
  reserve,
}: {
  courseId: string;
  section: SectionOf<'gallery'>;
  patch: <T extends SectionType>(type: T, fn: (s: SectionOf<T>) => SectionOf<T>) => void;
  /** 올리는 중인 사진 수(섹션을 바꿔도 남는다) — 남은 자리에서 뺀다. */
  pending: number;
  pendingRef: { current: number };
  reserve: (delta: number) => void;
}) {
  const { busy, error, setError, upload } = usePhotoUpload(courseId, 'gallery');
  const remaining = LIMITS.photos - section.photos.length - pending;

  const addFiles = async (files: File[]) => {
    // 렌더 시점 값이 아니라 지금 잡힌 자리로 센다 — 같은 틱에 두 번 골라도 넘치지 않게.
    const free = LIMITS.photos - section.photos.length - pendingRef.current;
    // 남은 자리보다 많이 고르면 아무것도 올리지 않고 알린다 — 앞의 몇 장만 올리고 나머지를
    // 말없이 버리면 다 올라간 것과 구별되지 않는다.
    if (files.length > free) {
      setError(
        free > 0
          ? `사진은 최대 ${LIMITS.photos}장입니다. 남은 자리는 ${free}장인데 ${files.length}장을 골라 올리지 않았습니다 — ${free}장 이하로 다시 골라 주세요.`
          : `사진은 최대 ${LIMITS.photos}장입니다. 올리는 중인 사진이 끝나거나 사진을 뺀 뒤 다시 골라 주세요.`,
      );
      return;
    }
    const take = files;
    if (take.length === 0) return;
    reserve(take.length);
    let held = take.length;
    try {
      for (const file of take) {
        const url = await upload(file);
        if (url) {
          patch('gallery', (s) => ({
            ...s,
            photos: [...s.photos, { url, alt: emptyText(), caption: emptyText() }].slice(
              0,
              LIMITS.photos,
            ),
          }));
        }
        // 사진이 초안에 들어간 같은 틱에 자리를 푼다(한 렌더로 묶인다).
        reserve(-1);
        held -= 1;
        if (!url) break;
      }
    } finally {
      if (held > 0) reserve(-held);
    }
  };

  const setPhoto = (
    i: number,
    fn: (p: SectionOf<'gallery'>['photos'][number]) => SectionOf<'gallery'>['photos'][number],
  ) => patch('gallery', (s) => ({ ...s, photos: s.photos.map((p, j) => (j === i ? fn(p) : p)) }));

  const listId = useId();
  const move = (from: number, to: number) =>
    patch('gallery', (s) => ({ ...s, photos: moveItem(s.photos, from, to) }));

  return (
    <div className="space-y-3">
      <p className={LABEL}>
        완성품 사진 · 가로 4:3 권장 · 최대 {LIMITS.photos}장 · 설명 {LIMITS.photoCaption}자 이내
      </p>
      <InlineError message={error} />
      {section.photos.length === 0 && pending === 0 && (
        <ul className="space-y-3">
          {gallerySampleCaptions(section.variant).map((caption) => (
            <li
              key={caption}
              className="flex items-center gap-3 rounded-xl border border-dashed border-brown-light p-2.5"
            >
              <PhotoSlot />
              <p className="text-xs text-brown-medium">
                <span className="font-bold">예시 · {caption}</span>
                <br />
                사진을 올리면 설명을 입력할 수 있습니다.
              </p>
            </li>
          ))}
        </ul>
      )}
      <ul className="space-y-3" data-move-list={listId}>
        {section.photos.map((p, i) => (
          <li key={p.url} className="flex gap-3 rounded-xl border border-brown-light p-2.5">
            <img
              src={p.url}
              alt=""
              className="w-24 aspect-[4/3] object-cover rounded-lg shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-2">
              <label className="block">
                <span className={LABEL}>사진 설명(화면에 표시)</span>
                <input
                  className={INPUT}
                  value={p.caption.ko}
                  maxLength={LIMITS.photoCaption}
                  onChange={(e) =>
                    setPhoto(i, (x) => ({ ...x, caption: setKo(x.caption, e.target.value) }))
                  }
                />
              </label>
              <label className="block">
                <span className={LABEL}>대체 텍스트(화면을 못 보는 분께 읽어 줌)</span>
                <input
                  className={INPUT}
                  value={p.alt.ko}
                  maxLength={LIMITS.photoAlt}
                  placeholder="예: 세 겹으로 쌓은 바닐라 밀푀유 단면"
                  onChange={(e) =>
                    setPhoto(i, (x) => ({ ...x, alt: setKo(x.alt, e.target.value) }))
                  }
                />
              </label>
            </div>
            <div className="flex flex-col gap-1">
              <MoveButtons
                listId={listId}
                label={`사진 ${i + 1}`}
                index={i}
                count={section.photos.length}
                onMove={move}
              />
              <button
                type="button"
                className={ICON_BTN}
                aria-label={`사진 ${i + 1} 빼기`}
                onClick={() =>
                  patch('gallery', (s) => ({ ...s, photos: s.photos.filter((_, j) => j !== i) }))
                }
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {remaining > 0 && (
        <PhotoPicker busy={busy} label="사진 추가" multiple onFiles={(f) => void addFiles(f)} />
      )}
    </div>
  );
}

function SkillsFields({
  courseId,
  section,
  patch,
  photoOp,
  sample,
}: {
  courseId: string;
  section: SectionOf<'skills'>;
  patch: <T extends SectionType>(type: T, fn: (s: SectionOf<T>) => SectionOf<T>) => void;
  photoOp: { current: number };
  sample: SampleRows['skills'];
}) {
  const { busy, error, upload } = usePhotoUpload(courseId, 'skills');
  const listId = useId();
  type Item = SkillItem;
  const rows = orSample(section.items, sample, skillTexts);
  const update = (fn: (items: Item[]) => Item[]) =>
    patch('skills', (s) => ({ ...s, items: fn(orSample(s.items, sample, skillTexts)) }));
  const setItem = (i: number, fn: (it: Item) => Item) =>
    update((items) => items.map((it, j) => (j === i ? fn(it) : it)));
  const move = (from: number, to: number) => update((items) => moveItem(items, from, to));

  return (
    <div className="space-y-4">
      {section.variant !== 'list' && (
        <div className="space-y-2">
          <p className={LABEL}>곁들일 사진(선택)</p>
          <InlineError message={error} />
          <div className="flex items-center gap-3">
            {!section.photoUrl && <PhotoSlot />}
            {section.photoUrl && (
              <>
                <img
                  src={section.photoUrl}
                  alt=""
                  className="w-24 aspect-[4/3] object-cover rounded-lg"
                />
                <button
                  type="button"
                  className={ICON_BTN}
                  aria-label="사진 빼기"
                  onClick={() => {
                    photoOp.current += 1;
                    patch('skills', (s) => ({ ...s, photoUrl: null }));
                  }}
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </>
            )}
            <PhotoPicker
              busy={busy}
              label={section.photoUrl ? '사진 바꾸기' : '사진 올리기'}
              onFiles={async ([file]) => {
                photoOp.current += 1;
                const op = photoOp.current;
                const url = await upload(file);
                // 그 사이 다른 사진을 골랐거나 뺐다면 이 결과는 낡았다.
                if (url && photoOp.current === op) {
                  patch('skills', (s) => ({ ...s, photoUrl: url }));
                }
              }}
            />
          </div>
        </div>
      )}

      <div className="space-y-2">
        <p className={LABEL}>
          배우는 기술 · 이름 {LIMITS.skillName}자 · 설명 {LIMITS.skillDesc}자 · 최대 {LIMITS.skills}
          개
        </p>
        <ol className="space-y-2" data-move-list={listId}>
          {rows.map((it, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 항목에 고유 id가 없고 순서 자체가 정체성이다.
            <li key={i} className={ITEM_ROW}>
              <div className="flex-1 min-w-0 space-y-2">
                <SampleField
                  aria-label={`기술 ${i + 1} 이름`}
                  text={it.name}
                  maxLength={LIMITS.skillName}
                  placeholder="예: 3절 접기 푀유타주"
                  onText={(name) => setItem(i, (x) => ({ ...x, name }))}
                />
                <SkillDescs
                  index={i}
                  lines={[it.desc, ...(it.moreDescs ?? [])]}
                  onChange={(update) =>
                    setItem(i, (x) => {
                      const [desc = emptyText(), ...moreDescs] = update([
                        x.desc,
                        ...(x.moreDescs ?? []),
                      ]);
                      return moreDescs.length > 0
                        ? { name: x.name, desc, moreDescs }
                        : { name: x.name, desc };
                    })
                  }
                />
                {!filled(it.name) && [it.desc, ...(it.moreDescs ?? [])].some(filled) && (
                  <PairNotice>이름을 입력해야 한국어 화면에 나옵니다.</PairNotice>
                )}
              </div>
              <div className="flex flex-col gap-1">
                <MoveButtons
                  listId={listId}
                  label={`기술 ${i + 1}`}
                  index={i}
                  count={rows.length}
                  onMove={move}
                />
                <button
                  type="button"
                  className={ICON_BTN}
                  aria-label={`기술 ${i + 1} 빼기`}
                  onClick={() => update((items) => removeAt(items, i))}
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ol>
        {rows.length < LIMITS.skills && (
          <AddButton
            label="기술 추가"
            onClick={() => update((items) => [...items, { name: emptyText(), desc: emptyText() }])}
          />
        )}
      </div>
    </div>
  );
}

/** 기술 하나의 설명 줄들. 첫 줄이 `desc`, 나머지가 `moreDescs`로 저장된다. */
function SkillDescs({
  index,
  lines,
  onChange,
}: {
  index: number;
  lines: I18nText[];
  onChange: (update: (lines: I18nText[]) => I18nText[]) => void;
}) {
  const listId = useId();
  return (
    <div className="space-y-1.5">
      <ul className="space-y-1.5" data-move-list={listId}>
        {lines.map((line, j) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 항목에 고유 id가 없고 순서 자체가 정체성이다.
          <li key={j} className="flex gap-1.5">
            <SampleField
              aria-label={`기술 ${index + 1} 설명 ${j + 1}`}
              text={line}
              maxLength={LIMITS.skillDesc}
              placeholder="예: 버터가 녹지 않게 반죽 온도를 지키는 법"
              onText={(next) => onChange((all) => all.map((x, k) => (k === j ? next : x)))}
            />
            {lines.length > 1 && (
              <>
                <MoveButtons
                  listId={listId}
                  label={`기술 ${index + 1} 설명 ${j + 1}`}
                  index={j}
                  count={lines.length}
                  onMove={(from, to) => onChange((all) => moveItem(all, from, to))}
                />
                <button
                  type="button"
                  className={ICON_BTN}
                  aria-label={`기술 ${index + 1} 설명 ${j + 1} 빼기`}
                  onClick={() => onChange((all) => all.filter((_, k) => k !== j))}
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {lines.length < LIMITS.skillDescs && (
        <AddButton label="설명 추가" onClick={() => onChange((all) => [...all, emptyText()])} />
      )}
    </div>
  );
}

function FaqFields({
  section,
  patch,
  sample,
}: {
  section: SectionOf<'faq'>;
  patch: <T extends SectionType>(type: T, fn: (s: SectionOf<T>) => SectionOf<T>) => void;
  sample: SampleRows['faq'];
}) {
  const listId = useId();
  type Item = FaqItem;
  const rows = orSample(section.items, sample, faqTexts);
  const update = (fn: (items: Item[]) => Item[]) =>
    patch('faq', (s) => ({ ...s, items: fn(orSample(s.items, sample, faqTexts)) }));
  const setItem = (i: number, key: 'q' | 'a', next: I18nText) =>
    update((items) => items.map((it, j) => (j === i ? { ...it, [key]: next } : it)));
  const move = (from: number, to: number) => update((items) => moveItem(items, from, to));
  return (
    <div className="space-y-2">
      <p className={LABEL}>
        질문 {LIMITS.faqQuestion}자 · 답변 {LIMITS.faqAnswer}자 · 최대 {LIMITS.faq}개
      </p>
      <ol className="space-y-2" data-move-list={listId}>
        {rows.map((it, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 항목에 고유 id가 없고 순서 자체가 정체성이다.
          <li key={i} className={ITEM_ROW}>
            <div className="flex-1 min-w-0 space-y-2">
              <SampleField
                aria-label={`질문 ${i + 1}`}
                text={it.q}
                maxLength={LIMITS.faqQuestion}
                placeholder="예: 오븐이 작아도 되나요?"
                onText={(next) => setItem(i, 'q', next)}
              />
              <SampleField
                aria-label={`답변 ${i + 1}`}
                rows={3}
                text={it.a}
                maxLength={LIMITS.faqAnswer}
                onText={(next) => setItem(i, 'a', next)}
              />
              {filled(it.q) !== filled(it.a) && (
                <PairNotice>질문과 답변을 모두 입력해야 한국어 화면에 나옵니다.</PairNotice>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <MoveButtons
                listId={listId}
                label={`질문 ${i + 1}`}
                index={i}
                count={rows.length}
                onMove={move}
              />
              <button
                type="button"
                className={ICON_BTN}
                aria-label={`질문 ${i + 1} 빼기`}
                onClick={() => update((items) => removeAt(items, i))}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ol>
      {rows.length < LIMITS.faq && (
        <AddButton
          label="질문 추가"
          onClick={() => update((items) => [...items, { q: emptyText(), a: emptyText() }])}
        />
      )}
    </div>
  );
}

function TextList({
  label,
  hint,
  items,
  sample,
  max,
  maxLength,
  placeholder,
  onChange,
}: {
  label: string;
  hint?: string;
  items: I18nText[];
  /** 항목이 없을 때 깔 예시 행. */
  sample: I18nText[];
  max: number;
  maxLength: number;
  placeholder?: string;
  onChange: (items: I18nText[]) => void;
}) {
  const listId = useId();
  const rows = orSample(items, sample, listTexts);
  return (
    <fieldset className="space-y-2">
      <legend className={LABEL}>
        {label}
        {hint && <span className="font-normal"> · {hint}</span>}
      </legend>
      <ol className="space-y-2" data-move-list={listId}>
        {rows.map((it, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 항목에 고유 id가 없고 순서 자체가 정체성이다.
          <li key={i} className="flex gap-2">
            <SampleField
              aria-label={`${label} ${i + 1}`}
              text={it}
              maxLength={maxLength}
              placeholder={placeholder}
              onText={(next) => onChange(rows.map((x, j) => (j === i ? next : x)))}
            />
            <MoveButtons
              listId={listId}
              label={`${label} ${i + 1}`}
              index={i}
              count={rows.length}
              onMove={(from, to) => onChange(moveItem(rows, from, to))}
            />
            <button
              type="button"
              className={ICON_BTN}
              aria-label={`${label} ${i + 1} 빼기`}
              onClick={() => onChange(removeAt(rows, i))}
            >
              <Trash2 size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      {rows.length < max && (
        <AddButton label="항목 추가" onClick={() => onChange([...rows, emptyText()])} />
      )}
    </fieldset>
  );
}

/**
 * 목록 항목의 위·아래 버튼. 목록 key가 위치 기반이라 그냥 두면 포커스가 옛 자리에 남는다 —
 * 옮긴 뒤 새 자리의 같은 방향 버튼(끝에 닿았으면 반대 버튼)으로 보낸다.
 */
function MoveButtons({
  listId,
  label,
  index,
  count,
  onMove,
}: {
  listId: string;
  label: string;
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
}) {
  const move = (delta: -1 | 1) => {
    const to = index + delta;
    onMove(index, to);
    requestAnimationFrame(() => {
      const list = document.querySelector(`[data-move-list="${listId}"]`);
      const button = (dir: number) =>
        list?.querySelector<HTMLButtonElement>(`[data-move="${listId}:${to}:${dir}"]:enabled`);
      (button(delta) ?? button(-delta))?.focus();
    });
  };
  return (
    <>
      <button
        type="button"
        className={ICON_BTN}
        data-move={`${listId}:${index}:-1`}
        aria-label={`${label} 위로 이동`}
        disabled={index === 0}
        onClick={() => move(-1)}
      >
        <ArrowUp size={14} aria-hidden />
      </button>
      <button
        type="button"
        className={ICON_BTN}
        data-move={`${listId}:${index}:1`}
        aria-label={`${label} 아래로 이동`}
        disabled={index === count - 1}
        onClick={() => move(1)}
      >
        <ArrowDown size={14} aria-hidden />
      </button>
    </>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg border border-dashed border-brown-light bg-cream/40 text-xs font-bold text-brown-medium hover:border-terracotta cursor-pointer"
    >
      <Plus size={13} aria-hidden /> {label}
    </button>
  );
}
