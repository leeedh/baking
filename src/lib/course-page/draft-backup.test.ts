import { describe, expect, it } from 'vitest';
import { decideDraftRestore, parseDraftBackup } from './draft-backup';

const T1 = '2026-12-21T05:00:00.123456+00:00';
const T2 = '2026-12-21T05:00:00.123457+00:00';

describe('decideDraftRestore', () => {
  it('백업이 없으면 아무것도 하지 않는다', () => {
    expect(decideDraftRestore(null, T1, '{}')).toBe('none');
  });

  it('같은 초안에서 출발한 미저장 수정은 복구한다', () => {
    expect(decideDraftRestore({ body: '{"v":2}', base: T1 }, T1, '{"v":1}')).toBe('restore');
    // 초안이 없던 상태에서 시작했고 지금도 없다.
    expect(decideDraftRestore({ body: '{"v":2}', base: null }, null, '{"v":1}')).toBe('restore');
  });

  it('서버에 이미 같은 내용이 있으면 지운다', () => {
    expect(decideDraftRestore({ body: '{"v":2}', base: T1 }, T2, '{"v":2}')).toBe('discard-same');
  });

  it('그 사이 다른 창이 저장했으면(마이크로초만 달라도) 덮지 않는다', () => {
    expect(decideDraftRestore({ body: '{"v":2}', base: T1 }, T2, '{"v":3}')).toBe('discard-stale');
    expect(decideDraftRestore({ body: '{"v":2}', base: null }, T1, '{"v":3}')).toBe(
      'discard-stale',
    );
  });
});

describe('parseDraftBackup', () => {
  it('형식이 맞는 것만 읽는다', () => {
    expect(parseDraftBackup(JSON.stringify({ body: '{}', base: T1 }))).toEqual({
      body: '{}',
      base: T1,
    });
    expect(parseDraftBackup(JSON.stringify({ body: '{}', base: null }))).toEqual({
      body: '{}',
      base: null,
    });
    expect(parseDraftBackup(null)).toBeNull();
    expect(parseDraftBackup('not json')).toBeNull();
    expect(parseDraftBackup(JSON.stringify({ body: 1, base: T1 }))).toBeNull();
    expect(parseDraftBackup(JSON.stringify({ body: '{}' }))).toBeNull();
  });
});
