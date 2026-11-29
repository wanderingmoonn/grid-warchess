/**
 * 肉鸽 2.0 的**参数表**（Excel）。
 *
 *   node scripts/rogue-content-xlsx.mjs
 *
 * 输入 `.tmp/content.json` 的 `raw` 段（`npm run rogue:content` 导出），
 * 输出 `docs/肉鸽内容表.xlsx`。
 *
 * 这张表的定位：**一个字段一列，全是数字**——藏品就是 atk/armor/price，
 * 事件就是 gold/add.count/risk.chance，决议就是 atk/armor/cost。
 * 要改设计，直接改格子里的数，不用在句子里找数字。
 *
 * 为什么手写 OOXML 而不用 openpyxl：本机 pip 被代理挡住（502），装不上。
 * xlsx = 一堆 XML 打进 zip，这里就用 node:zlib 自己打；只用 inlineStr，
 * 不建 sharedStrings（少一个文件、少一处对不齐）。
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

const crc32 = (buf) => {
  let crc = -1;
  for (let i = 0; i < buf.length; i += 1) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
};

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
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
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

/* ------------------------------------------------------------------ xml */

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

/*
 * 样式索引（cellXfs 顺序）：
 *   0 默认  1 表头  2 正文  3 隔行底色  4 输入（浅蓝）
 *   5 标题  6 灰字  7 加粗正文  8 正文+百分比  9 隔行+百分比
 */
const S = { DEFAULT: 0, HEADER: 1, BODY: 2, BAND: 3, INPUT: 4, TITLE: 5, MUTED: 6, STRONG: 7, PCT: 8, PCT_BAND: 9 };

const C = {
  headerBg: '4472C4',
  headerFg: 'FFFFFF',
  band: 'F2F5FB',
  input: 'D9E2F3',
  border: 'BFBFBF',
  title: '1F3864',
  muted: '7F7F7F',
};

const stylesXml = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5">
<font><sz val="10"/><name val="微软雅黑"/></font>
<font><b/><sz val="10"/><color rgb="FF${C.headerFg}"/><name val="微软雅黑"/></font>
<font><b/><sz val="15"/><color rgb="FF${C.title}"/><name val="微软雅黑"/></font>
<font><sz val="9"/><color rgb="FF${C.muted}"/><name val="微软雅黑"/></font>
<font><b/><sz val="10"/><name val="微软雅黑"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF${C.headerBg}"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF${C.band}"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF${C.input}"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FF${C.border}"/></left><right style="thin"><color rgb="FF${C.border}"/></right><top style="thin"><color rgb="FF${C.border}"/></top><bottom style="thin"><color rgb="FF${C.border}"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyBorder="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyBorder="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf>
<xf numFmtId="9" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>
<xf numFmtId="9" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="常规" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/**
 * 一张表。`rows[r][c]` 可以是：
 *   普通值（数字 / 字符串 / null）—— 样式按“隔行”自动选；
 *   `{ v, s }` —— 指定样式（百分比列用 S.PCT / S.PCT_BAND）。
 */
