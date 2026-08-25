export const seedCategories = [
  { name: '技术实践', slug: 'engineering', description: '软件工程、工具与架构', sortOrder: 1 },
  { name: '生活随笔', slug: 'life', description: '阅读、旅行与日常思考', sortOrder: 2 }
];

export const seedTags = [
  { name: 'JavaScript', slug: 'javascript' }, { name: '效率', slug: 'productivity' },
  { name: '阅读', slug: 'reading' }, { name: '旅行', slug: 'travel' }
];

export const seedPosts = [
  ['用小步提交降低开发风险', 'small-commits', '把复杂改动拆成可以独立验证的小步。', '# 小步提交\n\n小步提交让代码评审和回滚都更简单。\n\n- 每一步都可运行\n- 每一次都可解释\n- 每一个问题都容易定位', 'published', '2026-08-20T08:00:00.000Z', 1, [1,2]],
  ['理解 JavaScript 事件循环', 'javascript-event-loop', '从任务队列理解异步代码的执行顺序。', '# 事件循环\n\nJavaScript 通过事件循环协调同步任务与异步任务。\n\n```js\nqueueMicrotask(() => console.log("microtask"));\n```', 'published', '2026-08-18T08:00:00.000Z', 1, [1]],
  ['建立可持续的阅读系统', 'sustainable-reading', '少一点囤积，多一点理解和输出。', '# 阅读系统\n\n一本书真正留下来的，是你能重新讲出的部分。\n\n> 阅读不是收藏信息，而是改变思考。', 'published', '2026-08-15T08:00:00.000Z', 2, [2,3]],
  ['周末轻装旅行清单', 'weekend-travel-list', '一份经过多次迭代的周末旅行装备清单。', '# 轻装旅行\n\n只带真正会使用的东西：\n\n1. 换洗衣物\n2. 充电设备\n3. 一本薄书', 'published', '2026-08-12T08:00:00.000Z', 2, [2,4]],
  ['为个人项目设计数据层', 'data-layer-design', '让 UI 与持久化实现保持清晰边界。', '# 数据访问层\n\n页面不应直接拼接查询。将读取和写入集中到 Store，可以更容易替换数据库或 CMS。', 'published', '2026-08-10T08:00:00.000Z', 1, [1]],
  ['在忙碌中保留空白', 'leave-some-space', '给注意力留出恢复和重新组织的时间。', '# 留白\n\n日程排满并不等于产出最大。真正重要的思考，常发生在没有会议的间隙。', 'published', '2026-08-08T08:00:00.000Z', 2, [2]],
  ['正在整理的 Markdown 笔记', 'markdown-notes-draft', '这是一篇不会出现在前台的草稿。', '# 草稿\n\n内容仍在整理。', 'draft', null, 1, [1]]
];

export function seedDatabase(db) {
  const run = db.transaction(() => {
    db.prepare(`INSERT OR IGNORE INTO site_profile (id,site_name,site_description,author_name,about_content,social_links) VALUES (1,'纸上光阴','记录技术、生活与思考','博客作者','你好，我是一名喜欢用文字整理经验的开发者。这里记录技术实践，也收藏生活里的微小发现。','{"GitHub":"https://github.com/helloworldjhb"}')`).run();
    const addCategory = db.prepare('INSERT OR IGNORE INTO categories (name,slug,description,sort_order) VALUES (@name,@slug,@description,@sortOrder)');
    const addTag = db.prepare('INSERT OR IGNORE INTO tags (name,slug) VALUES (@name,@slug)');
    seedCategories.forEach(item => addCategory.run(item));
    seedTags.forEach(item => addTag.run(item));
    const addPost = db.prepare('INSERT OR IGNORE INTO posts (title,slug,excerpt,content,status,published_at,category_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)');
    const addPostTag = db.prepare('INSERT OR IGNORE INTO post_tags (post_id,tag_id) VALUES (?,?)');
    const now = new Date().toISOString();
    for (const [title,slug,excerpt,content,status,publishedAt,categoryId,tagIds] of seedPosts) {
      addPost.run(title,slug,excerpt,content,status,publishedAt,categoryId,now,now);
      const postId = db.prepare('SELECT id FROM posts WHERE slug=?').get(slug).id;
      tagIds.forEach(tagId => addPostTag.run(postId, tagId));
    }
  });
  run();
}
