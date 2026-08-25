import { expect, test } from '@playwright/test';

const publicPages = [
  { name: '首页', path: '/', snapshot: 'home.png' },
  { name: '文章详情', path: '/posts/javascript-event-loop', snapshot: 'post-detail.png' },
  { name: '搜索结果', path: '/search?q=%E4%BA%8B%E4%BB%B6%E5%BE%AA%E7%8E%AF', snapshot: 'search.png' }
];

async function assertResponsiveScreenshot(page, snapshot) {
  await page.waitForLoadState('networkidle');
  const hasHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(hasHorizontalOverflow).toBe(false);
  await expect(page).toHaveScreenshot(snapshot, { fullPage: true });
}

for (const target of publicPages) {
  test(`${target.name}截图`, async ({ page }) => {
    await page.goto(target.path);
    await assertResponsiveScreenshot(page, target.snapshot);
  });
}

test('后台文章表单截图', async ({ page }) => {
  await page.goto('/admin/login');
  await page.getByLabel('用户名').fill('visual-admin');
  await page.getByLabel('密码').fill('visual-test-password');
  await page.getByRole('button', { name: '登录' }).click();
  await page.goto('/admin/posts/new');
  await assertResponsiveScreenshot(page, 'admin-post-form.png');
});
