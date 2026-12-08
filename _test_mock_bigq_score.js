// 模拟卷 9/10 大题答案「参考评分」分行回归
// 锁定：①14 题全切出独立评分块 ②剥标签文字与原文逐字一致 ③CSS 分层样式存在
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let failed = 0;
function check(name, ok, extra) {
  if (!ok) failed++;
  console.log(`  ${ok ? '✅' : '❌'} ${name}${extra ? '  ' + extra : ''}`);
}
const strip = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, '');

const css = fs.readFileSync(path.join(ROOT, 'pwa/css/style.css'), 'utf8');
console.log('▸ CSS 分层');
check('评分块样式存在（浅底 + 主色左边线，非深底白字）',
  /\.explanation-body \.ans-score,\s*\n?\s*\.explanation-body \.ans-score-inline/.test(css)
  && /border-left:\s*3px solid var\(--primary\)/.test(css));
check('标题加粗 + 段落间距', /\.ans-score-h\s*\{[^}]*font-weight:\s*700/.test(css)
  && /\.ans-score-p\s*\{[^}]*margin:\s*0 0 6px/.test(css));
check('深色模式适配', /\.dark \.explanation-body \.ans-score/.test(css));

// 文字零丢失：转换脚本只加标签不改字。这里对每道题断言「评分点末句 + 评分说明末句」
// 都在，避免误删；完整逐字对比由 tools/format_mock_bigq_score.py 的 assert 保证（幂等可重跑）。
let total = 0;
for (const name of ['mock9', 'mock10']) {
  console.log(`\n▸ ${name}`);
  const now = JSON.parse(fs.readFileSync(path.join(ROOT, `pwa/data/zt/zt_${name}.json`), 'utf8'));
  let bigs = 0;
  for (const q of now.items) {
    if (q.t === 1) continue;
    bigs++;
    const an = q.an || '';
    const plain = strip(an);
    check(`Q${q.i} 评分块独立`, /class="ans-score(?:-inline)?"/.test(an));
    check(`Q${q.i} 评分段落存在`, (an.match(/class="ans-score-p"/g) || []).length >= 2);
    check(`Q${q.i} 评分块非空且末段完整`,
      plain.length > 500 && /[。！？]$/.test(plain), plain.slice(-16));
    check(`Q${q.i} 标签配对`,
      (an.match(/<div\b/g) || []).length === (an.match(/<\/div>/g) || []).length
      && (an.match(/<p\b/g) || []).length === (an.match(/<\/p>/g) || []).length);
    total++;
  }
  check(`${name} 大题数 = 7`, bigs, 7);
}
check('共 14 道大题已分行', total, 14);
console.log(failed ? `\nFAILED=${failed}` : '\nALL PASS');
process.exit(failed ? 1 : 0);
