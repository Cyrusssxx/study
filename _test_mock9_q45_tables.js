// mock9 Q45：信号量表 + 三进程伪代码表必须为真表格，不能压成一坨纯文本
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let failed = 0;
function check(name, ok, extra) {
  if (!ok) failed++;
  console.log(`  ${ok ? '✅' : '❌'} ${name}${extra ? '  ' + extra : ''}`);
}

const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_mock9.json'), 'utf8'));
const q = data.items.find(x => x.i === 45);
const an = (q && q.an) || '';
const css = fs.readFileSync(path.join(ROOT, 'pwa/css/style.css'), 'utf8');

console.log('▸ 数据表');
check('两张表都在', (an.match(/<table\b/g) || []).length === 2);
const sig = (an.match(/<table class="q-table">[\s\S]*?<\/table>/) || [''])[0];
check('信号量表头三列', /<th>信号量<\/th><th>初值<\/th><th>作用<\/th>/.test(sig));
check('五行信号量齐全', ['allowA', 'allowB', 'empty', 'full', 'mutex'].every(k => sig.includes(`<td>${k}</td>`)));
check('初值 2/4/6/0/1', /<td>2<\/td>[\s\S]*<td>4<\/td>[\s\S]*<td>6<\/td>[\s\S]*<td>0<\/td>[\s\S]*<td>1<\/td>/.test(sig));
check('压扁文本已清除', !/信号量初值作用|allowA2控制/.test(an));
check('累计生成数变量带下标', /N<sub>A<\/sub>.*N<sub>B<\/sub>/.test(an) && !/(?<![<\w])NA|NB(?!<)/.test(an));

console.log('▸ 伪代码表');
const proc = (an.match(/<table class="q-table q-table-code">[\s\S]*?<\/table>/) || [''])[0];
check('三列进程表头', ['进程 A', '进程 B', '进程 C'].every(k => proc.includes(`<th>${k}</th>`)));
check('三段代码块', (proc.match(/<pre class="proc-code">/g) || []).length === 3);
check('三段都是 while(true)', (proc.match(/while \(true\) \{/g) || []).length === 3);
check('OCR 错字 while→whiOe 已修', !/whiOe/.test(an));
check('中文行在代码内', ['生成一条甲类记录;', '生成一条乙类记录;', '从缓冲区取出一条记录;'].every(k => proc.includes(k)));
check('表格标签配对',
  (an.match(/<table\b/g) || []).length === (an.match(/<\/table>/g) || []).length
  && (an.match(/<pre\b/g) || []).length === (an.match(/<\/pre>/g) || []).length
  && (an.match(/<p\b/g) || []).length === (an.match(/<\/p>/g) || []).length);

console.log('▸ CSS');
check('伪代码表单元格左对齐顶对齐', /\.explanation-body table\.q-table-code td \{[^}]*vertical-align:\s*top;[^}]*text-align:\s*left/.test(css));
check('代码不吃全局 pre 边框/底色', /\.explanation-body table\.q-table-code pre\.proc-code \{[\s\S]*?border:\s*0[\s\S]*?background:\s*transparent/.test(css));

console.log(failed ? `\nFAILED=${failed}` : '\nALL PASS');
process.exit(failed ? 1 : 0);
