import { readingMinutes } from './content.js';

const visibleWhere = "p.status = 'published' AND p.published_at <= @now";

function hydratePost(row, tags = []) {
  if (!row) return null;
  return {
    ...row,
    tags,
    readingMinutes: readingMinutes(row.content)
  };
}

export class BlogStore {
  constructor(db, now = () => new Date().toISOString()) {
    this.db = db;
    this.now = now;
  }

  siteProfile() {
    return this.db.prepare('SELECT * FROM site_profile WHERE id = 1').get() || {
      site_name: '纸上光阴', site_description: '记录技术、生活与思考', author_name: '站长', about_content: '欢迎来到我的博客。', social_links: '{}'
    };
  }

  listPublished({ page = 1, pageSize = 6, categorySlug, tagSlug, query } = {}) {
    const params = { now: this.now(), limit: pageSize, offset: (page - 1) * pageSize };
    const joins = [];
    const where = [visibleWhere];
    if (categorySlug) {
      where.push('c.slug = @categorySlug');
      params.categorySlug = categorySlug;
    }
    if (tagSlug) {
      joins.push('JOIN post_tags filter_pt ON filter_pt.post_id = p.id JOIN tags filter_t ON filter_t.id = filter_pt.tag_id');
      where.push('filter_t.slug = @tagSlug');
      params.tagSlug = tagSlug;
    }
    if (query) {
      where.push("(p.title LIKE @query ESCAPE '\\' OR p.excerpt LIKE @query ESCAPE '\\' OR p.content LIKE @query ESCAPE '\\')");
      params.query = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    }
    const from = `FROM posts p JOIN categories c ON c.id = p.category_id ${joins.join(' ')}`;
    const filter = `WHERE ${where.join(' AND ')}`;
    const total = this.db.prepare(`SELECT COUNT(DISTINCT p.id) AS count ${from} ${filter}`).get(params).count;
    const rows = this.db.prepare(`
      SELECT DISTINCT p.*, c.name AS category_name, c.slug AS category_slug
      ${from} ${filter}
      ORDER BY p.published_at DESC, p.id DESC LIMIT @limit OFFSET @offset
    `).all(params);
    return { items: rows.map(row => hydratePost(row, this.tagsForPost(row.id))), total, page, pages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  publishedBySlug(slug) {
    const row = this.db.prepare(`SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM posts p JOIN categories c ON c.id = p.category_id WHERE p.slug = ? AND p.status = 'published' AND p.published_at <= ?`).get(slug, this.now());
    if (!row) return null;
    const adjacent = this.db.prepare(`
      SELECT
        (SELECT slug FROM posts WHERE status='published' AND published_at <= @now AND (published_at < @date OR (published_at = @date AND id < @id)) ORDER BY published_at DESC, id DESC LIMIT 1) AS next_slug,
        (SELECT slug FROM posts WHERE status='published' AND published_at <= @now AND (published_at > @date OR (published_at = @date AND id > @id)) ORDER BY published_at ASC, id ASC LIMIT 1) AS previous_slug
    `).get({ now: this.now(), date: row.published_at, id: row.id });
    return { ...hydratePost(row, this.tagsForPost(row.id)), ...adjacent };
  }

  categories() {
    return this.db.prepare(`
      SELECT c.*, COUNT(p.id) AS post_count FROM categories c
      LEFT JOIN posts p ON p.category_id = c.id AND p.status='published' AND p.published_at <= ?
      GROUP BY c.id ORDER BY c.sort_order, c.name
    `).all(this.now());
  }

  tags() {
    return this.db.prepare(`
      SELECT t.*, COUNT(p.id) AS post_count FROM tags t
      LEFT JOIN post_tags pt ON pt.tag_id=t.id
      LEFT JOIN posts p ON p.id=pt.post_id AND p.status='published' AND p.published_at <= ?
      GROUP BY t.id ORDER BY t.name
    `).all(this.now());
  }

  categoryBySlug(slug) { return this.db.prepare('SELECT * FROM categories WHERE slug=?').get(slug); }
  tagBySlug(slug) { return this.db.prepare('SELECT * FROM tags WHERE slug=?').get(slug); }
  tagsForPost(postId) { return this.db.prepare('SELECT t.* FROM tags t JOIN post_tags pt ON pt.tag_id=t.id WHERE pt.post_id=? ORDER BY t.name').all(postId); }

  adminPosts() {
    return this.db.prepare('SELECT p.*, c.name AS category_name FROM posts p JOIN categories c ON c.id=p.category_id ORDER BY p.updated_at DESC').all();
  }

  postById(id) {
    const row = this.db.prepare('SELECT * FROM posts WHERE id=?').get(id);
    return row ? { ...row, tagIds: this.tagsForPost(id).map(tag => tag.id) } : null;
  }

  savePost(input, id = null) {
    const save = this.db.transaction(() => {
      const now = this.now();
      let postId = id;
      if (id) {
        this.db.prepare(`UPDATE posts SET title=@title, slug=@slug, excerpt=@excerpt, content=@content, cover_image=@coverImage, status=@status, published_at=@publishedAt, category_id=@categoryId, updated_at=@now WHERE id=@id`).run({ ...input, id, now });
        if (!this.db.prepare('SELECT id FROM posts WHERE id=?').get(id)) throw Object.assign(new Error('文章不存在'), { code: 'NOT_FOUND' });
        this.db.prepare('DELETE FROM post_tags WHERE post_id=?').run(id);
      } else {
        const result = this.db.prepare(`INSERT INTO posts (title,slug,excerpt,content,cover_image,status,published_at,category_id,created_at,updated_at) VALUES (@title,@slug,@excerpt,@content,@coverImage,@status,@publishedAt,@categoryId,@now,@now)`).run({ ...input, now });
        postId = Number(result.lastInsertRowid);
      }
      const insertTag = this.db.prepare('INSERT INTO post_tags (post_id, tag_id) VALUES (?, ?)');
      for (const tagId of [...new Set(input.tagIds)]) insertTag.run(postId, tagId);
      return postId;
    });
    return save();
  }

  deletePost(id) { return this.db.prepare('DELETE FROM posts WHERE id=?').run(id).changes > 0; }

  createCategory(input) {
    return this.db.prepare('INSERT INTO categories (name,slug,description,sort_order) VALUES (?,?,?,?)').run(input.name, input.slug, input.description || '', Number(input.sortOrder) || 0);
  }
  createTag(input) { return this.db.prepare('INSERT INTO tags (name,slug) VALUES (?,?)').run(input.name, input.slug); }

  deleteCategory(id) {
    const count = this.db.prepare('SELECT COUNT(*) count FROM posts WHERE category_id=?').get(id).count;
    if (count) throw Object.assign(new Error(`该分类仍被 ${count} 篇文章引用，请先迁移文章`), { code: 'REFERENCED' });
    return this.db.prepare('DELETE FROM categories WHERE id=?').run(id).changes > 0;
  }

  deleteTag(id) {
    const count = this.db.prepare('SELECT COUNT(*) count FROM post_tags WHERE tag_id=?').get(id).count;
    if (count) throw Object.assign(new Error(`该标签仍被 ${count} 篇文章引用，请先解除关联`), { code: 'REFERENCED' });
    return this.db.prepare('DELETE FROM tags WHERE id=?').run(id).changes > 0;
  }
}
