/**
 * 상세페이지 게시 상태 판정.
 *
 * - `none`: 한 번도 게시하지 않았다(공개 화면은 기존 소개 문단으로 폴백).
 * - `pending`: 게시 이후 초안이 더 고쳐졌다 — "게시 안 된 수정 있음".
 * - `synced`: 공개본과 초안이 같다 — 게시 시각은 복사한 초안의 `updated_at`이므로 **같은 시각일
 *   때만** 이 화면의 초안이 게시된 것이다.
 * - `behind`: 공개본이 이 화면이 아는 초안보다 새 버전에서 게시됐다(다른 탭이 저장·게시). 화면의
 *   내용은 게시된 것이 아니다 — 새로고침해야 최신 초안을 본다.
 *
 * 시각 비교는 둘 다 DB가 찍은 timestamptz다(초안 updated_at은 저장 라우트가, 게시 시각은
 * 게시 라우트가 같은 서버 시계로 기록). 초안이 없으면 고칠 것도 없다.
 */
export type PageStatus = 'none' | 'pending' | 'synced' | 'behind';

/**
 * ISO 시각을 **마이크로초** 정수로. Postgres timestamptz는 마이크로초까지 담는데 `Date.parse`는
 * 밀리초에서 잘라 버려, 1ms 안에 저장된 두 초안을 같은 버전으로 오인한다. 소수점 이하는
 * 직접 읽는다. 읽을 수 없으면 null. (ms×1000은 2^53 아래라 Number로 충분하다.)
 */
export function toMicros(iso: string): number | null {
  const m = /\.(\d+)/.exec(iso);
  const ms = Date.parse(m ? iso.replace(m[0], '') : iso);
  if (Number.isNaN(ms)) return null;
  const frac = m ? Number(m[1].padEnd(6, '0').slice(0, 6)) : 0;
  return ms * 1000 + frac;
}

export function pageStatus(draftUpdatedAt: string | null, publishedAt: string | null): PageStatus {
  if (!publishedAt) return 'none';
  if (!draftUpdatedAt) return 'synced';
  const draft = toMicros(draftUpdatedAt);
  const published = toMicros(publishedAt);
  if (draft === null || published === null) return 'pending';
  if (draft === published) return 'synced';
  return draft > published ? 'pending' : 'behind';
}

/**
 * 두 초안 시각이 같은 버전을 가리키는가 — 마이크로초까지 비교한다.
 * 문자열 표기가 달라도(`+00:00` vs `Z`, 소수점 자릿수) 같은 시각이면 같다.
 * (게시의 최종 판정은 DB 함수가 timestamptz로 직접 한다. 이 함수는 화면·사전 점검용.)
 */
export function sameRevision(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const x = toMicros(a);
  const y = toMicros(b);
  return x !== null && x === y;
}

/**
 * 미리보기가 편집기가 확인한 버전(`rev`)의 초안을 보여 주는가. `rev`가 없으면(주소를 직접
 * 연 경우) 최신 초안을 보여 주면 되므로 true. 있으면 마이크로초까지 같아야 한다 — 그 사이
 * 다른 탭이 저장했다면 편집기 화면과 다른 내용을 "내 작성본"으로 보여 주게 된다.
 */
export function previewMatches(
  rev: string | null | undefined,
  draftUpdatedAt: string | null,
): boolean {
  if (!rev) return true;
  return sameRevision(rev, draftUpdatedAt);
}
