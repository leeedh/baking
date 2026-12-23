/**
 * course-images 버킷 공용 규칙 — 커버 이미지와 상세페이지 섹션 사진이 함께 쓴다.
 *
 * 버킷은 공개 읽기지만 쓰기 정책이 없어 업로드는 반드시 service_role 라우트를 경유한다
 * (20260812085948_course_images_storage.sql). 순수 함수만 두어 테스트할 수 있게 한다.
 */
export const COURSE_IMAGE_BUCKET = 'course-images';
/**
 * 업로드 한도 4MiB. 버킷 file_size_limit(5MiB)보다 작게 둔 이유: 사진이 Vercel 함수를 거쳐
 * 가는데 Vercel의 요청 본문 한도가 4.5MB라, 5MiB에 가까운 사진은 라우트에 닿기 전에 413으로
 * 잘린다. multipart 오버헤드를 남기고 4MiB로 맞췄다. 화면(선택 단계)과 라우트가 같은 값을 쓴다.
 */
export const COURSE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const COURSE_IMAGE_MAX_LABEL = '4MB';
export const COURSE_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type CourseImageMime = (typeof COURSE_IMAGE_MIME)[number];

export const COURSE_IMAGE_EXT: Record<CourseImageMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const PUBLIC_MARKER = `/storage/v1/object/public/${COURSE_IMAGE_BUCKET}/`;

/**
 * 상세페이지 섹션 사진의 키 접두어. 클래스 삭제 시 이 접두어째 정리한다.
 *
 * UUID는 소문자로 맞춘다 — Postgres는 대문자 UUID를 받아 소문자로 돌려주므로, 업로드는 DB가
 * 돌려준 id로, 저장·게시·삭제는 주소의 id로 접두어를 만들면 대소문자가 달라 같은 클래스의
 * 사진을 남의 것으로 보거나 지우지 못한다. 네 경로가 모두 이 함수를 거치게 한다.
 */
export function pageImagePrefix(courseId: string): string {
  return `pages/${courseId.toLowerCase()}/`;
}

/**
 * 매직바이트로 실제 이미지 형식을 확인한다. file.type은 클라이언트가 보낸 값이고
 * 버킷의 allowed_mime_types도 우리가 지정한 contentType을 믿으므로, 내용을 직접 본다.
 */
export function sniffImage(bytes: Uint8Array): CourseImageMime | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...Array.from(bytes.slice(from, to)));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/**
 * URL이 우리 버킷의 객체면 그 키를 돌려준다(교체·삭제 시 정리용).
 * seed의 외부 URL(Unsplash 등)은 우리 것이 아니므로 null.
 */
export function ownedImageKey(url: string | null | undefined): string | null {
  if (!url) return null;
  const at = url.indexOf(PUBLIC_MARKER);
  if (at === -1) return null;
  const key = url.slice(at + PUBLIC_MARKER.length).split('?')[0];
  return key ? decodeURIComponent(key) : null;
}

/** 스토리지 origin — 환경변수가 없거나 형식이 틀리면 null(그때는 모든 사진을 거부한다). */
function storageOrigin(): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  try {
    return new URL(base).origin;
  } catch {
    return null;
  }
}

/** 로컬 Supabase 스택 주소인가 — 그때만 HTTP를 허용한다(운영은 HTTPS만). */
function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

/**
 * 상세페이지 섹션 사진으로 받아도 되는 URL인가 — 우리 Supabase 스토리지 origin의
 * `course-images` 공개 객체이고, 키가 `pages/` 아래여야 한다. `courseId`를 주면
 * **그 클래스의 폴더**(`pages/<courseId>/`)만 허용한다 — 다른 클래스 사진에 기대면
 * 그 클래스를 지울 때 함께 사라진다.
 *
 * 마커 문자열 포함 여부만 보면 `https://evil.example/storage/v1/object/public/course-images/…`
 * 같은 외부 URL이 통과하므로 origin과 경로 시작을 정확히 비교한다. HTTPS만 받되, 설정된
 * 스토리지 origin이 루프백(로컬 Supabase 스택)이면 그 origin에 한해 HTTP도 받는다 — 업로드가
 * 돌려준 URL을 저장 검증이 거부하면 로컬에서 사진을 저장할 수 없다.
 */
export function isOwnedPageImageUrl(url: string, courseId?: string): boolean {
  const origin = storageOrigin();
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.origin !== origin) return false;
  const secure =
    parsed.protocol === 'https:' ||
    (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname));
  if (!secure) return false;
  if (!parsed.pathname.startsWith(PUBLIC_MARKER)) return false;
  let key: string;
  try {
    key = decodeURIComponent(parsed.pathname.slice(PUBLIC_MARKER.length));
  } catch {
    return false;
  }
  if (key.includes('..')) return false;
  return key.startsWith(courseId ? pageImagePrefix(courseId) : 'pages/') && !key.endsWith('/');
}
