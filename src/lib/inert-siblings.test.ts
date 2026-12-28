import { describe, expect, it } from 'vitest';
import { inertSiblings } from './inert-siblings';

const node = (inert = false, exempt = false) => ({
  inert,
  hasAttribute: (name: string) => exempt && name === 'data-inert-exempt',
});

describe('inertSiblings', () => {
  it('자신과 제외 표시가 없는 형제만 inert로 만든다', () => {
    const [main, self, toast] = [node(), node(), node(false, true)];
    inertSiblings([main, self, toast], self);
    expect([main.inert, self.inert, toast.inert]).toEqual([true, false, false]);
  });

  it('되돌리면 이전 값을 복원한다(중첩 모달이 먼저 건 inert를 풀지 않는다)', () => {
    const [already, main, self] = [node(true), node(), node()];
    const restore = inertSiblings([already, main, self], self);
    restore();
    expect([already.inert, main.inert]).toEqual([true, false]);
  });
});
