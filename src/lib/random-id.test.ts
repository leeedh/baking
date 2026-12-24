import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { randomId } from './random-id';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('randomId', () => {
  it('randomUUID가 있으면 그대로 쓴다', () => {
    expect(randomId({ getRandomValues: (a) => a, randomUUID: () => 'from-native' })).toBe(
      'from-native',
    );
  });

  it('비보안 컨텍스트(randomUUID 없음)에서도 v4 UUID를 만든다', () => {
    const insecure = { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) };
    const ids = new Set(Array.from({ length: 50 }, () => randomId(insecure)));
    expect(ids.size).toBe(50);
    for (const id of ids) {
      expect(id).toMatch(V4);
      expect(z.guid().safeParse(id).success).toBe(true);
    }
  });

  it('버전·변형 비트를 바이트 값과 무관하게 맞춘다', () => {
    const ones = { getRandomValues: (a: Uint8Array<ArrayBuffer>) => a.fill(0xff) };
    expect(randomId(ones)).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });
});
