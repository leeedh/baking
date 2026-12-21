'use client';

import { readError } from '@/lib/api/read-error';
import type { CoursePage } from '@/lib/course-page/schema';
import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

const DEBOUNCE_MS = 1000;

/**
 * 상세페이지 초안 자동저장.
 *
 * - 마지막 변경 후 1초 동안 손을 떼면 PUT한다. 저장 중에 또 바뀌면 끝난 뒤 한 번 더 보낸다
 *   (요청을 겹쳐 보내지 않는다 — 늦게 도착한 옛 요청이 새 내용을 덮는 일을 막는다).
 * - `flush()`는 대기 중인 저장을 즉시 끝내고 성공 여부를 돌려준다. 게시 직전에 부른다 —
 *   게시는 서버에 저장된 초안을 복사하므로, 화면에만 있는 변경은 게시되지 않는다.
 * - 저장되지 않은 변경이 있으면 창을 닫을 때 브라우저 경고를 띄운다.
 *
 * 저장은 courses가 아니라 course_page_drafts만 쓰므로 공개 화면은 흔들리지 않는다.
 */
export function useAutosave(courseId: string, page: CoursePage, initialUpdatedAt: string | null) {
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const [draftUpdatedAt, setDraftUpdatedAt] = useState(initialUpdatedAt);

  const latest = useRef(page);
  latest.current = page;
  const savedJson = useRef(JSON.stringify(page));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 저장 요청은 한 줄로 세운다 — 앞 요청이 끝난 뒤에 다음 요청이 현재 내용을 다시 읽는다.
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

  const saveNow = useCallback(async (): Promise<boolean> => {
    const body = JSON.stringify(latest.current);
    if (body === savedJson.current) {
      setState('saved');
      return true;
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
        return false;
      }
      const json = (await res.json()) as { updatedAt: string };
      savedJson.current = body;
      setDraftUpdatedAt(json.updatedAt);
      setError(null);
      // 보내는 동안 또 바뀌었으면 dirty로 남겨 다음 타이머가 이어받게 한다.
      setState(JSON.stringify(latest.current) === body ? 'saved' : 'dirty');
      return true;
    } catch {
      setError('초안을 저장하지 못했습니다. 네트워크 상태를 확인해 주세요.');
      setState('error');
      return false;
    }
  }, [courseId]);

  const save = useCallback((): Promise<boolean> => {
    const next = queue.current.then(saveNow, saveNow);
    queue.current = next;
    return next;
  }, [saveNow]);

  // 변경 감지 → 디바운스 저장.
  useEffect(() => {
    if (JSON.stringify(page) === savedJson.current) return;
    setState((s) => (s === 'saving' ? s : 'dirty'));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void save();
    }, DEBOUNCE_MS);
  }, [page, save]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // 저장 전 이탈 경고.
  useEffect(() => {
    if (state === 'saved') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [state]);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    return save();
  }, [save]);

  return { state, error, draftUpdatedAt, flush, retry: flush };
}
