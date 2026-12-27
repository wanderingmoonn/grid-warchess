/**
 * 预压缩静态资源。
 *
 * 为什么要它：Nginx 的 gzip 是**每个请求现场压**。3M 小机器上压一份 480KB 的
 * css 要一两秒 CPU，用户看到的就是「样式比 JS 还慢」。这里在部署时压好存成
 * .gz，Nginx 开 gzip_static 直接吐现成文件，CPU 开销归零。
 *
 * 用法：node scripts/precompress.mjs _publish
 * 只压 .js/.css/.html/.json/.svg，已经压过的（同级有 .gz 且更新）跳过。
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(process.argv[2] || (fs.existsSync('dist') ? 'dist' : '_publish'));
const EXTS = new Set(['.js', '.css', '.html', '.json', '.svg', '.txt', '.md']);

let done = 0;
let saved = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!EXTS.has(ext)) continue;

    const src = fs.readFileSync(full);
    // 小于 1KB 的不压：省不下几百字节，还多一个文件
    if (src.length < 1024) continue;

    const gz = `${full}.gz`;
    if (fs.existsSync(gz) && fs.statSync(gz).mtimeMs >= fs.statSync(full).mtimeMs) continue;

    const out = zlib.gzipSync(src, { level: 9 });
    if (out.length >= src.length) continue;

    fs.writeFileSync(gz, out);
    done += 1;
    saved += src.length - out.length;
  }
}

walk(root);
console.log(`预压缩：${done} 个文件，省下 ${(saved / 1024).toFixed(0)} KB`);
