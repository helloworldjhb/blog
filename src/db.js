import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export function openDatabase(filename) {
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS site_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      site_name TEXT NOT NULL,
      site_description TEXT NOT NULL,
      author_name TEXT NOT NULL,
      about_content TEXT NOT NULL,
      social_links TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
      slug TEXT NOT NULL UNIQUE,
      excerpt TEXT NOT NULL CHECK(length(excerpt) BETWEEN 1 AND 300),
      content TEXT NOT NULL,
      cover_image TEXT,
      status TEXT NOT NULL CHECK(status IN ('draft', 'published')),
      published_at TEXT,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK(status = 'draft' OR published_at IS NOT NULL)
    );
    CREATE TABLE IF NOT EXISTS post_tags (
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE RESTRICT,
      PRIMARY KEY(post_id, tag_id)
    );
    CREATE INDEX IF NOT EXISTS posts_visibility_idx ON posts(status, published_at DESC);
    CREATE INDEX IF NOT EXISTS posts_category_idx ON posts(category_id, status, published_at DESC);
  `);
  return db;
}
