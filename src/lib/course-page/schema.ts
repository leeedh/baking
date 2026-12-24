import { isOwnedPageImageUrl } from '@/lib/storage/course-image';
import { z } from 'zod';

/**
 * 강사 직접 제작형 상세페이지의 저장 형식(초안·공개본 공통).
 *
 * 강사가 고르는 디자인은 **배경 톤**과 **배치(variant)** 두 가지뿐이다. 서체·색·여백은
 * 렌더러 컴포넌트가 정하고, 여기에는 선택지의 이름만 저장한다 — 디자인을 고치면 모든
 * 클래스에 한 번에 반영되고, HTML·인라인 스타일이 DB에 들어오지 않는다.
 *
 * 비어 있는 섹션은 저장을 막지 않는다(작성 중인 초안이 있으므로). 공개 화면은 내용이 빈
 * 섹션을 그리지 않고, 편집기는 공개 전 확인 목록으로 알린다(lib/course-editor/blockers).
 */

/**
 * 초안 버전(= course_page_drafts.updated_at) 문자열의 형식 검사. 라우트 경계에서 걸러
 * 잘못된 값이 DB의 timestamptz 캐스트에서 500이 되지 않게 한다. 값은 **변형하지 않고**
 * 그대로 DB 함수에 넘긴다(오프셋·마이크로초 보존 — 비교는 DB가 한다).
 */
export const DraftRevisionSchema = z.iso.datetime({ offset: true });

export const SECTION_TYPES = [
  'hero',
  'gallery',
  'skills',
  'audience',
  'materials',
  'curriculum',
  'faq',
] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

/** 내용을 사이트가 채우는 섹션 — 위치·톤·숨김만 저장한다. */
export const AUTO_SECTION_TYPES = ['hero', 'curriculum'] as const satisfies readonly SectionType[];

export const TONES = ['light', 'white', 'dark'] as const;
export type Tone = (typeof TONES)[number];

export const VARIANTS = {
  gallery: ['single', 'two', 'scroll'],
  skills: ['left', 'right', 'list'],
  audience: ['cards', 'list'],
  materials: ['two', 'list'],
  faq: ['accordion', 'plain'],
} as const;

/** 입력 상한 — 편집기 안내 문구와 같은 값을 쓴다(한 곳에서 바꾼다). */
export const LIMITS = {
  photos: 8,
  photoAlt: 100,
  photoCaption: 60,
  skills: 8,
  skillName: 30,
  skillDesc: 80,
  /** 기술 하나의 설명 줄 수(첫 줄 `desc` 포함). */
  skillDescs: 5,
  audience: 6,
  audienceItem: 60,
  materials: 15,
  materialItem: 60,
  faq: 10,
  faqQuestion: 100,
  faqAnswer: 500,
} as const;

/** 다국어 텍스트. en은 비어 있을 수 있다(콘텐츠 영문화는 DC-108). */
const text = (max: number) =>
  z.object({
    ko: z.string().trim().max(max),
    en: z.string().trim().max(max).optional(),
  });

const imageUrl = z
  .string()
  .max(1000)
  .refine(isOwnedPageImageUrl, { message: '업로드한 사진만 쓸 수 있습니다.' });

const base = { tone: z.enum(TONES), hidden: z.boolean() };

const HeroSection = z.object({ type: z.literal('hero'), ...base });
const CurriculumSection = z.object({ type: z.literal('curriculum'), ...base });

const GallerySection = z.object({
  type: z.literal('gallery'),
  ...base,
  variant: z.enum(VARIANTS.gallery),
  photos: z
    .array(
      z.object({
        url: imageUrl,
        alt: text(LIMITS.photoAlt),
        caption: text(LIMITS.photoCaption),
      }),
    )
    .max(LIMITS.photos),
});

const SkillsSection = z.object({
  type: z.literal('skills'),
  ...base,
  variant: z.enum(VARIANTS.skills),
  photoUrl: imageUrl.nullable(),
  items: z
    .array(
      z.object({
        name: text(LIMITS.skillName),
        desc: text(LIMITS.skillDesc),
        // 둘째 줄부터. 선택 필드라 설명이 하나뿐이던 저장본·백업이 그대로 읽힌다.
        moreDescs: z
          .array(text(LIMITS.skillDesc))
          .max(LIMITS.skillDescs - 1)
          .optional(),
      }),
    )
    .max(LIMITS.skills),
});

