import { describe, expect, it } from 'vitest';
import { moveItem } from './reorder';

describe('항목 순서 변경', () => {
  it('위·아래로 한 칸씩 옮긴다', () => {
    expect(moveItem(['a', 'b', 'c'], 1, 0)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 1, 2)).toEqual(['a', 'c', 'b']);
  });

  it('항목 객체를 통째로 옮겨 en 값이 따라간다', () => {
    const items = [{ ko: '하나', en: 'one' }, { ko: '둘' }];
    expect(moveItem(items, 0, 1)[1]).toBe(items[0]);
  });

  it('범위를 벗어나면 그대로 두고, 원본은 바꾸지 않는다', () => {
    const list = ['a', 'b'];
    expect(moveItem(list, 0, -1)).toBe(list);
    expect(moveItem(list, 1, 2)).toBe(list);
    moveItem(list, 0, 1);
    expect(list).toEqual(['a', 'b']);
  });
});
