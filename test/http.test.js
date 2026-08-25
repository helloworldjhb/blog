import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { seedDatabase } from '../src/seed-data.js';
import { BlogStore } from '../src/store.js';

test('关键页面、404、搜索、后台认证和 CSRF 失败形成 HTTP 闭环', async (t) => {
  const db = openDatabase(':memory:');
  seedDatabase(db);
  const config = {
    adminUsername: 'admin', adminPassword: 'test-password', sessionSecret: '0123456789abcdef0123456789abcdef',
    siteUrl: 'http://localhost', production: false
  };
  const app = createApp({ store: new BlogStore(db, () => '2026-08-25T12:00:00.000Z'), config });
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => { server.close(); db.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.doesNotMatch(home.headers.get('content-security-policy'), /upgrade-insecure-requests/);
  assert.equal(home.headers.get('strict-transport-security'), null);

  for (const path of ['/categories', '/tags', '/search?q=%E4%BA%8B%E4%BB%B6%E5%BE%AA%E7%8E%AF', '/posts/javascript-event-loop', '/about', '/sitemap.xml']) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 200, path);
  }
  assert.equal((await fetch(`${base}/posts/markdown-notes-draft`)).status, 404);
  const protectedPage = await fetch(`${base}/admin`, { redirect: 'manual' });
  assert.equal(protectedPage.status, 302);
  assert.match(protectedPage.headers.get('location'), /^\/admin\/login/);

  const login = await fetch(`${base}/admin/login`, {
    method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: 'admin', password: 'test-password' })
  });
  assert.equal(login.status, 302);
  const cookie = login.headers.get('set-cookie').split(';', 1)[0];
  const dashboard = await fetch(`${base}/admin`, { headers: { cookie } });
  assert.equal(dashboard.status, 200);
  assert.match(await dashboard.text(), /文章管理/);

  for (const body of [new URLSearchParams(), new URLSearchParams({ _csrf: 'invalid-token' })]) {
    const csrfFailure = await fetch(`${base}/admin/posts/new`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body
    });
    assert.equal(csrfFailure.status, 403);
    assert.match(await csrfFailure.text(), /安全校验失败，请刷新页面后重试。/);
  }
});
