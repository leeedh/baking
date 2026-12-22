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

/** 일반 저장을 건너뛰어도 되는가. */
export function canSkipSave(s: SyncSnapshot): boolean {
  return s.current === s.saved && s.persisted && !s.uncertain;
}

/** 떠날 때 백업·keepalive 없이 그냥 떠나도 되는가(진행 중인 저장이 있으면 안 된다). */
export function isSettledOnLeave(s: SyncSnapshot & { inflight: boolean }): boolean {
  return s.current === s.saved && !s.inflight && !s.uncertain;
}
