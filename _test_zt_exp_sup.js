// 真题/模拟卷指数与底数角标回归（2026-12-02）
// 用法：NODE_PATH=<workspace>/node_modules node _test_zt_exp_sup.js
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const mock = n => read(`pwa/data/zt/zt_mock${n}.json`);
const item = (d, n) => d.items.find(x => x.i === n);

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name,
    ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}

console.log('--- 一、用户报的第16题 ---');
const q16 = item(mock('1019'), 16);
check('选项 B/C/D 的 2²³ / 2²⁴ 有上标', q16.o.slice(1),
  ['2<sup>23</sup> + 1', '2<sup>24</sup> + 1', '2<sup>24</sup> + 2']);
check('解析里 2²⁴ / 2²⁰ / 2²³ 都有上标',
  [q16.an.includes('2<sup>24</sup> + 1'), q16.an.includes('最低的2<sup>20</sup> 位'),
    q16.an.includes('2(2<sup>23</sup> + 1)')], [true, true, true]);
check('解析里 (0.11)₂ 有下标', q16.an.includes('(0.11)<sub>2</sub>'), true);
check('答案仍是 C', q16.a, 'C');

console.log('\n--- 二、跨卷同类点 ---');
const cases = [
  ['mock1019-17 32K=2¹⁵', () => item(mock('1019'), 17).an.includes('32K = 2<sup>15</sup>')],
  ['mock1019-19 10⁶ / 10⁻¹²', () => {
    const s = item(mock('1019'), 19).an;
    return s.includes('10<sup>6</sup>') && s.includes('10<sup>−12</sup>') && s.includes('10<sup>−3</sup>');
  }],
  ['mock1019-34 log₂', () => item(mock('1019'), 34).an.includes('log<sub>2</sub>')],
  ['mock2-15 2²² / 2¹³', () => item(mock('2'), 15).an.includes('64M=2<sup>22</sup>，共有2<sup>13</sup>=8192行')],
  ['mock3-39 G=2³⁰', () => item(mock('3'), 39).q.includes('G=2<sup>30</sup>')],
  ['mock4-13 选项 2¹⁵ / 2³²', () => item(mock('4'), 13).o,
    ['2<sup>15</sup>', '−2<sup>15</sup>', '2<sup>32</sup> −2<sup>15</sup>', '2<sup>31</sup>']],
  ['mock4-20 扩展操作码 2⁴ / 2⁶', () => item(mock('4'), 20).o[2],
    '(2<sup>4</sup> −𝑃)2<sup>6</sup> −⌈𝑄/2<sup>6</sup>⌉'],
  ['mock6-19 2¹¹', () => item(mock('6'), 19).q.includes('可寻址2<sup>11</sup> = 2048')],
  ['mock7-21 5×10⁶', () => item(mock('7'), 21).an.includes('5×10<sup>6</sup>B/s')],
  ['mock8-27 2⁴⁸ / 2¹³', () => {
    const q = item(mock('8'), 27).q;
    return q.includes('2<sup>48</sup>') && q.includes('2<sup>13</sup>');
  }],
  ['mock1-14 (...)₂ × 2ⁿ', () => item(mock('1'), 14).o[1],
    '(1.00000000000000000000000)<sub>2</sub> × 2<sup>1</sup>'],
  ['mock5-4 ⌊log₂⌋', () => item(mock('5'), 4).o[0],
    '[⌊log<sub>2</sub>(p+1)⌋]=[⌊log<sub>2</sub>(q+1)⌋]'],
  ['mock7-10 排序表 log₂', () => item(mock('7'), 10).an.includes('O(nlog<sub>2</sub>n)')],
];
for (const [name, fn, want] of cases) check(name, fn(), want === undefined ? true : want);

console.log('\n--- 三、正式卷同类点 ---');
const zt26 = read('pwa/data/zt/zt_2026.json');
check('2026-4 ceil(log₂ n) 两处',
  (item(zt26, 4).an.match(/ceil\(log₂ n\)/g) || []).length, 2);

console.log('\n--- 四、全模拟卷不得残留裸角标 ---');
const forbidden = [
  ['log2 未转下标', /log2(?!<sub>)/],
  ['1og2 转录错', /1og2/],
  ['2" 上标误识别', /2"(?!>)/],
  ['2° 上标误识别', /2°/],
  ['𝑂(𝑛2) 未转上标', /𝑂\([^{)]*2\)/],
];
// 先剥 HTML 标签：img/fig 的 alt="…H2" 这类属性引号不是上标误识别
const stripTags = s => String(s || '')
  .replace(/<sub>/g, '{sub}').replace(/<sup>/g, '{sup}')
  .replace(/<[^>]*>/g, '');
for (const n of ['1', '1019', '2', '3', '4', '5', '6', '7', '8']) {
  const d = mock(n);
  const bad = [];
  for (const it of d.items) {
    for (const k of ['q', 'an', 'kp']) {
      const s = stripTags(it[k]);
      for (const [label, re] of forbidden) if (re.test(s)) bad.push(`${it.i}/${k}:${label}`);
    }
    for (const o of it.o || []) {
      const s = stripTags(o);
      for (const [label, re] of forbidden) if (re.test(s)) bad.push(`${it.i}/o:${label}`);
    }
  }
  check(`mock${n} 无裸角标残留`, bad, []);
}

console.log('\n--- 五、数据与格式完整性 ---');
for (const n of ['1', '1019', '2', '3', '4', '5', '6', '7', '8']) {
  const p = path.join(ROOT, `pwa/data/zt/zt_mock${n}.json`);
  const raw = fs.readFileSync(p, 'utf8');
  const d = JSON.parse(raw);
  check(`mock${n} 格式（indent1 / LF / 无尾换行）`,
    [raw.includes('\r'), raw.endsWith('\n'), raw === JSON.stringify(d, null, 1)],
    [false, false, true]);
  check(`mock${n} 题数仍为 47`, d.items.length, 47);
}

console.log(`\n结果: ${pass} / ${pass + fail}，${fail ? '有失败' : '全部通过'}`);
process.exit(fail ? 1 : 0);
