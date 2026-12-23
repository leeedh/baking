import { describe, expect, it } from 'vitest';
import {
  allowDraftBackups,
  blockDraftBackups,
  decideDraftRestore,
  draftBackupKey,
  draftBackupPrefix,
  draftBackupsBlocked,
  isDraftBackupKey,
  isLegacyDraftBackupKey,
  needsSnapshot,
  parseDraftBackup,
  planRestore,
} from './draft-backup';

const T1 = '2026-12-21T05:00:00.123456+00:00';
const T2 = '2026-12-21T05:00:00.123457+00:00';
const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const b = (body: string, base: string | null, session: string, savedAt = 1) => ({
  body,
  base,
  session,
  savedAt,
});

describe('decideDraftRestore', () => {
  it('백업이 없으면 아무것도 하지 않는다', () => {
    expect(decideDraftRestore(null, { updatedAt: T1, session: null, json: '{}' })).toBe('none');
  });

  it('같은 초안에서 출발한 미저장 수정은 복구한다', () => {
    expect(
      decideDraftRestore(b('{"v":2}', T1, ME), { updatedAt: T1, session: OTHER, json: '{"v":1}' }),
    ).toBe('restore');
    expect(
      decideDraftRestore(b('{"v":2}', null, ME), { updatedAt: null, session: null, json: '{}' }),
    ).toBe('restore');
  });

  it('서버에 이미 같은 내용이 있으면 지운다', () => {
    expect(
      decideDraftRestore(b('{"v":2}', T1, ME), { updatedAt: T2, session: ME, json: '{"v":2}' }),
    ).toBe('discard-same');
  });

  it('A→B(저장 중)→C로 떠났고 B만 커밋됐다 — 같은 탭의 저장이므로 C를 복구한다', () => {
    expect(
      decideDraftRestore(b('{"v":"C"}', T1, ME), { updatedAt: T2, session: ME, json: '{"v":"B"}' }),
    ).toBe('restore');
  });

  it('그 사이 다른 창이 저장했으면(마이크로초만 달라도) 덮지 않는다', () => {
    expect(
      decideDraftRestore(b('{"v":2}', T1, ME), { updatedAt: T2, session: OTHER, json: '{"v":3}' }),
    ).toBe('discard-stale');
    expect(
      decideDraftRestore(b('{"v":2}', T1, ME), { updatedAt: T2, session: null, json: '{"v":3}' }),
    ).toBe('discard-stale');
  });
});

