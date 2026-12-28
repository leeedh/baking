'use client';

import { useToast } from '@/components/ui/Toast';
import { readError } from '@/lib/api/read-error';
import { canSkipSave, coversCurrent, isSettledOnLeave } from '@/lib/course-page/autosave-policy';
import {
  draftBackupKey,
  draftBackupPrefix,
  draftBackupsBlocked,
  isLegacyDraftBackupKey,
  needsSnapshot,
  parseDraftBackup,
  planRestore,
} from '@/lib/course-page/draft-backup';
import { type CoursePage, parseCoursePage } from '@/lib/course-page/schema';
import { randomId } from '@/lib/random-id';
import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

const DEBOUNCE_MS = 1000;
/** 브라우저의 keepalive 본문 한도(64KiB)보다 여유 있게. 넘으면 보내 봐야 실패한다. */
const KEEPALIVE_MAX_BYTES = 60 * 1024;
/** flush가 '화면 = 확인된 저장본'을 맞추려고 다시 저장하는 최대 횟수. */
const FLUSH_MAX_ATTEMPTS = 3;

/** 이 운영자·클래스의 백업 키·원문 전부(탭별로 따로 저장돼 있다). */
function listBackups(
  ownerId: string,
  courseId: string,
): Array<{ key: string; raw: string | null }> {
  try {
    const prefix = draftBackupPrefix(ownerId, courseId);
    const out: Array<{ key: string; raw: string | null }> = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(prefix)) out.push({ key, raw: window.localStorage.getItem(key) });
    }
    return out;
  } catch {
    return [];
  }
}

function readBackup(key: string) {
  try {
    return parseDraftBackup(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}

function readBackupBody(key: string): string | null {
  return readBackup(key)?.body ?? null;
}

function writeBackup(key: string, body: string, base: string | null, session: string): void {
  // 로그아웃 뒤에는 쓰지 않는다(draft-backup.ts의 blockDraftBackups 참조).
  if (draftBackupsBlocked()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ body, base, session, savedAt: Date.now() }));
  } catch {
    // 저장 공간이 없거나 막혀 있다 — keepalive가 유일한 경로로 남는다.
  }
}

function removeBackup(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 위와 같음.
  }
}

/**
 * 판정할 때 읽은 원문 그대로일 때만 지운다 — 판정과 삭제 사이에 다른 탭이 같은 키에 더 새
 * 수정을 써 넣었으면 그건 판정하지 않은 사본이므로 남긴다(그 탭의 유일한 사본일 수 있다).
 */
function removeBackupIfUnchanged(key: string, raw: string | null): void {
  try {
    if (window.localStorage.getItem(key) === raw) window.localStorage.removeItem(key);
  } catch {
    // 위와 같음.
  }
}

/** 운영자를 가리지 않던 옛 키를 지운다 — 누구의 사본인지 알 수 없다. */
function removeLegacyBackups(courseId: string): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && isLegacyDraftBackupKey(key, courseId)) keys.push(key);
    }
    for (const key of keys) window.localStorage.removeItem(key);
  } catch {
    // 위와 같음.
  }
}

/**
 * 자동으로 올리지 않은 다른 사본(다른 탭의 사본, 또는 그 뒤 다른 창 저장에 밀린 사본).
 * `stale`이면 바꾸는 순간 그 사이 저장된 더 새 초안을 덮는다는 뜻이다.
 */
export type OtherBackup = { key: string; savedAt: number; stale: boolean };

type SaveRequest = {
  page: CoursePage;
  expectedUpdatedAt: string | null;
  session: string;
  seq: number;
};

type SaveOutcome =
  | { kind: 'ok'; updatedAt: string }
  | { kind: 'stale'; message: string }
  | { kind: 'error'; message: string };

