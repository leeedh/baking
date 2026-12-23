/**
 * 자동저장의 "보내지 않아도 되는가" 판정. 훅(`useAutosave`)에서 분리해 테스트한다.
 *
 * `uncertain`: 마지막 저장 시도가 실패해 서버가 그 본문을 커밋했는지 모르는 상태. 응답만
 * 잃었을 수 있으므로, 화면이 마지막 **확인된** 저장본과 같아 보여도 서버에는 다른 본문이
 * 있을 수 있다 — 이때는 지름길을 쓰지 않고 실제로 다시 보낸다.
 */
export type SyncSnapshot = {
  /** 지금 화면의 본문 JSON. */
  current: string;
  /** 서버가 마지막으로 확인해 준 본문 JSON. */
  saved: string;
  /** 서버에 초안 행이 있는가. */
  persisted: boolean;
  /** 마지막 저장 시도가 실패했다. */
  uncertain: boolean;
};

/**
 * 일반 저장을 건너뛰어도 되는가.
 *
 * `leavePending`: 떠날 때 보낸 저장(keepalive)의 응답을 아직 못 받았다. 뒤로가기 캐시로 돌아와
 * 확인된 저장본(A)으로 되돌렸어도, 떠날 때 보낸 B가 나중에 커밋되면 서버에는 B가 남는다 —
 * 건너뛰고 A의 버전을 돌려주면 게시가 같은 탭인데도 충돌로 실패한다. 그래서 더 큰 순번으로
 * A를 실제로 다시 보낸다(서버는 같은 세션을 순번으로 판정하므로 B가 늦게 와도 지지 않는다).
 */
export function canSkipSave(s: SyncSnapshot & { leavePending: boolean }): boolean {
  return s.current === s.saved && s.persisted && !s.uncertain && !s.leavePending;
}

/**
 * 떠날 때 백업·keepalive 없이 그냥 떠나도 되는가(진행 중인 저장이 있으면 안 된다).
 *
 * `replaceUnsaved`: 깨진 초안을 화면의 대체 내용으로 바꾸기로 확인했지만 아직 서버에 쓰지 못했다.
 * 그 대체 내용은 화면의 "저장본"과 같아 보여도 서버에 없으므로 보내야 한다. 손대지 않은 새
 * 클래스(초안 행 없음)는 이 표시가 없어 그냥 떠난다 — `persisted`만으로 판정하면 열어 보기만
 * 해도 빈 초안을 쓰게 된다.
 */
export function isSettledOnLeave(
  s: SyncSnapshot & { inflight: boolean; replaceUnsaved: boolean },
): boolean {
  return s.current === s.saved && !s.inflight && !s.uncertain && !s.replaceUnsaved;
}

/**
 * flush가 돌려준 버전이 지금 화면을 대표하는가 — 화면이 확인된 저장본과 같고, 마지막 저장의
 * 결과가 불확실하지 않을 때만. 저장을 기다리는 동안 고쳤다면 그 버전은 옛 본문의 것이다.
 */
export function coversCurrent(current: string, saved: string, uncertain: boolean): boolean {
  return current === saved && !uncertain;
}
