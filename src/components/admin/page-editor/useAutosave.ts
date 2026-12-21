'use client';

import { readError } from '@/lib/api/read-error';
import type { CoursePage } from '@/lib/course-page/schema';
import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

const DEBOUNCE_MS = 1000;

/**
 * 페이지를 떠나는 중에도 끝까지 전송되는 저장 요청. 성공하면 서버가 찍은 시각을,
 * 실패하면 null을 돌려준다. 본문이 64KB를 넘으면 브라우저가 거부하는데, 그때는
 * beforeunload 경고가 대비책이다.
 */
async function sendKeepalive(courseId: string, body: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/admin/courses/${courseId}/page`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    });
    if (!res.ok) return null;
    return ((await res.json()) as { updatedAt: string }).updatedAt;
  } catch {
    return null;
  }
}

/**
 * 상세페이지 초안 자동저장.
 *
 * - 마지막 변경 후 1초 동안 손을 떼면 PUT한다. 요청은 한 줄로 세워 겹쳐 보내지 않는다
 *   (늦게 도착한 옛 요청이 새 내용을 덮는 일을 막는다). 응답이 온 뒤 화면이 그 본문과
 *   다르면 — 보내는 동안 고쳤거나 **원래대로 되돌렸어도** — 저장을 한 번 더 예약한다.
 * - `flush()`는 대기 중인 저장을 즉시 끝내고, 서버가 확인한 초안 시각(실패면 null)을
 *   돌려준다. 게시는 이 시각을 함께 보내 **다른 탭이 그 사이 저장한 초안을 게시하지 않는다**.
 * - 저장되지 않은 변경이 있으면 창을 닫을 때 브라우저 경고를 띄운다.
 * - 화면을 떠날 때(앱 내부 링크 이동 → 언마운트, 탭 닫기 → pagehide) 남은 변경을
 *   `keepalive` 요청으로 보낸다. 앱 내부 이동에는 beforeunload가 뜨지 않아서다. 이 요청도
 *   **성공 응답을 받은 뒤에만** 저장본으로 친다 — 뒤로가기 캐시로 편집기가 되살아났을 때
 *   실패한 내용을 저장된 것으로 오인하지 않게.
 *
 * 저장은 courses가 아니라 course_page_drafts만 쓰므로 공개 화면은 흔들리지 않는다.
 */
export function useAutosave(courseId: string, page: CoursePage, initialUpdatedAt: string | null) {
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const [draftUpdatedAt, setDraftUpdatedAt] = useState(initialUpdatedAt);

  const latest = useRef(page);
  latest.current = page;
  // 서버가 확인해 준 마지막 본문과 그 시각. 응답을 받은 뒤에만 갱신한다.
  const savedJson = useRef(JSON.stringify(page));
  const ackUpdatedAt = useRef(initialUpdatedAt);
  // 서버에 초안 행이 있는가. 내용이 같아도 행이 없으면 저장해야 게시가 복사할 대상이 생긴다.
  const persisted = useRef(initialUpdatedAt !== null);
  // 떠나면서 보낸(응답 대기 중인) 본문 — pagehide 뒤 언마운트가 같은 본문을 또 보내지 않게.
  const leavingJson = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<string | null>>(Promise.resolve(initialUpdatedAt));

  const acknowledge = useCallback((body: string, updatedAt: string) => {
    savedJson.current = body;
    ackUpdatedAt.current = updatedAt;
    persisted.current = true;
    setDraftUpdatedAt(updatedAt);
  }, []);

  // 순환 참조(saveNow ↔ schedule)를 ref로 끊는다.
  const scheduleRef = useRef<() => void>(() => {});

  const saveNow = useCallback(async (): Promise<string | null> => {
    const body = JSON.stringify(latest.current);
    if (body === savedJson.current && persisted.current) {
      setState('saved');
      return ackUpdatedAt.current;
    }
    setState('saving');
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/page`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      if (!res.ok) {
        setError(await readError(res));
        setState('error');
        return null;
      }
      const json = (await res.json()) as { updatedAt: string };
      acknowledge(body, json.updatedAt);
      setError(null);
      if (JSON.stringify(latest.current) === body) {
        setState('saved');
      } else {
        // 보내는 동안 바뀌었다(되돌린 경우 포함 — 변경 감지 effect는 저장본과 같아 보여
        // 예약하지 않았을 수 있다). 여기서 직접 다음 저장을 건다.
        setState('dirty');
        scheduleRef.current();
      }
      return json.updatedAt;
    } catch {
      setError('초안을 저장하지 못했습니다. 네트워크 상태를 확인해 주세요.');
      setState('error');
      return null;
    }
  }, [courseId, acknowledge]);

  const save = useCallback((): Promise<string | null> => {
    const next = queue.current.then(saveNow, saveNow);
    queue.current = next;
    return next;
  }, [saveNow]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void save();
    }, DEBOUNCE_MS);
  }, [save]);
  scheduleRef.current = schedule;

  // 변경 감지 → 디바운스 저장.
  useEffect(() => {
    if (JSON.stringify(page) === savedJson.current) return;
    setState((s) => (s === 'saving' ? s : 'dirty'));
    schedule();
  }, [page, schedule]);

  // 떠나는 순간 남은 변경을 보낸다 — 디바운스 대기 중이거나 저장 중에 또 바뀐 내용.
  // 저장 중인 요청이 있으면 그 뒤에 보낸다(앱 내부 이동에서는 JS가 살아 있어 대기열이 이어진다).
  const flushOnLeave = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const body = JSON.stringify(latest.current);
    if (body === savedJson.current || body === leavingJson.current) return;
    leavingJson.current = body;
    const send = async () => {
      // 앞선 저장이 이미 같은 본문을 저장했으면 다시 보내지 않는다.
      if (body === savedJson.current) {
        leavingJson.current = null;
        return ackUpdatedAt.current;
      }
      const updatedAt = await sendKeepalive(courseId, body);
      if (updatedAt) acknowledge(body, updatedAt);
      if (leavingJson.current === body) leavingJson.current = null;
      return updatedAt;
    };
    queue.current = queue.current.then(send, send);
  }, [courseId, acknowledge]);

  useEffect(() => {
    // 뒤로가기 캐시에서 되살아났는데 떠날 때 보낸 저장이 실패했다면 다시 저장한다.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && JSON.stringify(latest.current) !== savedJson.current) {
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

  const flush = useCallback(async (): Promise<string | null> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    return save();
  }, [save]);

  return { state, error, draftUpdatedAt, flush, retry: flush };
}
