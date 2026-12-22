import { describe, expect, it } from 'vitest';
import { decideDraftRestore, ownsBackup, parseDraftBackup } from './draft-backup';

const T1 = '2026-12-21T05:00:00.123456+00:00';
const T2 = '2026-12-21T05:00:00.123457+00:00';
const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

describe('decideDraftRestore', () => {
  it('백업이 없으면 아무것도 하지 않는다', () => {
    expect(decideDraftRestore(null, { updatedAt: T1, session: null, json: '{}' })).toBe('none');
  });

  it('같은 초안에서 출발한 미저장 수정은 복구한다', () => {
    const backup = { body: '{"v":2}', base: T1, session: ME };
    expect(decideDraftRestore(backup, { updatedAt: T1, session: OTHER, json: '{"v":1}' })).toBe(
      'restore',
    );
    // 초안이 없던 상태에서 시작했고 지금도 없다.
    expect(
      decideDraftRestore(
        { body: '{"v":2}', base: null, session: ME },
        { updatedAt: null, session: null, json: '{"v":1}' },
      ),
    ).toBe('restore');
  });

  it('서버에 이미 같은 내용이 있으면 지운다', () => {
    const backup = { body: '{"v":2}', base: T1, session: ME };
    expect(decideDraftRestore(backup, { updatedAt: T2, session: ME, json: '{"v":2}' })).toBe(
      'discard-same',
    );
  });

  it('A→B(저장 중)→C로 떠났고 B만 커밋됐다 — 같은 탭의 저장이므로 C를 복구한다', () => {
    const backup = { body: '{"v":"C"}', base: T1, session: ME };
    expect(decideDraftRestore(backup, { updatedAt: T2, session: ME, json: '{"v":"B"}' })).toBe(
      'restore',
    );
  });

  it('그 사이 다른 창이 저장했으면(마이크로초만 달라도) 덮지 않는다', () => {
    const backup = { body: '{"v":2}', base: T1, session: ME };
    expect(decideDraftRestore(backup, { updatedAt: T2, session: OTHER, json: '{"v":3}' })).toBe(
      'discard-stale',
    );
    expect(
      decideDraftRestore(
        { body: '{"v":2}', base: null, session: ME },
        { updatedAt: T1, session: OTHER, json: '{"v":3}' },
      ),
    ).toBe('discard-stale');
    // 서버 세션을 모르면(옛 행) 같은 탭으로 치지 않는다.
    expect(decideDraftRestore(backup, { updatedAt: T2, session: null, json: '{"v":3}' })).toBe(
      'discard-stale',
    );
  });
});

describe('parseDraftBackup', () => {
  it('형식이 맞는 것만 읽는다', () => {
    expect(parseDraftBackup(JSON.stringify({ body: '{}', base: T1, session: ME }))).toEqual({
      body: '{}',
      base: T1,
      session: ME,
    });
    expect(parseDraftBackup(JSON.stringify({ body: '{}', base: null, session: ME }))).toEqual({
      body: '{}',
      base: null,
      session: ME,
    });
    expect(parseDraftBackup(null)).toBeNull();
    expect(parseDraftBackup('not json')).toBeNull();
    expect(parseDraftBackup(JSON.stringify({ body: 1, base: T1, session: ME }))).toBeNull();
    expect(parseDraftBackup(JSON.stringify({ body: '{}', session: ME }))).toBeNull();
  });

  it('세션이 없는 옛 형식 백업은 버린다', () => {
    expect(parseDraftBackup(JSON.stringify({ body: '{}', base: T1 }))).toBeNull();
  });
});

describe('ownsBackup', () => {
  it('내 탭이 남긴, 방금 확인된 본문의 백업만 지운다', () => {
    expect(ownsBackup({ body: 'B', base: T1, session: ME }, ME, 'B')).toBe(true);
  });

  it('다른 탭의 백업은 늦게 온 내 저장 확인으로 지우지 않는다', () => {
    expect(ownsBackup({ body: 'B', base: T1, session: OTHER }, ME, 'B')).toBe(false);
    expect(ownsBackup({ body: 'C', base: T1, session: OTHER }, ME, 'B')).toBe(false);
  });

  it('내가 그 뒤 더 고친 본문의 백업은 남긴다', () => {
    expect(ownsBackup({ body: 'C', base: T1, session: ME }, ME, 'B')).toBe(false);
  });
});
