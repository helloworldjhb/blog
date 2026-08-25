import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function renderMarkdown(markdown) {
  const raw = marked.parse(markdown || '', { gfm: true, breaks: false });
  return sanitizeHtml(raw, {
    allowedTags: ['h1', 'h2', 'h3', 'h4', 'p', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'strong', 'em', 'del', 'a', 'img', 'hr', 'br', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'title'], code: ['class'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }, true),
      img: sanitizeHtml.simpleTransform('img', { loading: 'lazy' }, true)
    }
  });
}

export function readingMinutes(markdown) {
  const plain = (markdown || '').replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`\[\]()!-]/g, ' ');
  const chinese = plain.match(/[\u3400-\u9fff]/g)?.length || 0;
  const words = plain.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9]+/g)?.length || 0;
  return Math.max(1, Math.ceil(chinese / 300 + words / 200));
}

export function normalizePostInput(body) {
  const rawPublishedAt = String(body.publishedAt || '').trim();
  return {
    title: String(body.title || '').trim(),
    slug: String(body.slug || '').trim(),
    excerpt: String(body.excerpt || '').trim(),
    content: String(body.content || '').trim(),
    coverImage: String(body.coverImage || '').trim() || null,
    status: body.status === 'published' ? 'published' : 'draft',
    publishedAt: rawPublishedAt && !Number.isNaN(Date.parse(rawPublishedAt)) ? new Date(rawPublishedAt).toISOString() : rawPublishedAt || null,
    categoryId: Number(body.categoryId),
    tagIds: (Array.isArray(body.tagIds) ? body.tagIds : body.tagIds ? [body.tagIds] : []).map(Number).filter(Number.isInteger)
  };
}

export function validatePost(input) {
  const errors = {};
  if (!input.title || input.title.length > 120) errors.title = '标题须为 1–120 个字符';
  if (!SLUG_PATTERN.test(input.slug)) errors.slug = 'slug 仅可包含小写字母、数字和连字符';
  if (!input.excerpt || input.excerpt.length > 300) errors.excerpt = '摘要须为 1–300 个字符';
  if (!input.content) errors.content = '正文不能为空';
  if (!Number.isInteger(input.categoryId) || input.categoryId < 1) errors.categoryId = '请选择分类';
  if (input.status === 'published' && !input.publishedAt) errors.publishedAt = '发布文章必须设置发布时间';
  if (input.publishedAt && Number.isNaN(Date.parse(input.publishedAt))) errors.publishedAt = '发布时间格式无效';
  if (input.coverImage) {
    try {
      const url = new URL(input.coverImage);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
    } catch { errors.coverImage = '封面必须是有效的 http(s) URL'; }
  }
  return errors;
}
