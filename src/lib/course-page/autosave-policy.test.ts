import { describe, expect, it } from 'vitest';
import { canSkipSave, isSettledOnLeave } from './autosave-policy';

const base = { current: 'A', saved: 'A', persisted: true, uncertain: false };

describe('canSkipSave', () => {
  it('확인된 저장본과 같고 서버 상태가 확실하면 건너뛴다', () => {
    expect(canSkipSave(base)).toBe(true);
  });

  it('B 저장의 응답을 잃은 뒤 A로 되돌렸다 — 서버에 B가 있을 수 있으니 다시 보낸다', () => {
    expect(canSkipSave({ ...base, uncertain: true })).toBe(false);
  });

  it('내용이 다르거나 초안 행이 없으면 보낸다', () => {
    expect(canSkipSave({ ...base, current: 'B' })).toBe(false);
    expect(canSkipSave({ ...base, persisted: false })).toBe(false);
  });
});

describe('isSettledOnLeave', () => {
  it('확인된 저장본과 같고 진행 중·불확실한 저장이 없으면 그냥 떠난다', () => {
    expect(isSettledOnLeave({ ...base, inflight: false })).toBe(true);
  });

  it('진행 중인 저장이 있거나 마지막 저장이 실패했으면 백업·전송한다', () => {
    expect(isSettledOnLeave({ ...base, inflight: true })).toBe(false);
    expect(isSettledOnLeave({ ...base, inflight: false, uncertain: true })).toBe(false);
    expect(isSettledOnLeave({ ...base, current: 'B', inflight: false })).toBe(false);
  });
});
