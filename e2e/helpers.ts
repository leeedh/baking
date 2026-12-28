import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { E2E_EMAIL, E2E_PASSWORD } from './env';

export async function submitLogin(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/ko/login');
  await page.locator('#input-email').fill(email);
  await page.locator('#input-password').fill(password);
  await page.locator('#btn-auth-submit').click();
}

/** E2E 계정으로 로그인하고 세션 쿠키가 생길 때(홈 이동)까지 기다린다. */
export async function loginAsStudent(page: Page): Promise<void> {
  await submitLogin(page, E2E_EMAIL, E2E_PASSWORD);
  await expect(page).toHaveURL(/\/ko\/?$/);
}
