import { describe, expect, it } from 'vitest';
import { pageStatus, previewMatches, sameRevision, toMicros } from './status';

describe('상세페이지 게시 상태', () => {
  it('게시한 적이 없으면 none', () => {
    expect(pageStatus(null, null)).toBe('none');
    expect(pageStatus('2026-12-21T01:00:00Z', null)).toBe('none');
  });

  it('게시 뒤에 초안을 고치면 pending', () => {
    expect(pageStatus('2026-12-21T02:00:00Z', '2026-12-21T01:00:00Z')).toBe('pending');
  });

  it('게시 시각이 초안 시각과 같을 때만 synced', () => {
    expect(pageStatus('2026-12-21T01:00:00Z', '2026-12-21T01:00:00.000000+00:00')).toBe('synced');
    expect(pageStatus(null, '2026-12-21T02:00:00Z')).toBe('synced');
  });

  it('다른 탭이 더 새 초안을 게시했으면 behind(이 화면의 내용은 게시된 것이 아니다)', () => {
    expect(pageStatus('2026-12-21T01:00:00Z', '2026-12-21T02:00:00Z')).toBe('behind');
    expect(pageStatus('2026-12-21T05:00:00.123456+00:00', '2026-12-21T05:00:00.123457+00:00')).toBe(
      'behind',
    );
  });

  it('시각을 읽을 수 없으면 게시를 권하는 쪽(pending)으로 기운다', () => {
    expect(pageStatus('not-a-date', '2026-12-21T02:00:00Z')).toBe('pending');
  });
});

describe('sameRevision', () => {
  it('같은 시각이면 표기가 달라도 같은 버전이다', () => {
    expect(sameRevision('2026-12-21T05:00:00.123+00:00', '2026-12-21T05:00:00.123Z')).toBe(true);
  });

  it('시각이 다르면(다른 탭이 저장) 다른 버전이다', () => {
    expect(sameRevision('2026-12-21T05:00:00.123Z', '2026-12-21T05:00:00.124Z')).toBe(false);
  });

  it('비었거나 읽을 수 없으면 같다고 보지 않는다', () => {
    expect(sameRevision(null, '2026-12-21T05:00:00Z')).toBe(false);
    expect(sameRevision('2026-12-21T05:00:00Z', '')).toBe(false);
    expect(sameRevision('nope', 'nope')).toBe(false);
  });
});

describe('마이크로초 정밀도', () => {
  it('같은 밀리초 안에서 마이크로초만 달라도 다른 버전이다', () => {
    expect(
      sameRevision('2026-12-21T05:00:00.123456+00:00', '2026-12-21T05:00:00.123457+00:00'),
    ).toBe(false);
    expect(pageStatus('2026-12-21T05:00:00.123457+00:00', '2026-12-21T05:00:00.123456+00:00')).toBe(
      'pending',
    );
  });

  it('자릿수·표기가 달라도 같은 시각이면 같다', () => {
    expect(sameRevision('2026-12-21T05:00:00.1+00:00', '2026-12-21T05:00:00.100000Z')).toBe(true);
    expect(toMicros('2026-12-21T05:00:00Z')).toBe(Date.parse('2026-12-21T05:00:00Z') * 1000);
    expect(toMicros('nope')).toBeNull();
  });
});

describe('previewMatches', () => {
  const T = '2026-12-21T05:00:00.123456+00:00';
  it('버전 없이 연 주소는 최신 초안을 보여 준다', () => {
    expect(previewMatches(undefined, T)).toBe(true);
    expect(previewMatches(null, null)).toBe(true);
  });
  it('편집기가 확인한 버전과 같을 때만 보여 준다', () => {
    expect(previewMatches(T, '2026-12-21T05:00:00.123456Z')).toBe(true);
    expect(previewMatches(T, '2026-12-21T05:00:00.123457+00:00')).toBe(false);
    expect(previewMatches(T, null)).toBe(false);
  });
});
