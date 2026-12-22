import { describe, expect, it } from 'vitest';
import { canSkipSave, coversCurrent, isSettledOnLeave } from './autosave-policy';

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

describe('coversCurrent', () => {
  it('저장 응답을 기다리는 동안 고쳤다면 그 버전은 지금 화면을 대표하지 않는다', () => {
    expect(coversCurrent('{"b":2}', '{"a":1}', false)).toBe(false);
  });
  it('화면이 확인된 저장본과 같으면 그 버전을 게시·미리보기에 쓴다', () => {
    expect(coversCurrent('{"a":1}', '{"a":1}', false)).toBe(true);
  });
  it('마지막 저장이 불확실하면 대표하지 않는다', () => {
    expect(coversCurrent('{"a":1}', '{"a":1}', true)).toBe(false);
  });
});
