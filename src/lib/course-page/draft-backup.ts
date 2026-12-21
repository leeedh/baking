import { sameRevision } from './status';

/**
 * 저장되지 않은 상세페이지 수정의 **브라우저 백업**(localStorage).
 *
 * 창을 닫거나 앱 안에서 이동할 때 남은 변경은 keepalive 요청으로 보내지만, 브라우저가
 * keepalive 본문을 64KB로 제한해 큰 초안(한글이 많은 2개 국어 초안 등)은 전송 자체가
 * 실패할 수 있다. 그래서 떠날 때 백업을 남기고, 다음에 편집기를 열 때 복구한다.
 *
 * 복구는 **백업의 기준 초안이 지금 서버 초안과 같을 때만** 한다 — 그 사이 다른 창이 저장한
 * 초안을 오래된 백업으로 덮지 않기 위해서다(서버의 저장 함수가 막는 것과 같은 규칙).
 */
export type DraftBackup = {
  /** 저장되지 않은 페이지 JSON. */
  body: string;
  /** 이 수정이 출발한 서버 초안 시각(아직 초안이 없었으면 null). */
  base: string | null;
};

export type RestoreDecision = 'none' | 'restore' | 'discard-same' | 'discard-stale';

export function draftBackupKey(courseId: string): string {
  return `course-page-draft-backup:${courseId}`;
}

/** localStorage 원문을 검증해 읽는다. 형식이 어긋나면 null(버린다). */
export function parseDraftBackup(raw: string | null): DraftBackup | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<DraftBackup>;
    if (typeof v.body !== 'string') return null;
    if (v.base !== null && typeof v.base !== 'string') return null;
    return { body: v.body, base: v.base };
  } catch {
    return null;
  }
}

/**
 * 편집기를 열 때 백업을 어떻게 할지.
 * - `restore`: 같은 초안에서 출발한 미저장 수정 — 화면에 복구하고 자동저장이 이어 저장한다.
 * - `discard-same`: 서버에 이미 같은 내용이 있다(keepalive가 성공했다) — 조용히 지운다.
 * - `discard-stale`: 그 사이 다른 창이 저장했다 — 덮지 않고 지운다(사용자에게 알린다).
 */
export function decideDraftRestore(
  backup: DraftBackup | null,
  serverUpdatedAt: string | null,
  serverJson: string,
): RestoreDecision {
  if (!backup) return 'none';
  if (backup.body === serverJson) return 'discard-same';
  const sameBase =
    backup.base === null ? serverUpdatedAt === null : sameRevision(backup.base, serverUpdatedAt);
  return sameBase ? 'restore' : 'discard-stale';
}
