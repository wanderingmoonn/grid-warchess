/**
 * node --experimental-strip-types scripts/check-delivery.mjs [dist] [清单输出目录]
 * 只核对本地静态包，不上传。提交记录用来找到素材，不能代替署名或授权凭据。
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { BGM_CATALOG } from '../src/ui/bgm.ts';

const root = resolve(process.argv[2] || 'dist');
const output = process.argv[3] && resolve(process.argv[3]);
const digest = data => createHash('sha256').update(data).digest('hex');
const read = name => readFileSync(resolve(root, name));
const files = (path = '') => readdirSync(resolve(root, path), { withFileTypes: true }).flatMap(entry => {
  const rel = path + entry.name;
  if (entry.isDirectory()) return files(rel + '/');
  assert.ok(entry.isFile(), '交付目录不应包含链接 ' + rel);
  return rel;
}).sort();
const paths = new Set(files());
const script = read('index.html').toString().match(/<script\b[^>]+src="(?:\.\/)?([^"]+)"/)?.[1];
assert.ok(script && paths.has(script), '首页脚本缺失');
assert.ok(paths.has('THIRD-PARTY-NOTICES.txt'));
const notices = read('THIRD-PARTY-NOTICES.txt').toString().replaceAll('\r\n', '\n');
const sdk = 'node_modules/@tencent-ai/workbuddy-cloud-sdk';
const license = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n').trim();
assert.ok(notices.includes(license(sdk + '/LICENSE')));
assert.ok(notices.includes(license('node_modules/vite/LICENSE.md').split('# Licenses of bundled dependencies')[0].split('MIT License\n')[1].trim()));
const git = args => execFileSync('git', ['--no-lazy-fetch', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const history = file => {
  try { return git(['log', '-1', '--format=%h · %as · %an', '--', file]) || '无提交记录'; }
  catch { return '本地历史不完整，见文件校验值'; }
};
const tracks = new Map();
for (const track of BGM_CATALOG) {
  for (const [file, type] of [[track.url, '完整'], [track.loopUrl, '循环']]) {
    if (!file) continue;
    const name = file.replace(/^\//, '');
    assert.ok(paths.has(name), '缺少原声 ' + name);
    assert.ok(!tracks.has(name), '重复归档 ' + name);
    tracks.set(name, { track, type });
  }
}
// 未刷新的客户端仍按旧地址读取背景循环。保留这一份，音乐盒仅列典藏完整版。
const legacyLoop = 'audio/bgm/bt_orbit_loop.mp3';
const archived = BGM_CATALOG.find(track => track.id === 'archive:tranquility');
if (archived && paths.has(legacyLoop) && !tracks.has(legacyLoop)) {
  tracks.set(legacyLoop, { track: archived, type: '兼容旧版循环' });
}
const rows = [['场景', '曲目', '音轨', '文件', '时长（秒，仅完整版）', '仓库路径', '最近文件提交与提交者', '来源核验', 'SHA-256']];
const manifest = [];
const embedded = new Map();
for (const name of paths) {
  const bytes = read(name), sha256 = digest(bytes);
  assert.ok(!/\.(?:ts|pem|key|map|env|log|sqlite3?|db)$/i.test(name), '需复核交付内容 ' + name);
  assert.ok(bytes.length, '空文件 ' + name);
  manifest.push({ path: name, bytes: bytes.length, sha256 });
  if (/\.(?:mp3|flac|wav|ogg|m4a)$/i.test(name)) {
    assert.ok(tracks.has(name), '目录外音轨 ' + name);
    const { track, type } = tracks.get(name);
    const src = 'public/' + name;
    assert.equal(digest(readFileSync(src)), sha256);
    rows.push([track.scene, track.title, type, name, type === '完整' ? track.durationSec : '', src, history(src),
      (name.startsWith('audio/bgm/bt_') ? '《回合之间》试听工程' :
        name.startsWith('audio/bgm/space_echoes') ? '《天外回声》本地改编工程' : '仓库内有成曲') +
        '，需归档制作和署名依据', sha256]);
  }
  if (/\.(js|css|html)$/i.test(name)) {
    const source = bytes.toString();
    for (const match of source.matchAll(/data:(image|audio|font|video)\/[\w.+-]+(?:;base64)?,/g)) {
      const paths = embedded.get(match[0]) ?? [];
      paths.push(name);
      embedded.set(match[0], paths);
    }
    if (name.startsWith('assets/')) {
      for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*)["']\.\/([\w.-]+\.js)["']/g)) {
        assert.ok(paths.has('assets/' + match[1]), name + ' 依赖缺失 ' + match[1]);
      }
    }
  }
}
const visit = name => [...paths].filter(p => name.test(p));
const summary = { entry: script, files: manifest.length, bytes: manifest.reduce((sum, item) => sum + item.bytes, 0),
  tracks: BGM_CATALOG.length, musicFiles: tracks.size, images: visit(/\.(png|jpg|jpeg|webp|svg|gif)$/i),
  fonts: visit(/\.(woff2?|ttf|eot|otf)$/i), embedded: Object.fromEntries(embedded),
  manuals: visit(/^manual.*\.html$/), sdk: JSON.parse(license(sdk + '/package.json')).version };
if (output) {
  const rel = relative(root, output);
  assert.ok(rel === '..' || rel.startsWith('..' + sep), '清单请保存在交付网页之外');
  mkdirSync(output, { recursive: true });
  writeFileSync(resolve(output, '静态包清单.json'), JSON.stringify({ ...summary, manifest }, null, 2) + '\n');
  const csv = rows.map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',')).join('\r\n');
  writeFileSync(resolve(output, '原声来源.csv'), '\ufeff' + csv + '\r\n');
}
console.log(JSON.stringify(summary, null, 2));
