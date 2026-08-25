import assert from 'node:assert/strict';
import test from 'node:test';
import { renderMarkdown, readingMinutes, validatePost } from '../src/content.js';
import { openDatabase } from '../src/db.js';
import { seedDatabase } from '../src/seed-data.js';
import { BlogStore } from '../src/store.js';
import { createSession, readSession, verifyCredentials } from '../src/auth.js';

function fixture() {
  const db = openDatabase(':memory:');
  seedDatabase(db);
  return { db, store: new BlogStore(db, () => '2026-08-25T12:00:00.000Z') };
}

test('Markdown 常用语法可渲染且危险 HTML 被清理', () => {
  const html = renderMarkdown('# 标题\n\n- 列表\n\n[链接](https://example.com)\n\n<script>alert(1)</script><img src="x" onerror="alert(2)">');
  assert.match(html, /<h1>标题<\/h1>/);
  assert.match(html, /<ul>/);
  assert.match(html, /href="https:\/\/example.com"/);
  assert.doesNotMatch(html, /script|onerror/);
  assert.equal(readingMinutes('简短内容'), 1);
});

test('发布输入执行完整字段和 slug 校验', () => {
  const errors = validatePost({ title: '', slug: 'Bad Slug', excerpt: '', content: '', status: 'published', publishedAt: null, categoryId: 0, tagIds: [] });
  assert.deepEqual(Object.keys(errors).sort(), ['categoryId', 'content', 'excerpt', 'publishedAt', 'slug', 'title']);
});

test('前台仅返回已发布且未晚于当前时间的文章，并按发布时间倒序', () => {
  const { db, store } = fixture();
  db.prepare(`INSERT INTO posts (title,slug,excerpt,content,status,published_at,category_id,created_at,updated_at) VALUES ('未来文章','future','未来','内容','published','2027-01-01T00:00:00.000Z',1,'2026-01-01','2026-01-01')`).run();
  const result = store.listPublished({ pageSize: 20 });
  assert.equal(result.total, 6);
  assert.equal(result.items[0].slug, 'small-commits');
  assert.equal(result.items.some(post => post.slug === 'markdown-notes-draft' || post.slug === 'future'), false);
  assert.equal(store.publishedBySlug('markdown-notes-draft'), null);
  db.close();
});

test('中文搜索匹配标题、摘要与正文', () => {
  const { db, store } = fixture();
  assert.equal(store.listPublished({ query: '事件循环' }).total, 1);
  assert.equal(store.listPublished({ query: '真正重要的思考' }).items[0].slug, 'leave-some-space');
  db.close();
});

test('分类与标签计数一致，引用中项目禁止删除', () => {
  const { db, store } = fixture();
  const engineering = store.categories().find(item => item.slug === 'engineering');
  assert.equal(engineering.post_count, 3);
  assert.throws(() => store.deleteCategory(engineering.id), /仍被/);
  assert.throws(() => store.deleteTag(1), /仍被/);
  db.close();
});

test('管理员可创建、发布、取消发布和删除文章', () => {
  const { db, store } = fixture();
  const base = { title: '验收文章', slug: 'acceptance-post', excerpt: '用于验收', content: '# 正文', coverImage: null, status: 'draft', publishedAt: null, categoryId: 1, tagIds: [1, 2] };
  const id = store.savePost(base);
  assert.equal(store.postById(id).status, 'draft');
  assert.equal(store.publishedBySlug(base.slug), null);
  store.savePost({ ...base, status: 'published', publishedAt: '2026-08-25T08:00:00.000Z' }, id);
  assert.equal(store.publishedBySlug(base.slug).tags.length, 2);
  store.savePost({ ...base, status: 'draft' }, id);
  assert.equal(store.publishedBySlug(base.slug), null);
  assert.equal(store.deletePost(id), true);
  assert.equal(store.postById(id), null);
  db.close();
});

test('管理员会话签名可验证且错误凭据被拒绝', () => {
  const secret = 'a'.repeat(32);
  const token = createSession('admin', secret);
  assert.equal(readSession(token, secret).username, 'admin');
  assert.equal(readSession(`${token}x`, secret), null);
  assert.equal(verifyCredentials('admin', 'right', 'admin', 'right'), true);
  assert.equal(verifyCredentials('admin', 'wrong', 'admin', 'right'), false);
});
