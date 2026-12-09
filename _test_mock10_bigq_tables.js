// mock10 大题：Q42 事件 ve/vl、Q44 方案对比、Q47 ACK 确认号三张表必须是真表格
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let failed = 0;
function check(name, ok, extra) {
  if (!ok) failed++;
  console.log(`  ${ok ? '✅' : '❌'} ${name}${extra ? '  ' + extra : ''}`);
}

const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_mock10.json'), 'utf8'));
const get = n => (data.items.find(x => x.i === n) || {}).an || '';

console.log('▸ Q42 事件 ve/vl 表');
const q42 = get(42);
check('一张表', (q42.match(/<table\b/g) || []).length === 1);
check('10 列表头（事件 + v1..v9）', /<th>事件<\/th>[\s\S]*<th>v<sub>9<\/sub><\/th>/.test(q42)
  && (q42.match(/<th>/g) || []).length === 10);
check('ve/vl 两行齐全', /<td>v<sub>e<\/sub><\/td>[\s\S]*<td>v<sub>l<\/sub><\/td>/.test(q42));
check('27 天工期数值在表内', /<td>27<\/td>[\s\S]*<td>27<\/td>/.test(q42));
check('压扁文本已清除', !/事件v1v2v3v4v5v6v7v8v9ve0/.test(q42));
check('正文不再误用代码块', !/<pre><code class="language-c">例如/.test(q42));

console.log('▸ Q44 方案对比表');
const q44 = get(44);
check('一张表', (q44.match(/<table\b/g) || []).length === 1);
check('五列表头', ['方案','分支决策时点','总周期数','时钟周期','执行时间']
  .every((k, i) => q44.includes('<th>' + k + '</th>')));
check('原方案/新方案两行', ['原方案','新方案','MEM 段结束','EX 段结束','26ns','27.6ns']
  .every(k => q44.includes('<td>' + k + '</td>')));
check('压扁文本已清除', !/方案分支决策时点总周期数/.test(q44));
check('评分要点仍在', (q44.match(/ans-score-inline/g) || []).length >= 1 && q44.includes('【评分要点】'));

console.log('▸ Q47 ACK 确认号表');
const q47 = get(47);
check('一张表', (q47.match(/<table\b/g) || []).length === 1);
check('三列表头', ['甲实际收到的 ACK','确认号','对甲的含义'].every(k => q47.includes('<th>' + k + '</th>')));
check('三份 ACK 行齐全', ['第 1 份','第 2 份','第 3 份'].every(k => q47.includes('<td>' + k + '</td>')));
check('1501 与新确认/冗余含义', /<td>1501<\/td>[\s\S]*确认 D<sub>1<\/sub>/.test(q47)
  && /第 1 份冗余 ACK/.test(q47) && /第 2 份冗余 ACK/.test(q47));
check('压扁文本已清除', !/甲实际收到的ACK确认号对甲的含义/.test(q47));
check('评分要点仍在', (q47.match(/ans-score-inline/g) || []).length >= 1 && q47.includes('【评分要点】'));

console.log('▸ 全局标签配对');
for (const n of [42, 44, 47]) {
  const a = get(n);
  check(`Q${n} table/pre 配对`,
    (a.match(/<table\b/g) || []).length === (a.match(/<\/table>/g) || []).length
    && (a.match(/<pre\b/g) || []).length === (a.match(/<\/pre>/g) || []).length);
}
check('Q42/Q44/Q47 p 严格配对', [42, 44, 47].every(n => {
  const a = get(n);
  return (a.match(/<p\b/g) || []).length === (a.match(/<\/p>/g) || []).length;
}));

console.log(failed ? `\nFAILED=${failed}` : '\nALL PASS');
process.exit(failed ? 1 : 0);
