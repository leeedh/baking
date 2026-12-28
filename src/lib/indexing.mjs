// 검색 노출 스위치. next.config.mjs(빌드 설정)와 robots.ts가 함께 쓰므로 .mjs다.
// 기본값은 차단 — 정식 오픈 때 NEXT_PUBLIC_ALLOW_INDEXING=true를 넣고 **재배포**해야 풀린다.

/** @param {string | undefined} value */
export function isIndexingAllowed(value) {
  return value === 'true';
}
