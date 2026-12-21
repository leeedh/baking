/**
 * 상세페이지 게시 상태 판정.
 *
 * - `none`: 한 번도 게시하지 않았다(공개 화면은 기존 소개 문단으로 폴백).
 * - `pending`: 게시 이후 초안이 더 고쳐졌다 — "게시 안 된 수정 있음".
 * - `synced`: 공개본과 초안이 같다.
 *
 * 시각 비교는 둘 다 DB가 찍은 timestamptz다(초안 updated_at은 저장 라우트가, 게시 시각은
 * 게시 라우트가 같은 서버 시계로 기록). 초안이 없으면 고칠 것도 없다.
 */
export type PageStatus = 'none' | 'pending' | 'synced';

export function pageStatus(draftUpdatedAt: string | null, publishedAt: string | null): PageStatus {
  if (!publishedAt) return 'none';
  if (!draftUpdatedAt) return 'synced';
  const draft = Date.parse(draftUpdatedAt);
  const published = Date.parse(publishedAt);
  if (Number.isNaN(draft) || Number.isNaN(published)) return 'pending';
  return draft > published ? 'pending' : 'synced';
}
