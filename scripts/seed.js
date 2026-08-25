import { config } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { seedDatabase } from '../src/seed-data.js';

const db = openDatabase(config.databasePath);
seedDatabase(db);
const counts = {
  posts: db.prepare('SELECT COUNT(*) count FROM posts').get().count,
  categories: db.prepare('SELECT COUNT(*) count FROM categories').get().count,
  tags: db.prepare('SELECT COUNT(*) count FROM tags').get().count
};
db.close();
console.log(`演示数据已就绪：${counts.posts} 篇文章、${counts.categories} 个分类、${counts.tags} 个标签`);
