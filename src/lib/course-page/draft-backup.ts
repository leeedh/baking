import { sameRevision } from './status';

/**
 * 저장되지 않은 상세페이지 수정의 **브라우저 백업**(localStorage).
 *
 * 창을 닫거나 앱 안에서 이동할 때 남은 변경은 keepalive 요청으로 보내지만, 브라우저가
 * keepalive 본문을 64KB로 제한해 큰 초안(한글이 많은 2개 국어 초안 등)은 전송 자체가
 * 실패할 수 있다. 그래서 떠날 때 백업을 남기고, 다음에 편집기를 열 때 복구한다.
 *
 * 백업은 **탭(편집 세션)마다 따로** 둔다 — 같은 클래스를 두 탭에서 고치다 둘 다 저장하지 못하고
 * 닫으면 한 칸을 나눠 쓸 경우 나중 탭이 먼저 탭의 유일한 사본을 덮는다.
 *
 * 복구 대상은 **백업의 기준 초안이 지금 서버 초안과 같거나, 서버 초안을 마지막으로 쓴 것이 백업을
 * 남긴 바로 그 탭일 때**다. 후자는 떠날 때 진행 중이던 같은 탭의 저장(B)이 나중에 커밋된
 * 경우다 — 백업(C)은 B 이후의 수정이므로 복구해야 맞다. 그 뒤 다른 창이 저장했다면 서버의
 * 편집 세션이 그 창으로 바뀌어 여전히 거부된다(서버의 저장 함수가 막는 것과 같은 규칙).
 *
 * 백업은 미게시 초안 전체라 **운영자별로** 둔다(키에 운영자 id) — 공용 브라우저에서 다른 운영자가
 * 앞사람의 사본을 보거나 올리지 않게. 로그아웃하면 이 브라우저의 백업을 모두 지운다
 * (`isDraftBackupKey`, AuthProvider).
 */
export type DraftBackup = {
  /** 저장되지 않은 페이지 JSON. */
  body: string;
  /** 이 수정이 출발한 서버 초안 시각(아직 초안이 없었으면 null). */
  base: string | null;
  /** 백업을 남긴 탭의 편집 세션. 서버 초안을 마지막으로 쓴 것이 이 탭이면 충돌이 아니다. */
  session: string;
  /** 백업을 남긴 시각(ms). 복구 후보가 여럿이면 가장 최근 것을 화면에 올린다. */
  savedAt: number;
};

/** 편집기를 열 때 읽은 서버 초안. */
export type ServerDraft = {
  updatedAt: string | null;
  /** 초안을 마지막으로 쓴 편집 세션(없으면 null). */
  session: string | null;
  json: string;
};

export type RestoreDecision = 'none' | 'restore' | 'discard-same' | 'discard-stale';

const PREFIX = 'course-page-draft-backup:';

/** 이 운영자·클래스의 백업 키 접두사. 이 뒤에 세션 id가 붙는다. */
export function draftBackupPrefix(ownerId: string, courseId: string): string {
  return `${PREFIX}u:${ownerId}:${courseId}:`;
}

export function draftBackupKey(ownerId: string, courseId: string, session: string): string {
  return `${draftBackupPrefix(ownerId, courseId)}${session}`;
}

/**
 * 운영자를 가리지 않던 옛 키(클래스당 한 칸, 그리고 `클래스:세션`)인가. 누구의 사본인지 알 수
 * 없으므로 열 때 지운다.
 */
export function isLegacyDraftBackupKey(key: string, courseId: string): boolean {
  return key === `${PREFIX}${courseId}` || key.startsWith(`${PREFIX}${courseId}:`);
}

/** 상세페이지 백업 키인가(운영자·형식 무관) — 로그아웃 때 이 브라우저의 백업을 모두 지운다. */
export function isDraftBackupKey(key: string): boolean {
  return key.startsWith(PREFIX);
}

/**
 * 로그아웃 뒤 백업 쓰기 차단. 로그아웃이 백업을 지운 직후 헤더가 다른 화면으로 옮기면 편집기의
 * 언마운트(떠날 때 저장)나 늦게 끝난 사진 업로드가 미게시 초안을 **다시 써 넣는다** — 그 PUT은
 * 이미 인증이 없어 성공 응답으로 지워지지도 않는다. 그래서 로그아웃이 먼저 이 문을 닫고, 다시
 * 로그인할 때(SIGNED_IN) 연다. 페이지를 새로 읽으면 열린 상태로 시작한다.
 */
