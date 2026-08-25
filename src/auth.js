import crypto from 'node:crypto';

const maxAgeSeconds = 60 * 60 * 8;

function sign(value, secret) {
  return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function createSession(username, secret) {
  const payload = Buffer.from(JSON.stringify({ username, expiresAt: Date.now() + maxAgeSeconds * 1000 })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

export function readSession(token, secret) {
  if (!token) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature || !safeEqual(signature, sign(payload, secret))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return parsed.expiresAt > Date.now() ? parsed : null;
  } catch { return null; }
}

export function verifyCredentials(username, password, expectedUsername, expectedPassword) {
  return safeEqual(username, expectedUsername) && safeEqual(password, expectedPassword);
}

export function cookieOptions(production) {
  return { httpOnly: true, sameSite: 'strict', secure: production, maxAge: maxAgeSeconds * 1000, path: '/' };
}

export function csrfToken(sessionToken, secret) { return sign(`csrf:${sessionToken}`, secret); }

export function requireAdmin(config) {
  return (req, res, next) => {
    const session = readSession(req.cookies.blog_session, config.sessionSecret);
    if (!session) return res.redirect(`/admin/login?next=${encodeURIComponent(req.originalUrl)}`);
    req.admin = session;
    res.locals.csrfToken = csrfToken(req.cookies.blog_session, config.sessionSecret);
    next();
  };
}

export function requireCsrf(config) {
  return (req, res, next) => {
    const expected = csrfToken(req.cookies.blog_session || '', config.sessionSecret);
    if (!req.body._csrf || !safeEqual(req.body._csrf, expected)) {
      return res.status(403).render('error', {
        title: '请求已失效',
        description: '安全校验失败',
        message: '安全校验失败，请刷新页面后重试。'
      });
    }
    next();
  };
}
