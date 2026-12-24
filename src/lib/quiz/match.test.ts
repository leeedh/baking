import { describe, expect, it } from 'vitest';
import { pickQuizCourse } from './match';

const courses = [
  { id: 'macaron', quizLevels: ['beginner'], quizTastes: ['sweet'] },
  { id: 'cookie', quizLevels: ['beginner', 'hobbyist'], quizTastes: ['butter'] },
  { id: 'tart', quizLevels: ['expert'], quizTastes: ['french'] },
  { id: 'new', quizLevels: ['expert'], quizTastes: ['butter'] },
];
const pick = (level: 'beginner' | 'hobbyist' | 'expert', taste: 'sweet' | 'butter' | 'french') =>
  pickQuizCourse(courses, { level, taste })?.id;

describe('추천 진단 매칭', () => {
  it('취향과 숙련도가 모두 맞는 강의를 고른다', () => {
    expect(pick('expert', 'butter')).toBe('new');
    expect(pick('hobbyist', 'butter')).toBe('cookie');
  });

  it('취향 일치가 숙련도 일치보다 앞선다', () => {
    expect(pick('expert', 'sweet')).toBe('macaron');
  });

  it('동점이면 목록에서 앞선 강의', () => {
    expect(pick('expert', 'french')).toBe('tart');
    expect(pick('beginner', 'butter')).toBe('cookie');
  });

  it('맞는 것이 없으면 첫 강의, 강의가 없으면 undefined', () => {
    const untagged: Array<{ id: string; quizLevels?: string[] }> = [{ id: 'a' }, { id: 'b' }];
    expect(pickQuizCourse(untagged, { level: 'expert', taste: 'sweet' })?.id).toBe('a');
    expect(pickQuizCourse([], { level: 'expert', taste: 'sweet' })).toBeUndefined();
  });
});