async function putDraft(
  courseId: string,
  req: SaveRequest,
  keepalive: boolean,
): Promise<SaveOutcome> {
  try {
    const res = await fetch(`/api/admin/courses/${courseId}/page`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
      keepalive,
    });
    if (res.ok) {
      return { kind: 'ok', updatedAt: ((await res.json()) as { updatedAt: string }).updatedAt };
    }
    const message = await readError(res);
    return res.status === 409 ? { kind: 'stale', message } : { kind: 'error', message };
  } catch {
    return { kind: 'error', message: '초안을 저장하지 못했습니다. 네트워크 상태를 확인해 주세요.' };
  }
}

/**
 * 상세페이지 초안 자동저장.
 *
 * - 마지막 변경 후 1초 동안 손을 떼면 PUT한다. 일반 저장은 한 줄로 세워 보낸다. 응답이 온
 *   뒤 화면이 그 본문과 다르면 — 보내는 동안 고쳤거나 원래대로 되돌렸어도 — 저장을 한 번
 *   더 예약한다.
 * - 모든 요청에 **편집 세션 id와 순번(seq)**, 그리고 마지막으로 확인된 초안 시각
 *   (`expectedUpdatedAt`)을 싣는다. 서버(`save_course_page_draft`)는 같은 세션이면 순번으로,
 *   다른 세션(다른 탭)이면 시각으로 판정한다 — 오래된 탭은 최신 초안을 덮지 못하고 409를 받는다.
 * - `flush()`는 대기 중인 저장을 즉시 끝내고, 서버가 확인한 초안 시각(실패면 null)을
 *   돌려준다. 게시는 이 시각을 함께 보내 다른 탭이 그 사이 저장한 초안을 게시하지 않는다.
 * - 화면을 떠날 때(앱 내부 링크 이동 → 언마운트, 탭 닫기 → pagehide) 남은 변경을 **즉시**
 *   `keepalive` 요청으로 보낸다 — 진행 중인 저장을 기다리면 문서가 사라져 출발하지 못할 수
 *   있다. 순서는 서버가 seq로 정하므로 앞지르기는 안전하다. 이 요청도 성공 응답을 받은
 *   뒤에만 저장본으로 친다(뒤로가기 캐시 복원 시 오인 방지).
 * - 화면이 확인된 저장본과 같아도 **다른 본문의 저장이 진행 중이면** 떠날 때 다시 보낸다 —
 *   되돌린 직후 닫으면 진행 중이던 저장이 나중에 커밋돼 되돌림이 사라지기 때문이다(더 큰
 *   순번이라 서버에서 이긴다).
 * - 저장이 실패하면(응답 유실 포함) 서버가 그 본문을 이미 커밋했는지 알 수 없다. 그래서
 *   `uncertain`을 켜 두고, 성공 응답을 받을 때까지 "저장본과 같으니 건너뛴다"는 지름길을 쓰지
 *   않는다 — 되돌린 내용(A)이 저장됨으로 보이는데 서버에는 B가 남는 일을 막는다.
 * - keepalive는 본문 64KiB 한도가 있어 큰 초안은 보낼 수 없다. 그래서 떠날 때 저장되지 않은
 *   변경을 **브라우저(localStorage)에 백업**하고, 다음에 열 때 같은 초안에서 출발했으면 복구한다
 *   (`lib/course-page/draft-backup.ts`). 백업은 **탭마다 따로** 두며, 화면 전체가 서버에
 *   확인되면 이 탭의 백업(과 이 탭이 복구해 온 백업)만 지운다. 열 때 복구 후보가 여럿이면 가장
 *   최근 것을 올리고 나머지는 지우지 않고 `otherBackups`로 내보내 운영자가 고르게 한다.
 *
 * 저장은 courses가 아니라 course_page_drafts만 쓰므로 공개 화면은 흔들리지 않는다.
 */
