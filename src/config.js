import 'dotenv/config';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

export const config = {
  port: Number(process.env.PORT || 3000),
  databasePath: path.resolve(root, process.env.DATABASE_PATH || 'data/blog.db'),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'change-me-now',
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-secret-change-before-production',
  siteUrl: (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  production: process.env.NODE_ENV === 'production'
};

export function validateProductionConfig() {
  if (!config.production) return;
  const invalid = [];
  if (config.adminPassword === 'change-me-now') invalid.push('ADMIN_PASSWORD');
  if (config.sessionSecret.length < 32 || config.sessionSecret.includes('dev-only')) invalid.push('SESSION_SECRET');
  if (invalid.length) throw new Error(`生产环境必须配置安全的 ${invalid.join('、')}`);
}