function sheetXml({ rows, widths = [], freeze = null, filter = null }) {
  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  out.push(
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
  );
  const lastRow = Math.max(1, rows.length);
  const lastCol = rows.reduce((n, r) => Math.max(n, r.length), 0);
  out.push(`<dimension ref="A1:${colName(lastCol)}${lastRow}"/>`);

  if (freeze) {
    const [xSplit, ySplit, topLeft] = freeze;
    out.push(
      `<sheetViews><sheetView workbookViewId="0"><pane xSplit="${xSplit}" ySplit="${ySplit}" topLeftCell="${topLeft}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="${topLeft}" sqref="${topLeft}"/></sheetView></sheetViews>`,
    );
  } else {
    out.push('<sheetViews><sheetView workbookViewId="0"><selection activeCell="A1" sqref="A1"/></sheetView></sheetViews>');
  }
  out.push('<sheetFormatPr defaultRowHeight="15"/>');
  if (widths.length) {
    out.push('<cols>');
    widths.forEach((w, i) => out.push(`<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`));
    out.push('</cols>');
  }
  out.push('<sheetData>');
  rows.forEach((row, ri) => {
    const cells = [];
    row.forEach((cell, ci) => {
      if (cell === null || cell === undefined) return;
      const spec = typeof cell === 'object' ? cell : { v: cell };
      const v = spec.v;
      if (v === null || v === undefined || v === '') return;
      const ref = `${colName(ci + 1)}${ri + 1}`;
      const s = spec.s ?? S.BODY;
      if (typeof v === 'number' && Number.isFinite(v)) {
        cells.push(`<c r="${ref}" s="${s}"><v>${v}</v></c>`);
      } else {
        cells.push(`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
      }
    });
    const ht = row.height ? ` ht="${row.height}" customHeight="1"` : '';
    out.push(`<row r="${ri + 1}"${ht}>${cells.join('')}</row>`);
  });
  out.push('</sheetData>');
  if (filter) out.push(`<autoFilter ref="${filter}"/>`);
  out.push('</worksheet>');
  return out.join('');
}

/* ------------------------------------------------------------------ 数据 */

const DATA = JSON.parse(fs.readFileSync('.tmp/content.json', 'utf-8'));
const RAW = DATA.raw;
if (!RAW) throw new Error('先跑 npm run rogue:content（它会把 raw 段写进 .tmp/content.json）');

const HEAD = (cols) => Object.assign(cols.map((v) => ({ v, s: S.HEADER })), { height: 30 });
const num = (v) => (v === 0 || v === undefined || v === null ? null : v);
const pct = (v, band) => (v === 0 || v === undefined || v === null ? null : { v, s: band ? S.PCT_BAND : S.PCT });

const TIER = { 'layer-low': '本层基础兵', 'layer-mid': '本层中档兵', 'layer-high': '本层高级兵' };
const tierName = (type) => TIER[type] ?? type ?? '';

/** 事件效果 → 一行格子 */
function effectCells(effect) {
  const e = effect ?? {};
  const risk = e.risk ?? null;
  const win = risk?.win ?? {};
  const lose = risk?.lose ?? {};
  return {
    gold: num(e.gold),
    addType: e.add ? tierName(e.add.type) : e.addByClock ? `${RAW.worlds[e.addByClock.world] ?? e.addByClock.world}兵` : null,
    addCount: e.add?.count ?? e.addByClock?.count ?? null,
    removeType: e.remove ? tierName(e.remove.type) : null,
    removeCount: e.remove?.count ?? null,
    relic: e.relic ? (e.relic === 'random' ? '随机藏品' : e.relic) : win.relic ? '赌赢才给' : null,
    promote: e.promote ?? null,
    chance: risk?.chance ?? null,
    winGold: win.gold ?? null,
    winAdd: win.add ? `${tierName(win.add.type)}×${win.add.count}` : null,
    winOther: win.relic ? '藏品 ×1' : null,
    loseGold: lose?.gold ?? null,
    loseRemove: lose?.remove ? `${tierName(lose.remove.type)}×${lose.remove.count}` : null,
    lock: e.world?.lock ? (RAW.worlds[e.world.lock] ?? e.world.lock) : null,
    ban: e.world?.ban ? (RAW.worlds[e.world.ban] ?? e.world.ban) : null,
  };
}

/* ---- 藏品数值 ---- */
const relicCols = ['攻击', '护甲', '生命', '移动', '敌人少', '破城', '每层金', '每层兵', '商店折扣', '救人/层'];
/** 下标是 vals 里的位置：5 = 破城，7 = 商店折扣 */
const relicPct = new Set([5, 7]);
const relicRows = RAW.relics.map((r, i) => {
  const band = i % 2 === 1;
  const e = r.effect ?? {};
  const vals = [
    e.atk ?? 0,
    e.armor ?? 0,
    e.hp ?? 0,
    e.move ?? 0,
    e.enemyCut ?? 0,
    e.cityDamage ?? 0,
    e.goldPerLayer ?? 0,
    e.unitPerLayer ?? 0,
    e.shopOff ?? 0,
    e.revive ?? 0,
  ];
  return [
    r.id,
    r.name,
    ...vals.map((v, ci) => (relicPct.has(ci) ? pct(v, band) : num(v))),
    r.price,
    r.desc,
  ];
});

/* ---- 临时增益 ---- */
const decCols = ['攻击', '护甲', '生命', '移动', '敌人少', '城/工事', '敌军掉血', '临时兵', '花费金'];
/** 下标是 vals 里的位置：5 = 城/工事，6 = 敌军掉血 */
const decPct = new Set([5, 6]);
const decRows = RAW.decisions.map((d, i) => {
  const band = i % 2 === 1;
  const vals = [d.atk, d.armor, d.hp, d.move, d.enemyCut, d.cityDamage + d.defenseDamage, d.enemyHp, d.tempUnits, d.cost];
  return ['临战决议', d.id, d.label, ...vals.map((v, ci) => (decPct.has(ci) ? pct(v, band) : num(v))), d.hint];
});
decRows.push([
  '商店补给',
  'supply',
  '随军补给',
  null,
  RAW.supply.armor,
  RAW.supply.hp,
  null,
  null,
  null,
  null,
  null,
  RAW.supply.base,
  '效果与价格都按 BUFF_SCALE 走（L1×1 / L2×2 / L3×4）',
]);

/* ---- 事件选项 ---- */
const evRows = [];
let k = 0;
for (const ev of RAW.events) {
  for (const c of ev.choices) {
    const band = k % 2 === 1;
    k += 1;
    const f = effectCells(c.effect);
    evRows.push([
      ev.id,
      ev.title,
      c.label,
      f.gold,
      f.addType,
      f.addCount,
      f.removeType,
      f.removeCount,
      f.relic,
      f.promote,
      pct(f.chance, band),
      f.winGold,
      f.winAdd,
      f.winOther,
      f.loseGold,
      f.loseRemove,
      f.lock,
      f.ban,
      c.hint,
      null,
    ]);
  }
}

/* ---- 说明 ---- */
const guide = [
  ['这张表怎么用：', S.STRONG],
  ['三个池子各一张表：藏品数值 / 临时增益 / 事件选项。**一个字段一列，全是数字**——改哪个就改哪个格子。', S.BODY],
  ['空白 = 没有这一项；0 = 有这一项但值是 0（例如"加兵 0 个"不会出现，但"破城 0%"就是真的 0）。', S.BODY],
  ['百分比列（破城 / 商店折扣 / 城防 / 敌军掉血 / 胜率）填小数：0.3 = 30%。', S.BODY],
  ['表里只写**第一层的数**，二三层由下面的系数算出来——和游戏里一致。', S.BODY],
  ['「备注」列留空给你写结论；改完发我，我按表改代码再刷一版。', S.BODY],
];
const coef = [
  ['系数', '第一层', '第二层', '第三层'],
  ['钱（PRICE_SCALE）', '×1', '×4', '×9'],
  ['攻 / 甲 / 血（BUFF_SCALE）', '×1', '×2', '×4'],
  ['藏品：攻击 / 护甲 / 生命', '+1 / +1 / +6', '+2 / +2 / +9', '+3 / +2 / +12'],
];
const guideRows = [
  [{ v: '肉鸽 2.0 · 参数表', s: S.TITLE }],
  [{ v: `生成日期 ${DATA.meta.generated} ｜ 由 npm run rogue:content 从 src/roguelike/data.ts 直接导出，数值与代码一一对应`, s: S.MUTED }],
  [{ v: '' }],
  ...guide.map(([v, s]) => [{ v, s }]),
  [{ v: '' }],
  coef[0].map((v) => ({ v, s: S.HEADER })),
  ...coef.slice(1).map((r) => r.map((v) => ({ v, s: S.BODY }))),
];

const sheets = [
  { name: '说明', data: { rows: guideRows, widths: [30, 18, 18, 46] } },
  {
    name: '藏品数值',
    data: {
      rows: [HEAD(['ID', '名称', ...relicCols, '基准价', '效果说明']), ...relicRows],
      widths: [14, 12, 7, 7, 7, 7, 7, 7, 8, 8, 9, 9, 9, 42],
      freeze: [2, 1, 'C2'],
    },
  },
  {
    name: '临时增益',
    data: {
      rows: [HEAD(['类型', 'ID', '名称', ...decCols, '说明']), ...decRows],
      widths: [10, 12, 12, 7, 7, 7, 7, 7, 9, 9, 9, 9, 44],
      freeze: [3, 1, 'D2'],
    },
  },
  {
    name: '事件选项',
    data: {
      rows: [
        HEAD([
          '事件ID', '事件', '选项', '金币', '加兵', '加兵数', '减兵', '减兵数', '藏品', '整编',
          '胜率', '赢·金', '赢·兵', '赢·藏品', '输·金', '输·兵', '锁定史线', '排斥史线', '提示文案', '备注',
        ]),
        ...evRows,
      ],
      widths: [12, 12, 14, 8, 11, 7, 11, 7, 10, 6, 7, 8, 9, 8, 8, 9, 10, 10, 34, 16],
      freeze: [3, 1, 'D2'],
      filter: `A1:T${evRows.length + 1}`,
    },
  },
];

/* ------------------------------------------------------------------ 打包 */

const files = [
  {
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
  },
  {
    name: '_rels/.rels',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  },
  {
    name: 'xl/workbook.xml',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>
${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n')}
</sheets>
</workbook>`,
  },
  {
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
  },
  { name: 'xl/styles.xml', data: stylesXml() },
  ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.data) })),
];

const out = 'docs/肉鸽内容表.xlsx';
fs.writeFileSync(out, zip(files));
console.log(
  `wrote ${out}  ${fs.statSync(out).size} bytes  |  藏品 ${relicRows.length} · 增益 ${decRows.length} · 事件 ${evRows.length}`,
);
