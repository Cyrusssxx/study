// OS 3.2.5 独立小节 + 流程图「抖动/工作集」「管程」节点 + 4.2.5 跳转别名
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let failed = 0;
function check(name, ok, extra) {
  if (!ok) failed++;
  console.log(`  ${ok ? '✅' : '❌'} ${name}${extra ? '  ' + extra : ''}`);
}
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const notes = JSON.parse(read('pwa/data/notes/os_notes.json'));
const flow = JSON.parse(read('pwa/data/os_flow.json'));
const html = read('pwa/notes.html');

console.log('▸ 3.2.5 独立小节');
const secs = notes.chapters[2].sections[1].subsections;
const names = secs.map(s => s.section);
const i = names.findIndex(n => n.startsWith('3.2.5'));
check('小节存在', i >= 0);
if (i >= 0) {
  check('夹在 3.2.4 与 3.2.6 之间', names[i - 1].startsWith('3.2.4') && names[i + 1].startsWith('3.2.6'));
  const s = secs[i];
  check('标记为核心重点', s.core === true && s.important === true);
  check('含四大锚点', s.tocAnchors.length === 4 && s.tocAnchors.every(a => s.html.includes(a.match)));
  check('内容覆盖定义/关系/措施/易错',
    ['抖动（颠簸）', '工作集 W(t,Δ)', '工作集 ⊆ 驻留集 ⊆ 内存', 'L ≈ S', 'Belady'].every(k => s.html.includes(k)));
  check('表格三列四行', (() => {
    const t = (s.html.match(/<table>[\s\S]*?<\/table>/) || [''])[0];
    return (t.match(/<th>/g) || []).length === 4 && (t.match(/<tr>/g) || []).length === 4;
  })());
}

console.log('▸ 流程图节点');
const all = flow.groups.flatMap(g => g.items);
for (const [name, sec] of [['抖动（颠簸）与工作集', '3.2.5'], ['管程：结构与条件变量', '2.3.6']]) {
  const it = all.find(x => x.n === name);
  check(`${name} 存在`, !!it);
  if (it) {
    check(`${name} 节号 ${sec}`, it.sec === sec);
    check(`${name} 说明有重点标记`, /\[\[k:/.test(it.order) && /\[\[w:/.test(it.order));
    check(`${name} 内联 SVG 配对`,
      it.inline.includes('<svg') && it.inline.includes('</svg>')
      && it.inline.includes('<figure') && it.inline.includes('</figure>')
      && (it.inline.match(/<rect/g) || []).length === (it.inline.match(/<rect[^>]*\/>/g) || []).length
      && (it.inline.match(/<text/g) || []).length === (it.inline.match(/<\/text>/g) || []).length);
    check(`${name} 无 HTML 非法标签`, !/<(div|span|br|p)\b/i.test(it.inline));
  }
}
check('副标题张数同步', flow.subtitle.includes(`共 ${all.length} 张`));

console.log('▸ 4.2.5 跳转别名');
check('目录实现别名', html.includes('"4.2.4 目录实现": "4.2.4 目录的操作"'));
check('文件共享别名', html.includes('"4.2.5 文件共享": "4.2.8 文件共享"'));
check('别名在 GOTO_ALIASES 内', html.indexOf('const GOTO_ALIASES') < html.indexOf('"4.2.5 文件共享"'));

console.log(failed ? `\nFAILED=${failed}` : '\nALL PASS');
process.exit(failed ? 1 : 0);
