/**
 * 零依赖 XLSX 写出器（只用到 node:zlib）。
 *
 *   node scripts/rogue-content-xlsx.mjs
 *
 * 输入 `.tmp/content.json`（`npm run rogue:content` 顺手导出的中间产物），
 * 输出 `docs/肉鸽内容表.xlsx`。
 *
 * 为什么不用 openpyxl：本机 pip 被代理挡住（502），装不上；而交付物必须是
 * 真 xlsx（用户要直接在 Excel 里改）。xlsx 本质是「一堆 XML 打进一个 zip」，
 * 这里就手写这一层，格式按 ECMA-376 的最小可用子集来。
 *
 * 只用 `<c t="inlineStr">`，不建 sharedStrings —— 少一个文件、少一处对不齐的风险。
 * 写完记得过一遍 AIGC 标识脚本（见 docs/ROGUELIKE-CONTENT.md 末尾）。
 */
import fs from 'node:fs';
import zlib from 'node:zlib';

/* ------------------------------------------------------------------ zip */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i += 1) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    const body = zlib.deflateRawSync(raw, { level: 9 });
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 文件名
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);

    locals.push(local, name, body);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const cdSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

/* ------------------------------------------------------------------ xml 小工具 */

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

const colName = (n) => {
  let s = '';
  let x = n;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
};

/* 样式索引（和 styles.xml 的 cellXfs 顺序一一对应） */
const S = { DEFAULT: 0, HEADER: 1, BODY: 2, BAND: 3, INPUT: 4, TITLE: 5, MUTED: 6, STRONG: 7 };

const COLORS = {
  headerBg: '4472C4',
  headerFg: 'FFFFFF',
  band: 'F2F5FB',
  input: 'D9E2F3',
  border: 'BFBFBF',
  title: '1F3864',
  muted: '7F7F7F',
};

function stylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5">
<font><sz val="11"/><name val="微软雅黑"/></font>
<font><b/><sz val="11"/><color rgb="FF${COLORS.headerFg}"/><name val="微软雅黑"/></font>
<font><b/><sz val="15"/><color rgb="FF${COLORS.title}"/><name val="微软雅黑"/></font>
<font><sz val="9"/><color rgb="FF${COLORS.muted}"/><name val="微软雅黑"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF${COLORS.headerBg}"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF${COLORS.band}"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF${COLORS.input}"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FF${COLORS.border}"/></left><right style="thin"><color rgb="FF${COLORS.border}"/></right><top style="thin"><color rgb="FF${COLORS.border}"/></top><bottom style="thin"><color rgb="FF${COLORS.border}"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyBorder="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyBorder="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="常规" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

/**
 * 一张表：`rows` 是二维数组，元素为 `{ v, s }`：
 *   v = 字符串/数字；s = 样式索引（省略 = BODY）。
 * `merges` 只给说明页用。
 */