describe('planRestore', () => {
  const server = { updatedAt: T1, session: null, json: '{"v":0}' };
  const entry = (session: string, backup: ReturnType<typeof b> | string | null) => ({
    key: draftBackupKey('u1', 'c1', session),
    raw: backup === null ? null : typeof backup === 'string' ? backup : JSON.stringify(backup),
  });

  it('두 탭이 같은 초안에서 각자 남긴 사본은 둘 다 보존한다 — 최근 것을 올리고 나머지는 남긴다', () => {
    const plan = planRestore(
      [entry(ME, b('{"v":"mine"}', T1, ME, 10)), entry(OTHER, b('{"v":"other"}', T1, OTHER, 20))],
      server,
    );
    expect(plan.restore?.backup.body).toBe('{"v":"other"}');
    expect(plan.others.map((e) => e.backup.body)).toEqual(['{"v":"mine"}']);
    expect(plan.drop).toEqual([]);
  });

  it('깨진 백업과 서버와 같은 백업만 지운다', () => {
    const plan = planRestore(
      [entry('broken', 'not json'), entry('same', b('{"v":0}', T1, 'same'))],
      server,
    );
    expect(plan.restore).toBeNull();
    expect(plan.drop).toHaveLength(2);
  });

  it('다른 창 저장에 밀린 사본은 자동으로 올리지도, 지우지도 않는다', () => {
    const plan = planRestore([entry('stale', b('{"v":9}', T2, 'stale'))], server);
    expect(plan.restore).toBeNull();
    expect(plan.drop).toEqual([]);
    expect(plan.others.map((e) => [e.backup.body, e.stale])).toEqual([['{"v":9}', true]]);
  });

  it('최근 사본을 복구·저장한 뒤 새로고침해도 고르지 않은 사본은 남는다', () => {
    // 복구한 사본이 저장돼 서버가 새 버전(T2)·새 세션이 됐다. 옛 사본은 이제 어느 조건에도 안 맞는다.
    const after = { updatedAt: T2, session: 'new-tab', json: '{"v":"other"}' };
    const plan = planRestore([entry(ME, b('{"v":"mine"}', T1, ME, 10))], after);
    expect(plan.drop).toEqual([]);
    expect(plan.others.map((e) => e.backup.body)).toEqual(['{"v":"mine"}']);
  });

  it('키는 운영자·클래스별 접두사 + 세션이다', () => {
    expect(draftBackupKey('u1', 'c1', ME).startsWith(draftBackupPrefix('u1', 'c1'))).toBe(true);
    expect(draftBackupKey('u1', 'c1', ME)).not.toBe(draftBackupKey('u1', 'c1', OTHER));
    // 다른 운영자의 사본은 이 운영자의 목록에 잡히지 않는다.
    expect(draftBackupKey('u2', 'c1', ME).startsWith(draftBackupPrefix('u1', 'c1'))).toBe(false);
  });

  it('옛 키(운영자 없음)만 옛 키로 본다 — 새 키와 겹치지 않는다', () => {
    expect(isLegacyDraftBackupKey('course-page-draft-backup:c1', 'c1')).toBe(true);
    expect(isLegacyDraftBackupKey(`course-page-draft-backup:c1:${ME}`, 'c1')).toBe(true);
    expect(isLegacyDraftBackupKey(draftBackupKey('u1', 'c1', ME), 'c1')).toBe(false);
    expect(isLegacyDraftBackupKey('course-page-draft-backup:c2', 'c1')).toBe(false);
  });

  it('로그아웃 때 지울 키 — 상세페이지 백업만, 형식·운영자 무관', () => {
    expect(isDraftBackupKey(draftBackupKey('u1', 'c1', ME))).toBe(true);
    expect(isDraftBackupKey('course-page-draft-backup:c1')).toBe(true);
    expect(isDraftBackupKey('sb-xyz-auth-token')).toBe(false);
  });
});

describe('로그아웃 뒤 백업 쓰기 차단', () => {
  it('로그아웃이 닫고 다시 로그인하면 연다', () => {
    expect(draftBackupsBlocked()).toBe(false);
    blockDraftBackups();
    expect(draftBackupsBlocked()).toBe(true);
    allowDraftBackups();
    expect(draftBackupsBlocked()).toBe(false);
  });
});

describe('parseDraftBackup', () => {
  it('형식이 맞는 것만 읽는다', () => {
    expect(parseDraftBackup(JSON.stringify(b('{}', T1, ME, 5)))).toEqual(b('{}', T1, ME, 5));
    expect(parseDraftBackup(JSON.stringify(b('{}', null, ME, 5)))).toEqual(b('{}', null, ME, 5));
    expect(parseDraftBackup(null)).toBeNull();
    expect(parseDraftBackup('not json')).toBeNull();
    expect(
      parseDraftBackup(JSON.stringify({ body: 1, base: T1, session: ME, savedAt: 1 })),
    ).toBeNull();
  });

  it('세션이나 시각이 없는 옛 형식 백업은 버린다', () => {
    expect(parseDraftBackup(JSON.stringify({ body: '{}', base: T1 }))).toBeNull();
    expect(parseDraftBackup(JSON.stringify({ body: '{}', base: T1, session: ME }))).toBeNull();
  });
});

describe('needsSnapshot', () => {
  it('바꾸기 전 지금 화면을 남긴다 — 서버 초안 한 행은 바꾼 사본이 곧 덮는다', () => {
    expect(needsSnapshot('{"a":1}', '{"b":2}', [])).toBe(true);
  });
  it('같은 본문의 사본이 이미 브라우저에 있으면 또 남기지 않는다', () => {
    expect(needsSnapshot('{"a":1}', '{"b":2}', ['{"a":1}'])).toBe(false);
  });
  it('바꿀 대상과 지금 화면이 같으면 남길 필요가 없다', () => {
    expect(needsSnapshot('{"a":1}', '{"a":1}', [])).toBe(false);
  });
});
