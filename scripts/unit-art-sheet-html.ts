#!/usr/bin/env node
/**
 * 把 unit-art-sheet 产出的 SVG 包成一张 HTML，方便在预览面板里看。
 */

import fs from 'node:fs';

const SVG = (process.argv.find((a) => a.startsWith('--svg='))?.slice(6) ?? '.tmp/figs/space-step1.svg');
const OUT = (process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? '.tmp/figs/sheet.html');

const svg = fs.readFileSync(SVG, 'utf8').replace('width="100%"', '');
const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>太空扩展 · 贴图对照</title>
<style>
  body{margin:0;padding:24px;background:#f4f1e9;font-family:-apple-system,"PingFang SC",Helvetica,Arial,sans-serif;color:#2b2b26}
  h1{font-size:17px;font-weight:500;margin:0 0 6px}
  p{font-size:13px;line-height:1.7;color:#5c5c53;margin:0 0 18px;max-width:820px}
  /* 关键：图要按原始像素尺寸显示，窄窗口就横向滚动。
     2026-12-03 踩过：之前给了 max-width:100%，面板一窄整张图被压扁，
     12 格缩成一小堆，看起来像"全画在一个格子里"。 */
  .scroll{overflow-x:auto;overflow-y:hidden;padding-bottom:10px}
  .frame{background:#fff;border:1px solid #d8d3c6;border-radius:10px;padding:14px;display:inline-block}
  svg{display:block}
  .legend{margin-top:16px;font-size:12.5px;color:#5c5c53;line-height:1.9}
  .legend b{font-weight:500;color:#2b2b26}
  code{background:#ece7da;padding:1px 5px;border-radius:4px;font-size:12px}
</style>
</head>
<body>
<h1>太空扩展 · 贴图对照</h1>
<p>按<b>真实棋盘比例</b>排列：虚线方框就是一格（26.9 像素）。左侧几格是井（铺在地上，绿底），右侧是空间站舱格（绿色换成<b>甲板灰底</b>，因为它们其实站在钢灰甲板上）。窗口窄的话可以横向滚动看图。</p>
<div class="scroll"><div class="frame">
${svg}
</div></div>
<div class="legend">
  <b>对照要点</b><br>
  ① 光照方向：全部西北受光、东南背光，投影朝右下。<br>
  ② 描边粗细：0.42 ~ 0.72px，不粗不糊；<br>
  ③ 1×1 的目标宽度是 29~30 像素（和 era7 装配坞对齐）；<br>
  ④ 阵营色只占一小块。
</div>
<p style="margin-top:18px">重跑：<code>node --experimental-strip-types scripts/unit-art-sheet.ts</code> 然后 <code>...unit-art-sheet-html.ts</code></p>
</body>
</html>`;

fs.writeFileSync(OUT, html, 'utf8');
console.log(`写好 ${OUT}`);