function sheetXml({ rows, widths = [], freeze = null, filter = null, merges = [] }) {
  const parts = [];
  parts.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  parts.push(
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
  );
  const lastRow = rows.length;
  const lastCol = rows.reduce((n, r) => Math.max(n, r.length), 0);
  parts.push(`<dimension ref="A1:${colName(lastCol)}${Math.max(1, lastRow)}"/>`);
  parts.push('<sheetViews><sheetView workbookViewId="0"');
  if (freeze) {
    const [xSplit, ySplit, topLeft] = freeze;
    parts.push('>');
    parts.push(
      `<pane xSplit="${xSplit}" ySplit="${ySplit}" topLeftCell="${topLeft}" activePane="bottomRight" state="frozen"/>`,
    );
    parts.push('<selection pane="bottomRight" activeCell="' + topLeft + '" sqref="' + topLeft + '"/>');
    parts.push('</sheetView></sheetViews>');
  } else {
    parts.push('><selection activeCell="A1" sqref="A1"/></sheetView></sheetViews>');
  }
  parts.push('<sheetFormatPr defaultRowHeight="15"/>');
  if (widths.length) {
    parts.push('<cols>');
    widths.forEach((w, i) => {
      parts.push(`<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`);
    });
    parts.push('</cols>');
  }
  parts.push('<sheetData>');
  rows.forEach((row, ri) => {
    const cells = [];
    row.forEach((cell, ci) => {
      if (cell === null || cell === undefined) return;
      const v = cell.v;
      if (v === null || v === undefined || v === '') return;
      const ref = `${colName(ci + 1)}${ri + 1}`;
      const s = cell.s ?? S.BODY;
      if (typeof v === 'number' && Number.isFinite(v)) {
        cells.push(`<c r="${ref}" s="${s}"><v>${v}</v></c>`);
      } else {
        cells.push(`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
      }
    });
    const ht = row.height ? ` ht="${row.height}" customHeight="1"` : '';
    cells.push('');
    parts.push(`<row r="${ri + 1}"${ht}>${cells.join('')}</row>`);
  });
  parts.push('</sheetData>');
  if (filter) parts.push(`<autoFilter ref="${filter}"/>`);
  if (merges.length) {
    parts.push(`<mergeCells count="${merges.length}">`);
    for (const m of merges) parts.push(`<mergeCell ref="${m}"/>`);
    parts.push('</mergeCells>');
  }
  parts.push('</worksheet>');
  return parts.join('');
}

/* ------------------------------------------------------------------ 数据 → 表 */

const RAW = JSON.parse(fs.readFileSync('.tmp/content.json', 'utf-8'));
if (!RAW.events?.length) {
  throw new Error('先跑 npm run rogue:content（它会导出 .tmp/content.json）');
}
const HEAD = (cols) => cols.map((v) => ({ v, s: S.HEADER }));

/** 表格页：第 1 行表头，数据从第 2 行起；最后一列是「改成 / 备注」（浅蓝底） */
function tableSheet({ head, rows, widths, freeze, filter }) {
  const body = [];
  rows.forEach((r, i) => {
    const s = i % 2 === 1 ? S.BAND : S.BODY;
    body.push(r.map((v, ci) => (ci === r.length - 1 ? { v, s: S.INPUT } : { v, s })));
  });
  return {
    rows: [Object.assign(HEAD(head), { height: 26 }), ...body],
    widths,
    freeze,
    filter,
  };
}

/* ---- 说明 ---- */
const noteRow = (text, style) => [{ v: text, s: style }];
const coefHead = HEAD(['系数', '第一层', '第二层', '第三层']);
const coefBody = [
  ['钱（PRICE_SCALE）', '×1', '×4', '×9'],
  ['攻 / 甲 / 血（BUFF_SCALE）', '×1', '×2', '×4'],
  ['藏品：攻击 / 护甲 / 生命', '+1 / +1 / +6', '+2 / +2 / +9', '+3 / +2 / +12'],
].map((r) => r.map((v) => ({ v, s: S.BODY })));

const guide = [
  ['怎么用：', S.STRONG],
  ['1. 白底列是数据，可以直接改成你想要的数；浅蓝底的「改成 / 备注」列留给你写结论，我按它改代码。', S.BODY],
  ['2. 事件里的金币按「钱」系数换算；「用钱换兵 / 换藏品」还有一道上限：花钱不超过那件东西价值的 90%。', S.BODY],
  ['3. 决议「买通」的花费走 BUFF_SCALE（1:2:4）——它买的是“敌人少 2 个兵”，这件事不随层涨价。', S.BODY],
  ['4. 移动、减兵、破城、敌军掉血不参与层换算（节奏或百分比）。', S.BODY],
  ['5. 带赌博的选项写成「赢：… ／ 输：…」，两栏都是净变化（已含先付的那笔）。', S.BODY],
  ['6. 「休整」的征召 / 犒军价格由当前层兵价算出，不是写死的数；改它要动公式而不是改数。', S.BODY],
];

const guideRows = [
  [{ v: '肉鸽 2.0 · 内容总表', s: S.TITLE }],
  [{ v: `生成日期 ${RAW.meta.generated} ｜ 由 scripts/rogue-content.ts（npm run rogue:content）从代码跑出来，数值即游戏内数值；改完代码重跑一次即可刷新。`, s: S.MUTED }],
  [{ v: '' }],
  [{ v: '层系数（表里“第二层 / 第三层”那两列就是按下表换算后的实际值）', s: S.STRONG }],
  coefHead,
  ...coefBody,
  [{ v: '' }],
  ...guide.map(([v, s]) => [{ v, s }]),
];

const sheets = [
  {
    name: '说明',
    data: {
      rows: guideRows,
      widths: [30, 20, 20, 46],
      merges: ['A1:D1', 'A2:D2', 'A4:D4', ...guide.map((_, i) => `A${10 + i}:D${10 + i}`)],
    },
  },
  {
    name: '藏品',
    data: tableSheet({
      head: ['ID', '名称', '效果（文案）', '第一层', '第二层', '第三层', '基准价', '售价', '改成 / 备注'],
      rows: RAW.relics.map((r) => [r.id, r.name, r.note, ...r.values, r.base, r.price, '']),
      widths: [12, 12, 36, 22, 22, 22, 9, 9, 24],
      freeze: [2, 1, 'C2'],
    }),
  },
  {
    name: '临时增益',
    data: tableSheet({
      head: ['类型', 'ID', '名称', '第一层', '第二层', '第三层', '改成 / 备注'],
      rows: [
        ...RAW.decisions.map((d) => ['临战决议', d.id, d.label, d.l1, d.l2, d.l3, '']),
        ...RAW.supply.map((s) => {
          const row = ['商店补给', `supply-L${s.layer}`, `${s.name}（第${s.layer}层 · ${s.price} 金）`, '', '', '', ''];
          row[2 + s.layer] = s.effect;
          return row;
        }),
      ],
      widths: [12, 14, 30, 30, 30, 30, 24],
      freeze: [3, 1, 'D2'],
    }),
  },
  {
    name: '事件',
    data: tableSheet({
      head: ['事件', '选项', '提示文案', '第一层实际', '第二层实际', '第三层实际', '改成 / 备注'],
      rows: RAW.events.map((e) => [e.eventTitle, e.label, e.hint, e.l1, e.l2, e.l3, '']),
      widths: [14, 12, 30, 30, 30, 30, 24],
      freeze: [2, 1, 'C2'],
      filter: `A1:G${RAW.events.length + 1}`,
    }),
  },
  {
    name: '休整与试炼',
    data: {
      rows: [
        Object.assign(HEAD(['类别', '名称', '第一层', '第二层', '第三层', '改成 / 备注']), { height: 26 }),
        ...RAW.rests.map((r, i) => {
          const s = i % 2 === 1 ? S.BAND : S.BODY;
          return [
            { v: '休整', s },
            { v: r.label, s },
            { v: r.l1, s },
            { v: r.l2, s },
            { v: r.l3, s },
            { v: '', s: S.INPUT },
          ];
        }),
        ...RAW.trials.map((t, i) => {
          const s = (RAW.rests.length + i) % 2 === 1 ? S.BAND : S.BODY;
          return [
            { v: '试炼', s },
            { v: t.name, s },
            { v: `敌方：${t.enemy}`, s },
            { v: '', s },
            { v: '', s },
            { v: `赢了带走：${t.reward}`, s: S.INPUT },
          ];
        }),
      ],
      widths: [10, 14, 34, 34, 34, 26],
      freeze: [2, 1, 'C2'],
      merges: RAW.trials.map((_, i) => {
        const r = 2 + RAW.rests.length + i;
        return `C${r}:E${r}`;
      }),
    },
  },
];

/* ------------------------------------------------------------------ 打包 */

const files = [];
files.push({
  name: '[Content_Types].xml',
  data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheets
  .map(
    (_, i) =>
      `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  )
  .join('\n')}
</Types>`,
});

files.push({
  name: '_rels/.rels',
  data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
});

files.push({
  name: 'xl/workbook.xml',
  data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>
${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n')}
</sheets>
</workbook>`,
});

files.push({
  name: 'xl/_rels/workbook.xml.rels',
  data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheets
  .map(
    (_, i) =>
      `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
  )
  .join('\n')}
<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
});

files.push({ name: 'xl/styles.xml', data: stylesXml() });
sheets.forEach((s, i) => {
  files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.data) });
});

const out = 'docs/肉鸽内容表.xlsx';
fs.writeFileSync(out, zip(files));
console.log('wrote', out, fs.statSync(out).size, 'bytes,', sheets.length, 'sheets');
