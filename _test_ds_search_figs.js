/* 数据结构第 7 章查找补图：顺序查找 ASL / 分块查找步骤 / 散列表构造 / 散列 ASL 模板。
 * 契约：4 张独立 SVG 存在且合法、落进对应小节、图块带 data-fig（不参与行号）、
 * 落位在「★ 高频真题考点」之前、SVG 无 HTML 标签/深蓝底白字大色块。
 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
let fail = 0, pass = 0;
function check(name, got, want) {
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log('FAIL ' + name + ' => ' + JSON.stringify(got)); }
}

const notesRaw = read('pwa/data/notes/ds_notes.json');
const notes = JSON.parse(notesRaw);

const FIGS = [
  ['7.2.1 顺序查找',                    'ds_fig_seq_search_asl.svg',    '(n+1)/2',     '失败 = n+1'],
  ['7.2.3 分块查找',                    'ds_fig_block_search_steps.svg','成功 ASL',    '2×(1+1.5)'],
  ['7.5.1 散列表的基本概念',            'ds_fig_hash_construct.svg',    '线性探测',    '拉链法'],
  ['7.5.4 散列查找及性能分析的应用',    'ds_fig_hash_asl_template.svg', 'ASL成功 = 2.5','失败分母 p'],
];

function nodeHtml(section) {
  for (const c of notes.chapters) for (const s of c.sections || []) {
    for (const x of [s].concat(s.subsections || [])) {
      if ((x.section || '') === section) return x.html || '';
    }
  }
  return '';
}

check('SVG 文件均为合法 XML 且 680 宽', FIGS.every(([, svg]) => {
  const t = read('pwa/img/' + svg);
  return /^<svg[\s\S]*<\/svg>\s*$/.test(t.trim())
    && /viewBox="0 0 680 \d+"/.test(t)
    && !/<(div|span|p|b|i|br|table)\b/i.test(t);
}), true);

check('SVG 无深蓝底白字大色块', FIGS.every(([, svg]) => {
  const t = read('pwa/img/' + svg);
  return !/fill="#[0-9a-fA-F]{6}"[^>]*>\s*<\/rect>[\s\S]{0,80}fill="#ffffff"/.test(t)
    && !/fill="#1e3a8a"/.test(t);
}), true);

for (const [section, svg, kw1, kw2] of FIGS) {
  const h = nodeHtml(section);
  check(`${section} 图已落位`, h.includes('img/' + svg), true);
  check(`${section} 图块带 data-fig`, /<p class="paragraph" data-fig="\d+"><img class="fig-img"/.test(h), true);
  check(`${section} 图题带 data-fig`, /<p class="paragraph" data-fig="\d+"><b>图：/.test(h), true);
  check(`${section} 图在 ★ 前`, (() => {
    const i = h.indexOf('img/' + svg), j = h.indexOf('★ 高频真题考点');
    return i >= 0 && (j < 0 || i < j);
  })(), true);
  const t = read('pwa/img/' + svg);
  check(`${svg} 内容含关键结论`, t.includes(kw1) && t.includes(kw2), true);
}

check('写盘 indent1 + CRLF + 无尾换行', (() => {
  const b = fs.readFileSync(path.join(ROOT, 'pwa/data/notes/ds_notes.json'));
  const s = b.toString('utf8');
  return b.includes(Buffer.from('\r\n')) && s.startsWith('{\r\n "subject"') && b[b.length - 1] === 0x7d;
})(), true);

console.log(`\n结果: ${pass} / ${pass + fail}${fail ? '，' + fail + ' 失败' : '，全部通过'}`);
process.exit(fail ? 1 : 0);
