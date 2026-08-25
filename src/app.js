import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { createSession, cookieOptions, csrfToken, readSession, requireAdmin, requireCsrf, verifyCredentials } from './auth.js';
import { normalizePostInput, renderMarkdown, SLUG_PATTERN, validatePost } from './content.js';

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(item => item.trim().split('=').map(decodeURIComponent)).filter(pair => pair.length === 2));
}

function pageNumber(value) { return Math.max(1, Number.parseInt(value, 10) || 1); }
function formatDate(value) { return value ? new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'Asia/Shanghai' }).format(new Date(value)) : ''; }
function redirectMessage(res, pathName, key, message) { res.redirect(`${pathName}?${key}=${encodeURIComponent(message)}`); }

function friendlyDatabaseError(error) {
  if (error.code?.startsWith('SQLITE_CONSTRAINT_UNIQUE')) return '名称或 slug 已存在，请换一个';
  if (error.code?.startsWith('SQLITE_CONSTRAINT_FOREIGNKEY')) return '关联的分类或标签不存在';
  return error.message || '操作失败，请重试';
}

export function createApp({ store, config }) {
  const app = express();
  const views = path.resolve(import.meta.dirname, '../views');
  const usesHttps = config.siteUrl.startsWith('https://');
  const helmetOptions = {
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", 'data:', 'https:'],
        scriptSrc: ["'self'"],
        // Helmet enables this by default. On a plain-HTTP LAN deployment it
        // upgrades same-origin forms and assets to HTTPS, where no TLS listener
        // exists, so both the stylesheet and admin login fail in browsers.
        upgradeInsecureRequests: usesHttps ? [] : null
      }
    }
  };
  if (!usesHttps) helmetOptions.strictTransportSecurity = false;
  app.set('view engine', 'ejs');
  app.set('views', views);
  app.disable('x-powered-by');
  app.use(helmet(helmetOptions));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(express.static(path.resolve(import.meta.dirname, '../public'), { maxAge: config.production ? '7d' : 0 }));
  app.use((req, res, next) => {
    req.cookies = parseCookies(req.headers.cookie);
    const profile = store.siteProfile();
    res.locals.profile = profile;
    res.locals.currentPath = req.path;
    res.locals.formatDate = formatDate;
    res.locals.notice = req.query.notice;
    res.locals.error = req.query.error;
    res.locals.admin = readSession(req.cookies.blog_session, config.sessionSecret);
    res.locals.csrfToken = res.locals.admin ? csrfToken(req.cookies.blog_session, config.sessionSecret) : '';
    next();
  });

  app.get('/', (req, res) => {
    const posts = store.listPublished({ page: pageNumber(req.query.page) });
    res.render('home', { title: '首页', description: res.locals.profile.site_description, posts });
  });

  app.get('/posts/:slug', (req, res, next) => {
    const post = store.publishedBySlug(req.params.slug);
    if (!post) return next();
    res.render('post', { title: post.title, description: post.excerpt, post, html: renderMarkdown(post.content) });
  });

  app.get('/categories', (req, res) => res.render('taxonomy-index', { title: '分类', description: '按分类浏览文章', heading: '全部分类', items: store.categories(), basePath: '/categories' }));
  app.get('/categories/:slug', (req, res, next) => {
    const item = store.categoryBySlug(req.params.slug);
    if (!item) return next();
    const posts = store.listPublished({ page: pageNumber(req.query.page), categorySlug: item.slug });
    res.render('listing', { title: item.name, description: item.description || `“${item.name}”分类下的文章`, heading: `分类：${item.name}`, posts });
  });
  app.get('/tags', (req, res) => res.render('taxonomy-index', { title: '标签', description: '按标签浏览文章', heading: '全部标签', items: store.tags(), basePath: '/tags' }));
  app.get('/tags/:slug', (req, res, next) => {
    const item = store.tagBySlug(req.params.slug);
    if (!item) return next();
    const posts = store.listPublished({ page: pageNumber(req.query.page), tagSlug: item.slug });
    res.render('listing', { title: item.name, description: `带有“${item.name}”标签的文章`, heading: `标签：${item.name}`, posts });
  });
  app.get('/search', (req, res) => {
    const query = String(req.query.q || '').trim();
    const posts = query ? store.listPublished({ page: pageNumber(req.query.page), query }) : null;
    res.render('search', { title: query ? `搜索：${query}` : '搜索', description: '搜索博客文章', query, posts });
  });
  app.get('/about', (req, res) => res.render('about', { title: '关于', description: res.locals.profile.site_description, html: renderMarkdown(res.locals.profile.about_content) }));

  app.get('/sitemap.xml', (req, res) => {
    const posts = store.listPublished({ pageSize: 10000 }).items;
    const paths = ['/', '/categories', '/tags', '/about', ...posts.map(post => `/posts/${post.slug}`)];
    const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(item => `<url><loc>${config.siteUrl}${item}</loc></url>`).join('')}</urlset>`;
    res.type('application/xml').send(xml);
  });
  app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nSitemap: ${config.siteUrl}/sitemap.xml\n`));

  const loginAttempts = new Map();
  app.get('/admin/login', (req, res) => {
    if (res.locals.admin) return res.redirect('/admin');
    res.render('admin/login', { title: '管理员登录', description: '管理员登录' });
  });
  app.post('/admin/login', (req, res) => {
    const key = req.ip;
    const attempt = loginAttempts.get(key) || { count: 0, resetAt: Date.now() + 15 * 60_000 };
    if (attempt.resetAt < Date.now()) { attempt.count = 0; attempt.resetAt = Date.now() + 15 * 60_000; }
    if (attempt.count >= 10) return res.status(429).render('admin/login', { title: '管理员登录', description: '管理员登录', error: '尝试次数过多，请 15 分钟后再试' });
    if (!verifyCredentials(String(req.body.username || ''), String(req.body.password || ''), config.adminUsername, config.adminPassword)) {
      attempt.count += 1; loginAttempts.set(key, attempt);
      return res.status(401).render('admin/login', { title: '管理员登录', description: '管理员登录', error: '用户名或密码错误' });
    }
    loginAttempts.delete(key);
    const token = createSession(config.adminUsername, config.sessionSecret);
    res.cookie('blog_session', token, cookieOptions(config.production));
    const nextPath = String(req.query.next || '/admin');
    res.redirect(nextPath.startsWith('/admin') ? nextPath : '/admin');
  });

  const admin = requireAdmin(config);
  const csrf = requireCsrf(config);
  app.post('/admin/logout', admin, csrf, (req, res) => { res.clearCookie('blog_session', { path: '/' }); res.redirect('/admin/login'); });
  app.get('/admin', admin, (req, res) => res.render('admin/dashboard', { title: '文章管理', description: '管理文章', posts: store.adminPosts() }));
  app.get('/admin/posts/new', admin, (req, res) => res.render('admin/post-form', { title: '新建文章', description: '新建文章', post: {}, errors: {}, categories: store.categories(), tags: store.tags() }));
  app.post('/admin/posts/new', admin, csrf, (req, res) => savePost(req, res));
  app.get('/admin/posts/:id/edit', admin, (req, res, next) => {
    const post = store.postById(Number(req.params.id));
    if (!post) return next();
    res.render('admin/post-form', { title: '编辑文章', description: '编辑文章', post, errors: {}, categories: store.categories(), tags: store.tags() });
  });
  app.post('/admin/posts/:id/edit', admin, csrf, (req, res) => savePost(req, res, Number(req.params.id)));

  function savePost(req, res, id = null) {
    const input = normalizePostInput(req.body);
    const errors = validatePost(input);
    if (Object.keys(errors).length) return res.status(422).render('admin/post-form', { title: id ? '编辑文章' : '新建文章', description: '文章表单', post: { ...input, id, tagIds: input.tagIds, cover_image: input.coverImage, published_at: input.publishedAt, category_id: input.categoryId }, errors, categories: store.categories(), tags: store.tags() });
    try {
      store.savePost(input, id);
      redirectMessage(res, '/admin', 'notice', id ? '文章已更新' : '文章已创建');
    } catch (error) {
      errors.form = friendlyDatabaseError(error);
      res.status(error.code === 'NOT_FOUND' ? 404 : 422).render('admin/post-form', { title: id ? '编辑文章' : '新建文章', description: '文章表单', post: { ...input, id, tagIds: input.tagIds, cover_image: input.coverImage, published_at: input.publishedAt, category_id: input.categoryId }, errors, categories: store.categories(), tags: store.tags() });
    }
  }

  app.post('/admin/posts/:id/delete', admin, csrf, (req, res) => {
    store.deletePost(Number(req.params.id));
    redirectMessage(res, '/admin', 'notice', '文章已删除');
  });
  app.get('/admin/taxonomies', admin, (req, res) => res.render('admin/taxonomies', { title: '分类与标签', description: '管理分类和标签', categories: store.categories(), tags: store.tags() }));
  app.post('/admin/categories', admin, csrf, (req, res) => {
    const input = { name: String(req.body.name || '').trim(), slug: String(req.body.slug || '').trim(), description: String(req.body.description || '').trim(), sortOrder: Number(req.body.sortOrder) || 0 };
    if (!input.name || !SLUG_PATTERN.test(input.slug)) return redirectMessage(res, '/admin/taxonomies', 'error', '分类名称不能为空，slug 仅可包含小写字母、数字和连字符');
    try { store.createCategory(input); redirectMessage(res, '/admin/taxonomies', 'notice', '分类已创建'); } catch (error) { redirectMessage(res, '/admin/taxonomies', 'error', friendlyDatabaseError(error)); }
  });
  app.post('/admin/tags', admin, csrf, (req, res) => {
    const input = { name: String(req.body.name || '').trim(), slug: String(req.body.slug || '').trim() };
    if (!input.name || !SLUG_PATTERN.test(input.slug)) return redirectMessage(res, '/admin/taxonomies', 'error', '标签名称不能为空，slug 仅可包含小写字母、数字和连字符');
    try { store.createTag(input); redirectMessage(res, '/admin/taxonomies', 'notice', '标签已创建'); } catch (error) { redirectMessage(res, '/admin/taxonomies', 'error', friendlyDatabaseError(error)); }
  });
  app.post('/admin/categories/:id/delete', admin, csrf, (req, res) => deleteTaxonomy(req, res, 'category'));
  app.post('/admin/tags/:id/delete', admin, csrf, (req, res) => deleteTaxonomy(req, res, 'tag'));
  function deleteTaxonomy(req, res, type) {
    try {
      type === 'category' ? store.deleteCategory(Number(req.params.id)) : store.deleteTag(Number(req.params.id));
      redirectMessage(res, '/admin/taxonomies', 'notice', `${type === 'category' ? '分类' : '标签'}已删除`);
    } catch (error) { redirectMessage(res, '/admin/taxonomies', 'error', friendlyDatabaseError(error)); }
  }

  app.use((req, res) => res.status(404).render('error', { title: '页面不存在', description: '资源不存在', message: '你访问的页面不存在，或文章尚未发布。' }));
  app.use((error, req, res, next) => {
    console.error(crypto.randomUUID(), error);
    if (res.headersSent) return next(error);
    res.status(500).render('error', { title: '服务暂时不可用', description: '服务器错误', message: '服务遇到问题，请稍后再试。' });
  });
  return app;
}