let backupsBlocked = false;

export function blockDraftBackups(): void {
  backupsBlocked = true;
}

export function allowDraftBackups(): void {
  backupsBlocked = false;
}

export function draftBackupsBlocked(): boolean {
  return backupsBlocked;
}

/** localStorage 원문을 검증해 읽는다. 형식이 어긋나면 null(버린다). */
export function parseDraftBackup(raw: string | null): DraftBackup | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<DraftBackup>;
    if (typeof v.body !== 'string') return null;
    if (v.base !== null && typeof v.base !== 'string') return null;
    // 세션·시각이 없는 옛 형식 백업은 판정 근거가 부족하다 — 버린다.
    if (typeof v.session !== 'string' || v.session === '') return null;
    if (typeof v.savedAt !== 'number' || !Number.isFinite(v.savedAt)) return null;
    return { body: v.body, base: v.base, session: v.session, savedAt: v.savedAt };
  } catch {
    return null;
  }
}

/**
 * 백업 하나를 어떻게 할지.
 * - `restore`: 같은 초안에서 출발한 미저장 수정 — 복구 후보.
 * - `discard-same`: 서버에 이미 같은 내용이 있다(keepalive가 성공했다) — 조용히 지운다.
 * - `discard-stale`: 그 사이 다른 창이 저장했다 — **자동으로 올리지 않는다**(서버의 더 새 초안을
 *   덮게 된다). 지우지도 않는다 — 그 탭의 유일한 사본일 수 있어 운영자가 직접 고르게 한다.
 */
export function decideDraftRestore(
  backup: DraftBackup | null,
  server: ServerDraft,
): RestoreDecision {
  if (!backup) return 'none';
  if (backup.body === server.json) return 'discard-same';
  const sameBase =
    backup.base === null ? server.updatedAt === null : sameRevision(backup.base, server.updatedAt);
  const writtenBySameTab = server.session !== null && server.session === backup.session;
  return sameBase || writtenBySameTab ? 'restore' : 'discard-stale';
}

/**
 * 다른 사본으로 바꾸기 전에 지금 화면을 별도 사본으로 남겨야 하는가.
 * 서버 초안은 한 행뿐이라 바꾼 사본이 자동저장되면 지금 화면은 서버에서도 사라진다 — 같은 본문의
 * 사본이 이미 브라우저에 있거나(복구해 온 백업이 아직 남은 경우) 바꿀 대상과 같으면 남기지 않는다.
 */
export function needsSnapshot(outgoing: string, target: string, existing: string[]): boolean {
  return outgoing !== target && !existing.includes(outgoing);
}

/** `stale`: 지금 서버 초안보다 앞선 초안에서 출발했다(그 뒤 다른 창이 저장했다). */
export type BackupEntry = { key: string; backup: DraftBackup; stale: boolean };

export type RestorePlan = {
  /** 자동으로 화면에 올릴 백업(서버 초안에서 이어지는 가장 최근 후보). */
  restore: BackupEntry | null;
  /**
   * 나머지 사본 — 지우지 않고 남겨 운영자가 바꾸기/버리기를 고르게 한다. 다른 탭의 사본이나
   * 그 사이 다른 창 저장에 밀린 사본이 여기 온다. 새로고침해도 사라지지 않는다.
   */
  others: BackupEntry[];
  /** 지울 키 — 형식이 깨졌거나 서버에 이미 같은 내용이 있는 것뿐이다. */
  drop: string[];
};

/** 열 때 찾은 백업들(키 + 원문)을 판정해 복구·보존·삭제로 나눈다. */
export function planRestore(
  raws: Array<{ key: string; raw: string | null }>,
  server: ServerDraft,
): RestorePlan {
  const candidates: BackupEntry[] = [];
  const kept: BackupEntry[] = [];
  const drop: string[] = [];
  for (const { key, raw } of raws) {
    const backup = parseDraftBackup(raw);
    const decision = decideDraftRestore(backup, server);
    if (!backup || decision === 'discard-same') drop.push(key);
    else if (decision === 'restore') candidates.push({ key, backup, stale: false });
    else kept.push({ key, backup, stale: true });
  }
  const newest = (a: BackupEntry, b: BackupEntry) => b.backup.savedAt - a.backup.savedAt;
  candidates.sort(newest);
  return {
    restore: candidates[0] ?? null,
    others: [...candidates.slice(1), ...kept].sort(newest),
    drop,
  };
}
