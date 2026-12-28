import { expect, test } from '@playwright/test';
import { COURSE_SLUG } from './data';
import { loginAsStudent } from './helpers';

// 실제 재생은 확인하지 않는다(Playwright 브라우저의 H.264 지원이 확인되지 않았다).
test('미수강 회원도 미리보기 차시의 재생 토큰을 받고 플레이어가 뜬다', async ({ page }) => {
  await loginAsStudent(page);

  const token = page.waitForResponse((r) => r.url().includes('/api/playback/token'));
  await page.goto(`/ko/learn/${COURSE_SLUG}`);

  expect((await token).status()).toBe(200);
  await expect(page.locator('mux-player')).toBeAttached();
});
