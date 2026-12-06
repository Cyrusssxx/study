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
check('真题卷文件数 29', files.length, 29);
let bad = [];
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  for (const it of d.items) {
    for (const k of ['q', 'an']) {
      for (const ctx of badBreaks(it[k])) bad.push(`${f}/${it.i}/${k}: ${ctx}`);
    }
  }
}
check('全 29 卷无中文拆词硬换行', bad.slice(0, 8), []);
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

// mock9 / mock10 转录污染 + 代码排版回归（2026-12-06）
const m9 = JSON.parse(fs.readFileSync(path.join(DIR, 'zt_mock9.json'), 'utf8'));
const m10 = JSON.parse(fs.readFileSync(path.join(DIR, 'zt_mock10.json'), 'utf8'));
const q40 = m9.items.find(x => x.i === 40);
check('mock9 Q40 答案仍为 B', q40.a, 'B');
check('mock9 Q40 选项 D 无分节标题混入', q40.o[3], '70 ms');
const allText = [m9, m10].flatMap(d => d.items.flatMap(it => [it.q, it.an, it.kp || '', ...it.o])).join('');
check('两卷无 C1 控制字符（\\x90 装饰符）', /[\x7f-\x9f]/.test(allText), false);
check('两卷选项无「第41～47题」引导语', /第\s*41\s*[～~]\s*47\s*题/.test([m9, m10].flatMap(d => d.items.flatMap(it => it.o)).join('')), false);
// 中文说明被误判成代码、代码被拼坏：用「中文进 pre」和「助记符粘连」双重检查
let cnInPre = 0, glued = 0;
for (const d of [m9, m10]) for (const it of d.items) {
  for (const m of String(it.q).matchAll(/<pre[^>]*>([\s\S]*?)<\/pre>/g)) {
    const plain = m[1].replace(/<[^>]+>/g, '');
    // 代码块里允许 C 注释含中文（/* … */ 或 // …），但不允许整段中文题干
    const stripped = plain.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\/\/.*$/gm, '');
    if ((stripped.match(/[\u4e00-\u9fff]/g) || []).length > 8) cnInPre++;
  }
  if (/(?:load|add|sub|bne|addi|store|loop)[A-Z(\d]/.test(it.q)) glued++;
}
check('无整段中文题干被包进 pre', cnInPre, 0);
check('无汇编助记符被拼坏（loadR1 / addR3）', glued, 0);
check('mock9 Q20 代码段完整（I1 load 到 I5 add）',
  /I1：load R1, 0\(R2\)/.test(m9.items[19].q) && /I5：add[\s\S]*R8, R7, R3/.test(m9.items[19].q), true);
check('mock10 Q44 代码段完整（loop → bne → add）',
  /loop: add[\s\S]*bne[\s\S]*R1, R0, loop[\s\S]*add[\s\S]*R5, R3, R6/.test(m10.items[43].q), true);
check('mock10 Q2/Q7 中文题干未被撕进 pre',
  !/<pre[^>]*>[^<]*与后继/.test(m10.items[1].q) && !/<pre[^>]*>[^<]*有向图G/.test(m10.items[6].q), true);
check('mock10 Q43 分数括号不拆行（（3 分））', /（3 分）/.test(m10.items[42].q), true);

// 注释贴行 + 小问换行（2026-12-06 第二轮）
check('mock9 Q20 注释贴指令末尾', /I2：add R3, R4, R5\s+\/\/ R3 ←R4 \+ R5/.test(m9.items[19].q), true);
check('mock9 Q41 C 结构注释贴字段末尾', /HashNode \*\*bucket;\s+\/\* 桶头指针数组\*\//.test(m9.items[40].q), true);
check('mock10 Q44 注释贴指令末尾', /loop: add R3, R3, R4\s+\/\/ R3 ←R3 \+ R4/.test(m10.items[43].q), true);
check('mock10 Q20 汇编续行拼回', /I2: add R3, R1, R4/.test(m10.items[19].q), true);
check('mock10 Q41 小问（1）（2）（3）分行',
  /（4 分）<br\/>（2）/.test(m10.items[40].q) && /（7 分）<br\/>（3）/.test(m10.items[40].q), true);
check('mock10 Q44 小问分行', /（3 分）<br\/>（2）/.test(m10.items[43].q), true);
check('mock9 Q41 小问分行', /（4 分）<br\/>（2）/.test(m9.items[40].q), true);
check('无哨兵 <KEEP> 泄露', /&lt;KEEP&gt;|<KEEP>/.test(allText), false);

// 答案解析页眉/续表头污染（2026-12-06 第三轮）
const ansText = [...m9.items, ...m10.items]
  .map(it => [it.an, it.kp || '', it.o.join('')].join('|')).join('');
check('答案/考点/选项无页眉「模拟试卷」污染', /模拟试卷|408 模拟/.test(ansText), false);
check('答案无跨页续表头「第N 题参考评分续」', /第\s*\d+\s*题参考评分续/.test(ansText), false);
check('mock9 Q40 选项 D 干净且答案为 B',
  m9.items[39].a === 'B' && m9.items[39].o[3] === '70 ms', true);

console.log(`\nPASS ${pass} / FAIL ${fail}`);
process.exit(fail ? 1 : 0);
