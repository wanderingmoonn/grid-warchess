/**
 * 入口：一个进程、一个端口，不装任何依赖。
 *
 * 生产环境 Nginx 把静态文件和 /api 分开：
 *   location /      → /var/www/warchess
 *   location /api/  → 127.0.0.1:8787（本文件）
 *
 * 开发时也可以直接用它托管静态目录（设 WARCHESS_STATIC=_publish），
 * 这样本地一条 `node server/index.mjs` 就有完整的「页面 + 接口」。
 *
 * 环境变量：
 *   PORT              默认 8787
 *   WARCHESS_DATA     数据目录，默认 ./data
 *   WARCHESS_STATIC   静态目录；不设则只提供 /api
 *   WARCHESS_ORIGIN   允许的跨域来源；不设则回显请求的 Origin
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { handle, startSweeper } from './api.mjs';

const PORT = Number(process.env.PORT || 8787);
const STATIC = process.env.WARCHESS_STATIC ? path.resolve(process.env.WARCHESS_STATIC) : null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  const file = path.join(STATIC, rel);
  // 挡掉 ../ 越界：解析后必须还在 STATIC 里面
  if (!file.startsWith(STATIC)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      // 单页应用：找不到的路径回 index.html
      fs.readFile(path.join(STATIC, 'index.html'), (err2, html) => {
        if (err2) res.writeHead(404).end('not found');
        else res.writeHead(200, { 'Content-Type': MIME['.html'] }).end(html);
      });
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(buf);
  });
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname.startsWith('/api/')) {
    void handle(req, res);
    return;
  }
  if (STATIC) {
    serveStatic(req, res, pathname);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('这个端口只提供 /api');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[warchess] 监听 127.0.0.1:${PORT}${STATIC ? `，静态目录 ${STATIC}` : ''}`);
  startSweeper();
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log(`[warchess] 收到 ${sig}，退出`);
    server.close(() => process.exit(0));
  });
}
