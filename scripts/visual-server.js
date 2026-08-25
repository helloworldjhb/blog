import fs from 'node:fs';
import path from 'node:path';

const databasePath = path.resolve(import.meta.dirname, '../data/playwright.db');
for (const suffix of ['', '-shm', '-wal']) fs.rmSync(`${databasePath}${suffix}`, { force: true });

process.env.PORT = '4173';
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'visual-admin';
process.env.ADMIN_PASSWORD = 'visual-test-password';
process.env.SESSION_SECRET = 'visual-test-secret-32-characters-long';
process.env.SITE_URL = 'http://127.0.0.1:4173';
process.env.NODE_ENV = 'test';

await import('../src/server.js');
