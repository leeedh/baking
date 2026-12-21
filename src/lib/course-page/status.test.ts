import { describe, expect, it } from 'vitest';
import { pageStatus } from './status';

describe('상세페이지 게시 상태', () => {
  it('게시한 적이 없으면 none', () => {
    expect(pageStatus(null, null)).toBe('none');
    expect(pageStatus('2026-12-21T01:00:00Z', null)).toBe('none');
  });

  it('게시 뒤에 초안을 고치면 pending', () => {
    expect(pageStatus('2026-12-21T02:00:00Z', '2026-12-21T01:00:00Z')).toBe('pending');
  });

  it('게시 시점이 초안보다 같거나 나중이면 synced', () => {
    expect(pageStatus('2026-12-21T01:00:00Z', '2026-12-21T01:00:00Z')).toBe('synced');
    expect(pageStatus('2026-12-21T01:00:00Z', '2026-12-21T02:00:00Z')).toBe('synced');
    expect(pageStatus(null, '2026-12-21T02:00:00Z')).toBe('synced');
  });

  it('시각을 읽을 수 없으면 게시를 권하는 쪽(pending)으로 기운다', () => {
    expect(pageStatus('not-a-date', '2026-12-21T02:00:00Z')).toBe('pending');
  });
});
