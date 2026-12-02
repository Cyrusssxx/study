// 真题数据：PDF 转录的句中硬换行不得回归
// 中文/中文标点之间的 <br/> 会把每行钉死、括号拆成两行（mock1019-31「低地/址端」「（/）。」）；
// 列举项（Ⅰ、①、A.、(1)…）与公式/标签边界的 <br/> 是有效排版，必须保留。
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIR = path.join(ROOT, 'pwa/data/zt');
const BR = /<br\s*\/?>/g;
const CJK = /[\u4e00-\u9fff\u3000-\u303f，。；：、（）【】《》“”‘’？！]/;
const ENUM = /^(?:[IVXLC]+\s*[、.．]|\d+\s*[、.．）)]|[①-⑳]|（\d+）|[A-Da-d][、.．]|[（(][A-Da-d][）)])/;
const TAG = /^<\/?[a-zA-Z][\w-]*[^>]*>/;

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}

function badBreaks(s) {
  const out = [];
  for (const m of String(s || '').matchAll(BR)) {
    const before = m.index ? s[m.index - 1] : '';
    const rest = s.slice(m.index + m[0].length).trimStart();
    const nxt = rest[0] || '';
    if (ENUM.test(rest) || TAG.test(rest) || before === '>') continue;
    if (CJK.test(before) && CJK.test(nxt)) out.push(s.slice(Math.max(0, m.index - 12), m.index + m[0].length + 12));
  }
  return out;
}

const files = fs.readdirSync(DIR).filter(f => /^zt_.*\.json$/.test(f)).sort();
check('真题卷文件数 27', files.length, 27);
let bad = [];
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  for (const it of d.items) {
    for (const k of ['q', 'an']) {
      for (const ctx of badBreaks(it[k])) bad.push(`${f}/${it.i}/${k}: ${ctx}`);
    }
  }
}
check('全 27 卷无中文拆词硬换行', bad.slice(0, 8), []);
check('残留数量', bad.length, 0);

const m1019 = JSON.parse(fs.readFileSync(path.join(DIR, 'zt_mock1019.json'), 'utf8'));
const q31 = m1019.items.find(x => x.i === 31);
const an31 = q31.an || '';
check('用户报的第31题题干连写「低地址端」', /低地址端划出/.test(q31.q), true);
check('第31题括号不再拆行', /的取值范围是（）/.test(q31.q), true);
check('第31题题干无硬换行', /<br/.test(q31.q), false);
check('第31题解析无硬换行', /<br/.test(an31), false);
check('第31题答案仍为 B', q31.a, 'B');
check('第31题选项仍 4 个', q31.o.length, 4);

// 列举型换行必须活着：删掉后 I、II、III 会粘成一坨
const m2020 = JSON.parse(fs.readFileSync(path.join(DIR, 'zt_2020.json'), 'utf8'));
const q12 = m2020.items.find(x => x.i === 12);
check('列举项 I、II 之间的换行保留', /I、ALU<br\/>II、指令寄存器/.test(q12.q), true);
const m2026 = JSON.parse(fs.readFileSync(path.join(DIR, 'zt_2026.json'), 'utf8'));
check('2026 卷仍保留结构性换行', m2026.items.some(it => /<br\s*\/?>/.test(it.q || '') || /<br\s*\/?>/.test(it.an || '')), true);

console.log(`\nPASS ${pass} / FAIL ${fail}`);
process.exit(fail ? 1 : 0);
