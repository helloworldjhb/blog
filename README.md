# 纸上光阴博客

一个服务端渲染的中文博客 MVP，包含访客端浏览、分类、标签、中文搜索、安全 Markdown，以及受保护的单管理员内容后台。

## 本地运行

要求 Node.js 20+（推荐 22）。

```bash
cp .env.example .env
# 修改 .env 中的管理员密码和 SESSION_SECRET
npm install
npm run seed
npm run dev
```

打开 `http://localhost:3000`；管理入口为 `http://localhost:3000/admin`。首次启动也会幂等写入演示数据，因此 `npm run seed` 可省略或重复执行。

## 验证

```bash
npm test
npm run check
```

演示数据包含 6 篇已发布文章、2 个分类、4 个标签和 1 篇草稿。测试覆盖发布可见性、中文搜索、安全 Markdown、分类/标签引用保护、校验与管理员会话。

## Headless Chrome 截图回归

首次运行安装仓库锁定版本对应的 Chromium：

```bash
npm run visual:install
```

生成或更新 PNG 基线：

```bash
npm run visual:update
```

后续执行像素对比回归：

```bash
npm run visual:test
```

脚本会自动启动独立测试服务并重置 `data/playwright.db`，无需预先启动博客。覆盖首页、文章详情、中文搜索和登录后的后台文章表单，分别使用 320×720、375×812、768×1024、1440×900 视口；每个页面还会断言不存在横向溢出。共 16 张 PNG 基线保存在 `test/visual/__screenshots__/`，失败差异与 HTML 报告输出到 `test-results/` 和 `playwright-report/`。

## 部署

```bash
docker build -t paper-time-blog .
docker run --rm -p 3000:3000 \
  -e ADMIN_USERNAME=admin \
  -e ADMIN_PASSWORD='替换为强密码' \
  -e SESSION_SECRET='至少32位随机字符串' \
  -e SITE_URL='https://blog.example.com' \
  -v blog-data:/app/data \
  paper-time-blog
```

SQLite 文件必须放在持久卷中；无持久磁盘的无服务器平台不适合直接运行此版本。生产模式会拒绝默认密码或弱会话密钥。建议在反向代理层启用 HTTPS，并定期备份数据卷。

## 实现说明

- 前台查询统一限定 `published` 且 `publishedAt <= 当前时间`，发布时间倒序。
- 标题、摘要、正文使用 SQLite `LIKE` 搜索，原生支持中文子串。
- Markdown 先解析后执行允许列表清理，移除脚本、事件属性和危险协议。
- 管理会话使用 HMAC 签名、HttpOnly/SameSite Cookie；写操作附带 CSRF 校验，登录具备基础限速。
- 数据访问集中在 `src/store.js`，后续可替换为远程数据库或 CMS，而不改页面契约。
