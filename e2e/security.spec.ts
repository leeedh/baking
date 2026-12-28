import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { courseLessons, resetStudentProgress, studentClient } from './data';
import { loginAsStudent } from './helpers';

// Docs/CodeReview-2026-07.md §12의 #5~#9. 진도 검사는 같은 행을 공유하므로 순서대로 돈다.
test.describe.configure({ mode: 'serial' });

let student: Awaited<ReturnType<typeof studentClient>>;
let lessons: Awaited<ReturnType<typeof courseLessons>>;

test.beforeAll(async () => {
  student = await studentClient();
  lessons = await courseLessons();
  await resetStudentProgress(student.userId);
});

test('#5 시청 없이 완강을 주장해도 완강 처리되지 않는다', async ({ page }) => {
  await loginAsStudent(page);
  const res = await page.request.post('/api/progress', {
    data: { lessonId: lessons.preview.id, watchedSec: 0, completed: true },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).completed).toBe(false);
});

test('#6 부풀린 시청 시간은 차시 길이로 잘린다', async ({ page }) => {
  await loginAsStudent(page);
  const res = await page.request.post('/api/progress', {
    data: { lessonId: lessons.preview.id, watchedSec: 999999 },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).watchedSec).toBe(lessons.preview.duration_sec);
});

test('#7 미수강 차시에는 진도를 쓸 수 없다', async ({ page }) => {
  await loginAsStudent(page);
  const res = await page.request.post('/api/progress', {
    data: { lessonId: lessons.locked.id, watchedSec: 1 },
  });
  expect(res.status()).toBe(403);
  expect((await res.json()).type).toContain('no-access');
});

test('#8 문의를 만들며 답변 필드를 주입할 수 없다', async () => {
  // subject(NOT NULL)를 일부러 뺀다 — 방어가 뚫려도 23502로 실패해 운영 DB에 행이 남지 않는다.
  const { error } = await student.supabase.from('inquiries').insert({
    user_id: student.userId,
    body: 'e2e',
    status: 'answered',
    answer_body: 'e2e',
  });
  expect(error?.code).toBe('42501');
});

test('#9 후기를 다른 강좌로 옮길 수 없다', async () => {
  // 없는 id라 바뀌는 행이 없다 — course_id 컬럼 권한 자체가 거부돼야 한다.
  const { error } = await student.supabase
    .from('reviews')
    .update({ course_id: randomUUID() })
    .eq('id', randomUUID());
  expect(error?.code).toBe('42501');
});
