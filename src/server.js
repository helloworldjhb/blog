import { createApp } from './app.js';
import { config, validateProductionConfig } from './config.js';
import { openDatabase } from './db.js';
import { seedDatabase } from './seed-data.js';
import { BlogStore } from './store.js';

validateProductionConfig();
const db = openDatabase(config.databasePath);
seedDatabase(db);
const app = createApp({ store: new BlogStore(db), config });
const server = app.listen(config.port, () => console.log(`博客已启动：http://localhost:${config.port}`));

function shutdown() {
  server.close(() => { db.close(); process.exit(0); });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