const AudienceSection = z.object({
  type: z.literal('audience'),
  ...base,
  variant: z.enum(VARIANTS.audience),
  items: z.array(text(LIMITS.audienceItem)).max(LIMITS.audience),
});

const MaterialsSection = z.object({
  type: z.literal('materials'),
  ...base,
  variant: z.enum(VARIANTS.materials),
  required: z.array(text(LIMITS.materialItem)).max(LIMITS.materials),
  optional: z.array(text(LIMITS.materialItem)).max(LIMITS.materials),
});

const FaqSection = z.object({
  type: z.literal('faq'),
  ...base,
  variant: z.enum(VARIANTS.faq),
  items: z
    .array(z.object({ q: text(LIMITS.faqQuestion), a: text(LIMITS.faqAnswer) }))
    .max(LIMITS.faq),
});

export const SectionSchema = z.discriminatedUnion('type', [
  HeroSection,
  GallerySection,
  SkillsSection,
  AudienceSection,
  MaterialsSection,
  CurriculumSection,
  FaqSection,
]);

/**
 * 페이지 = 섹션 종류마다 정확히 하나. 종류를 키로 쓰면 편집기·렌더러가 id 관리 없이
 * 순서만 다루면 된다. 섹션 복제(같은 종류 두 개)는 이후 단계다.
 */
export const CoursePageSchema = z
  .object({
    schemaVersion: z.literal(1),
    sections: z.array(SectionSchema).max(SECTION_TYPES.length),
  })
  .refine(
    (p) => {
      const types = p.sections.map((s) => s.type);
      return types.length === SECTION_TYPES.length && SECTION_TYPES.every((t) => types.includes(t));
    },
    { message: '섹션 종류마다 하나씩 있어야 합니다.' },
  )
  // 대표 요약(표지·제목·강사)은 페이지의 정체성이라 맨 위에 고정한다. 자동 섹션은 숨길 수
  // 없다 — 상세 화면의 섹션 바로가기(소개·커리큘럼)가 이 둘을 가리키기 때문이다.
  .refine((p) => p.sections[0]?.type === 'hero', { message: '대표 요약은 맨 위에 있어야 합니다.' })
  .refine(
    (p) =>
      p.sections.every(
        (s) => !(AUTO_SECTION_TYPES as readonly string[]).includes(s.type) || !s.hidden,
      ),
    { message: '대표 요약과 커리큘럼은 숨길 수 없습니다.' },
  );

export type I18nText = z.infer<ReturnType<typeof text>>;
export type PageSection = z.infer<typeof SectionSchema>;
export type CoursePage = z.infer<typeof CoursePageSchema>;
export type SectionOf<T extends SectionType> = Extract<PageSection, { type: T }>;

/** DB에서 읽은 jsonb를 검증해 돌려준다. 형식이 어긋나면 null(호출부가 폴백을 고른다). */
export function parseCoursePage(json: unknown): CoursePage | null {
  if (json == null) return null;
  const parsed = CoursePageSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/** 페이지가 참조하는 사진 URL 전부(갤러리 + 배우는 기술 사진). */
export function pageImageUrls(page: CoursePage): string[] {
  const urls: string[] = [];
  for (const s of page.sections) {
    if (s.type === 'gallery') urls.push(...s.photos.map((p) => p.url));
    if (s.type === 'skills' && s.photoUrl) urls.push(s.photoUrl);
  }
  return urls;
}

/**
 * 사진이 모두 **이 클래스 폴더**의 것인가. 스키마는 courseId를 모르므로 `pages/`까지만
 * 보고, 저장·게시 라우트가 이 함수로 클래스 단위까지 좁힌다.
 */
export function pageImagesBelongTo(page: CoursePage, courseId: string): boolean {
  return pageImageUrls(page).every((url) => isOwnedPageImageUrl(url, courseId));
}