export function useAutosave(
  ownerId: string,
  courseId: string,
  page: CoursePage,
  initialUpdatedAt: string | null,
  initialSession: string | null,
  initialInvalid: boolean,
  onRestore: (page: CoursePage) => void,
) {
  const toast = useToast();
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const [draftUpdatedAt, setDraftUpdatedAt] = useState(initialUpdatedAt);

  const latest = useRef(page);
  latest.current = page;
  // 이 탭의 편집 세션. 순번은 일반 저장과 keepalive가 공유한다.
  const session = useRef<string | null>(null);
  if (session.current === null) session.current = randomId();
  const seq = useRef(0);
  // 서버가 확인해 준 마지막 본문·시각·순번. 응답을 받은 뒤에만, 더 큰 순번일 때만 갱신한다.
  const savedJson = useRef(JSON.stringify(page));
  const ackUpdatedAt = useRef(initialUpdatedAt);
  const ackSeq = useRef(0);
  // 서버에 초안 행이 있는가. 내용이 같아도 행이 없으면 저장해야 게시가 복사할 대상이 생긴다.
  // 깨진 초안 대신 연 내용은 행이 있어도 아직 서버에 없다 — 저장해야 게시할 수 있다.
  const persisted = useRef(initialUpdatedAt !== null && !initialInvalid);
  // 깨진 초안 대신 대체 내용(공개본·기본 템플릿)을 열었다. 운영자가 바꾸기를 확인하기 전까지는
  // 어떤 경로(자동저장·떠날 때·게시·미리보기)로도 서버 초안을 덮지 않는다 — 깨진 행에도 살릴
  // 섹션이 남아 있을 수 있다. 화면의 수정은 브라우저 백업으로만 남긴다.
  const awaitingReplace = useRef(initialInvalid);
  const [replacePending, setReplacePending] = useState(initialInvalid);
  // 바꾸기를 확인했지만 서버가 아직 확인해 주지 않았다. 대체 내용은 savedJson과 같아 보여도
  // 서버에 없으므로, 디바운스 전에 떠나도 keepalive로 보내야 한다. 저장 응답이 오면 내린다.
  const replaceUnsaved = useRef(false);
  // 떠나면서 보낸(응답 대기 중인) 본문 — pagehide 뒤 언마운트가 같은 본문을 또 보내지 않게.
  const leavingJson = useRef<string | null>(null);
  // 진행 중인 일반 저장의 본문. 확인된 저장본과 다른 내용이 아직 서버로 가는 중일 수 있다.
  const inflightJson = useRef<string | null>(null);
  // 마지막 저장 시도가 실패해 서버 상태를 모른다(커밋됐는데 응답만 잃었을 수 있다).
  const uncertain = useRef(false);
  // 이 탭이 복구해 온 백업(이전 세션 것)의 키·본문. 복구분이 저장 확인되면 그 백업을 지운다.
  const restoredBackup = useRef<{ key: string; body: string } | null>(null);
  const [otherBackups, setOtherBackups] = useState<OtherBackup[]>([]);
  const ownKey = draftBackupKey(ownerId, courseId, session.current);
  const restoreRef = useRef(onRestore);
  restoreRef.current = onRestore;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<string | null>>(Promise.resolve(initialUpdatedAt));

  const nextRequest = useCallback((): { req: SaveRequest; body: string } => {
    seq.current += 1;
    const body = JSON.stringify(latest.current);
    return {
      body,
      req: {
        page: latest.current,
        expectedUpdatedAt: ackUpdatedAt.current,
        session: session.current as string,
        seq: seq.current,
      },
    };
  }, []);

  /**
   * 화면이 서버와 맞춰졌다 — 이 탭의 백업과 이 탭이 복구해 온 백업을 지운다. 복구분은 그사이
   * 다른 탭이 같은 키에 새로 쓰지 않았을 때만(본문이 그대로일 때만) 지운다. 저장 응답뿐 아니라
   * 복구한 뒤 원래대로 되돌려 저장을 건너뛴 경우에도 불러야 한다 — 안 그러면 다음에 열 때
   * 되돌린 수정이 다시 복구돼 자동저장된다.
   */
  const retireBackups = useCallback(() => {
    removeBackup(ownKey);
    const restored = restoredBackup.current;
    if (restored && readBackupBody(restored.key) === restored.body) {
      removeBackup(restored.key);
    }
    restoredBackup.current = null;
  }, [ownKey]);

  /** 응답 반영 — 더 새 순번이 이미 확인됐으면(순서가 뒤바뀐 늦은 응답) 버린다. */
  const acknowledge = useCallback(
    (body: string, updatedAt: string, at: number): boolean => {
      if (at <= ackSeq.current) return false;
      ackSeq.current = at;
      savedJson.current = body;
      uncertain.current = false;
      ackUpdatedAt.current = updatedAt;
      persisted.current = true;
      replaceUnsaved.current = false;
      setDraftUpdatedAt(updatedAt);
      // 화면 전체가 서버에 확인됐다 — 이 탭의 백업과 이 탭이 복구해 온 백업은 더 필요 없다.
      // 다른 탭의 백업은 키가 달라 건드리지 않는다.
      if (JSON.stringify(latest.current) === body) retireBackups();
      return true;
    },
    [retireBackups],
  );

  // 순환 참조(saveNow ↔ schedule)를 ref로 끊는다.
  const scheduleRef = useRef<() => void>(() => {});

  const saveNow = useCallback(async (): Promise<string | null> => {
    if (awaitingReplace.current) {
      setError(
        '저장된 초안을 읽지 못해 대체 내용을 열었습니다. 위의 "이 내용으로 초안 바꾸기"를 눌러야 저장·미리보기·게시할 수 있습니다.',
      );
      return null;
    }
    if (
      canSkipSave({
        current: JSON.stringify(latest.current),
        saved: savedJson.current,
        persisted: persisted.current,
        uncertain: uncertain.current,
        leavePending: leavingJson.current !== null,
      })
    ) {
      // 복구한 뒤 되돌려 서버와 같아졌다 — 복구해 온 백업도 은퇴시킨다.
      retireBackups();
      setState('saved');
      return ackUpdatedAt.current;
    }
    const { req, body } = nextRequest();
    setState('saving');
    inflightJson.current = body;
    const outcome = await putDraft(courseId, req, false);
    if (inflightJson.current === body) inflightJson.current = null;

    if (outcome.kind === 'ok') {
      acknowledge(body, outcome.updatedAt, req.seq);
      setError(null);
      if (JSON.stringify(latest.current) === savedJson.current) {
        setState('saved');
      } else {
        // 보내는 동안 바뀌었다(되돌린 경우 포함 — 변경 감지 effect는 저장본과 같아 보여
        // 예약하지 않았을 수 있다). 여기서 직접 다음 저장을 건다.
        setState('dirty');
        scheduleRef.current();
      }
      return ackUpdatedAt.current;
    }
    // 같은 탭의 더 새 저장(떠날 때 보낸 keepalive 등)이 이미 이겼다 — 충돌이 아니다.
    if (outcome.kind === 'stale' && req.seq < ackSeq.current) {
      return ackUpdatedAt.current;
    }
    uncertain.current = true;
    setError(outcome.message);
    setState('error');
    return null;
  }, [courseId, acknowledge, nextRequest, retireBackups]);

  const save = useCallback((): Promise<string | null> => {
    const next = queue.current.then(saveNow, saveNow);
    queue.current = next;
    return next;
  }, [saveNow]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    // 바꾸기 확인 전에는 자동저장을 걸지 않는다(상태만 '저장 안 됨'으로 남는다).
    if (awaitingReplace.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      void save();
    }, DEBOUNCE_MS);
  }, [save]);
  scheduleRef.current = schedule;

  // 깨진 초안 대신 연 내용은 서버와 다르다 — '저장 안 됨'으로 표시하되 저장은 확인 뒤에 한다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 마운트 시 1회
  useEffect(() => {
    if (initialInvalid) setState('dirty');
  }, [courseId]);

  /** 운영자가 확인했다 — 지금 화면으로 깨진 초안을 바꾼다(다음 저장부터 서버에 쓴다). */
  const confirmReplace = useCallback(() => {
    awaitingReplace.current = false;
    replaceUnsaved.current = true;
    setReplacePending(false);
    setError(null);
    setState('dirty');
    schedule();
  }, [schedule]);

  // 변경 감지 → 디바운스 저장.
  useEffect(() => {
    if (JSON.stringify(page) === savedJson.current) return;
    setState((s) => (s === 'saving' ? s : 'dirty'));
    schedule();
  }, [page, schedule]);

  // 떠나는 순간 남은 변경을 **바로** 보낸다(대기열을 기다리지 않는다 — 위 설명 참조).
  const flushOnLeave = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const current = JSON.stringify(latest.current);
    const settled = isSettledOnLeave({
      current,
      saved: savedJson.current,
      persisted: persisted.current,
      uncertain: uncertain.current,
      // 떠날 때 보낸 keepalive도 아직 커밋될 수 있다(뒤로가기 캐시로 돌아와 되돌린 경우).
      inflight: inflightJson.current !== null || leavingJson.current !== null,
      replaceUnsaved: replaceUnsaved.current,
    });
    if (settled) {
      // 서버와 맞춰진 채로 떠난다 — 이 탭이 전에 남긴 백업(예: 한도 초과로 keepalive를 생략하고
      // 떠났다가 뒤로가기로 돌아와 되돌린 경우)은 낡았으니 지운다. 복구해 와서 되돌린 백업도
      // 함께 은퇴시킨다. 다른 탭의 백업은 키가 다르다.
      retireBackups();
      return;
    }
    if (current === leavingJson.current) return;
    // keepalive가 실패해도(64KiB 초과·네트워크) 다음에 열 때 복구할 수 있게 먼저 백업한다.
    writeBackup(ownKey, current, ackUpdatedAt.current, session.current as string);
    // 깨진 초안을 바꾸기 전이면 서버에는 보내지 않는다 — 백업만 남긴다.
    if (awaitingReplace.current) return;
    const { req, body } = nextRequest();
    // keepalive는 본문 한도가 있다. 넘으면 일반 요청으로 보낸다 — 백업은 저장 공간이 없거나
    // 막혀 있으면 조용히 실패하므로 그것만 믿고 건너뛰면 아무것도 남지 않는다. 앱 내부 이동
    // (언마운트)은 문서가 살아 있어 일반 요청도 끝까지 간다. 탭을 닫는 경우는 저장 전 이탈
    // 경고(beforeunload)가 먼저 막는다.
    const fits = new TextEncoder().encode(JSON.stringify(req)).length <= KEEPALIVE_MAX_BYTES;
    leavingJson.current = current;
    void putDraft(courseId, req, fits).then((outcome) => {
      if (outcome.kind === 'ok') acknowledge(body, outcome.updatedAt, req.seq);
      // 같은 탭의 더 새 저장(돌아와서 다시 보낸 저장)이 이미 이겼다 — 실패가 아니다.
      else if (!(outcome.kind === 'stale' && req.seq < ackSeq.current)) uncertain.current = true;
      if (leavingJson.current === body) leavingJson.current = null;
      // 뒤로가기 캐시로 돌아와 이 응답 전에 화면을 고쳤거나 되돌렸다면(변경 감지는 그때의
      // 저장본과 같아 보여 건너뛰었을 수 있다) 지금 화면을 다시 맞춘다. 페이지가 정말 사라졌다면
      // 타이머는 돌지 않는다.
      if (JSON.stringify(latest.current) !== savedJson.current || uncertain.current) {
        setState('dirty');
        scheduleRef.current();
      } else {
        setState('saved');
      }
    });
  }, [courseId, ownKey, acknowledge, nextRequest, retireBackups]);

  /**
   * 화면을 떠난 뒤(언마운트)에 도착한 변경 — 예: 떠나기 전에 시작한 사진 업로드가 끝났다.
   * 화면 상태는 더 이상 없으므로 마지막 본문에 적용해, 떠날 때와 같은 경로(백업 + 같은 세션의
   * 다음 순번 저장)로 보낸다. 모두 ref라 언마운트 뒤에도 동작한다.
   */
  const applyAfterLeave = useCallback(
    (update: (page: CoursePage) => CoursePage) => {
      latest.current = update(latest.current);
      flushOnLeave();
    },
    [flushOnLeave],
  );

  /** 백업 하나를 화면에 올린다. 지금 복구해 둔 다른 백업은 후보 목록으로 되돌린다. */
  const adoptBackup = useCallback((key: string, body: string): boolean => {
    let restored: CoursePage | null = null;
    try {
      restored = parseCoursePage(JSON.parse(body));
    } catch {
      restored = null;
    }
    if (!restored) return false;
    const previous = restoredBackup.current;
    restoredBackup.current = { key, body };
    setOtherBackups((list) => {
      const rest = list.filter((b) => b.key !== key);
      if (!previous || previous.key === key) return rest;
      const saved = readBackup(previous.key);
      return saved ? [...rest, { key: previous.key, savedAt: saved.savedAt, stale: false }] : rest;
    });
    // 화면에 올리면 변경 감지가 자동저장을 건다. 백업은 그 저장이 확인될 때 지운다.
    restoreRef.current(restored);
    return true;
  }, []);

  // 열 때 한 번 — 지난번에 저장하지 못하고 떠난 변경이 브라우저에 남아 있으면 복구한다.
  // 처음 열 때의 서버 초안(initialUpdatedAt·initialSession·savedJson 초기값)을 기준으로 한 번만 판정한다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 마운트 시 1회 판정
  useEffect(() => {
    removeLegacyBackups(courseId);
    const listed = listBackups(ownerId, courseId);
    const seen = new Map(listed.map((b) => [b.key, b.raw]));
    const plan = planRestore(listed, {
      updatedAt: initialUpdatedAt,
      session: initialSession,
      json: savedJson.current,
    });
    for (const key of plan.drop) removeBackupIfUnchanged(key, seen.get(key) ?? null);
    setOtherBackups(
      plan.others.map((e) => ({ key: e.key, savedAt: e.backup.savedAt, stale: e.stale })),
    );
    if (plan.restore && adoptBackup(plan.restore.key, plan.restore.backup.body)) {
      toast({ tone: 'info', message: '저장되지 않았던 상세페이지 수정을 복구했습니다.' });
    } else if (plan.restore) {
      removeBackupIfUnchanged(plan.restore.key, seen.get(plan.restore.key) ?? null);
    }
  }, [ownerId, courseId]);

  /**
   * 다른 사본으로 바꾼다 — 먼저 지금 화면을 저장하고 사본으로도 남겨 다시 고를 수 있게 한다.
   * `uploadsPending`은 저장을 기다린 뒤 다시 묻는다 — 그 사이 시작된 사진 업로드가 끝나면
   * 바꾼 사본 쪽에 붙어 버리므로, 진행 중이면 바꾸지 않는다.
   */
  const applyOtherBackup = useCallback(
    async (key: string, uploadsPending?: () => boolean): Promise<void> => {
      const body = readBackupBody(key);
      if (!body) {
        setOtherBackups((list) => list.filter((b) => b.key !== key));
        return;
      }
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      const revision = await save();
      if (!revision) return;
      if (uploadsPending?.()) {
        setError(
          '사진을 올리는 중이라 사본을 바꾸지 않았습니다. 업로드가 끝난 뒤 다시 골라 주세요.',
        );
        return;
      }
      // 서버 초안은 한 행뿐이다 — 바꾼 사본이 자동저장되면 지금 화면은 서버에서도 사라진다.
      // 그래서 바꾸기 전에 지금 화면을 새 사본(별도 세션 키)으로 남겨 목록에서 다시 고를 수 있게 한다.
      // 세션을 새로 만드는 이유: 이 탭 세션으로 남기면 다음에 열 때 '같은 탭의 선행 저장'으로 보고
      // 자동 복구해 바꾼 내용을 도로 덮는다.
      const outgoing = JSON.stringify(latest.current);
      const existing = listBackups(ownerId, courseId)
        .map((b) => parseDraftBackup(b.raw)?.body)
        .filter((b): b is string => typeof b === 'string');
      if (needsSnapshot(outgoing, body, existing)) {
        const snapshotSession = randomId();
        const snapshotKey = draftBackupKey(ownerId, courseId, snapshotSession);
        writeBackup(snapshotKey, outgoing, revision, snapshotSession);
        const written = readBackup(snapshotKey);
        // 저장 공간이 없어 사본을 못 남겼다 — 지금 화면을 잃게 되므로 바꾸지 않는다.
        if (!written) {
          setError(
            '브라우저 저장 공간이 부족해 지금 화면을 사본으로 남기지 못했습니다. 바꾸지 않았습니다.',
          );
          return;
        }
        setOtherBackups((list) => [
          ...list,
          { key: snapshotKey, savedAt: written.savedAt, stale: false },
        ]);
      }
      if (!adoptBackup(key, body)) {
        removeBackup(key);
        setOtherBackups((list) => list.filter((b) => b.key !== key));
      }
    },
    [ownerId, courseId, adoptBackup, save],
  );

  /**
   * 운영자가 고른 사본을 버린다 — 확인 창에 보였던 그 버전(savedAt)일 때만. 확인 창이 열려 있는
   * 동안 원래 탭이 같은 키에 더 새 수정을 써 넣었을 수 있다. 그러면 지우지 않고 목록을 새 버전으로
   * 고친 뒤 false를 돌려준다(호출부가 안내한다).
   */
  const discardOtherBackup = useCallback((key: string, savedAt: number): boolean => {
    const current = readBackup(key);
    if (current && current.savedAt !== savedAt) {
      setOtherBackups((list) =>
        list.map((b) => (b.key === key ? { ...b, savedAt: current.savedAt } : b)),
      );
      return false;
    }
    removeBackup(key);
    setOtherBackups((list) => list.filter((b) => b.key !== key));
    return true;
  }, []);

  useEffect(() => {
    // 뒤로가기 캐시에서 되살아났는데 떠날 때 보낸 저장이 실패했다면 다시 저장한다.
    const onPageShow = (e: PageTransitionEvent) => {
      if (
        e.persisted &&
        (JSON.stringify(latest.current) !== savedJson.current || uncertain.current)
      ) {
        setState('dirty');
        schedule();
      }
    };
    window.addEventListener('pagehide', flushOnLeave);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pagehide', flushOnLeave);
      window.removeEventListener('pageshow', onPageShow);
      flushOnLeave();
    };
  }, [flushOnLeave, schedule]);

  // 저장 전 이탈 경고.
  useEffect(() => {
    if (state === 'saved') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [state]);

  /**
   * 게시·미리보기 직전의 저장. 돌려주는 버전이 **지금 화면 그대로의 본문**이어야 한다 — 저장을
   * 기다리는 동안 고친 내용이 있으면 그 저장 응답의 버전은 옛 본문의 것이다. 그래서 화면과 확인된
   * 저장본이 같아질 때까지 다시 저장한다. 계속 고치는 중이라 끝내 맞지 않으면 null(실패)이다.
   */
  const flush = useCallback(async (): Promise<string | null> => {
    for (let attempt = 0; attempt < FLUSH_MAX_ATTEMPTS; attempt++) {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      const revision = await save();
      if (!revision) return null;
      if (coversCurrent(JSON.stringify(latest.current), savedJson.current, uncertain.current)) {
        return revision;
      }
    }
    setError(
      '저장하는 동안 내용이 계속 바뀌어 마치지 못했습니다. 잠시 손을 뗀 뒤 다시 시도해 주세요.',
    );
    return null;
  }, [save]);

  return {
    state,
    error,
    draftUpdatedAt,
    flush,
    retry: flush,
    otherBackups,
    applyOtherBackup,
    discardOtherBackup,
    replacePending,
    confirmReplace,
    applyAfterLeave,
  };
}
