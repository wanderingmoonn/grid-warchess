#!/usr/bin/env node
/**
 * 把 unit-art-sheet 产出的 SVG 包成一张 HTML，方便在预览面板里看。
 */

import fs from 'node:fs';

const SVG = (process.argv.find((a) => a.startsWith('--svg='))?.slice(6) ?? '.tmp/figs/space-step1.svg');
const OUT = (process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? '.tmp/figs/sheet.html');

const svg = fs.readFileSync(SVG, 'utf8');
const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>太空扩展 · 贴图对照</title>
<style>
  body{margin:0;padding:24px;background:#f4f1e9;font-family:-apple-system,"PingFang SC",Helvetica,Arial,sans-serif;color:#2b2b26}
  h1{font-size:17px;font-weight:500;margin:0 0 6px}
  p{font-size:13px;line-height:1.7;color:#5c5c53;margin:0 0 18px;max-width:820px}
  .frame{background:#fff;border:1px solid #d8d3c6;border-radius:10px;padding:14px;display:inline-block}
  svg{display:block;height:auto;max-width:100%}
  .legend{margin-top:16px;font-size:12.5px;color:#5c5c53;line-height:1.9}
  .legend b{font-weight:500;color:#2b2b26}
  code{background:#ece7da;padding:1px 5px;border-radius:4px;font-size:12px}
</style>
</head>
<body>
<h1>太空扩展 · 第 1 期贴图对照</h1>
<p>第 1 格是这次新画的<b>火箭发射井</b>（2×2）；第 2~4 格是 era7 / era6 已有的 1×1 建筑与民兵。虚线方框是<b>按真实棋盘画的格子</b>（一格 26.9 像素），井的虚线框是 2×2 大。看上图可以判断"这个井该占多大"。</p>
<div class="frame">
${svg}
</div>
<div class="legend">
  <b>对照要点</b><br>
  ① 光照方向：全部西北受光、东南背光，投影朝右下。<br>
  ② 描边粗细：0.42 ~ 0.72px，不粗不糊；<br>
  ③ 材质语言：军绿装甲 / 混凝土 / 暗钢 / 警示黄，和新井用的是同一套色；<br>
  ④ 阵营色只占一小块（台面左下一条斜带）。
</div>
<p style="margin-top:18px">重跑：<code>node --experimental-strip-types scripts/unit-art-sheet.ts</code></p>
</body>
</html>`;

fs.writeFileSync(OUT, html, 'utf8');
console.log(`写好 ${OUT}`);
