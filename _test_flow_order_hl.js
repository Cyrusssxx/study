// 流程图卡片说明文字重点标记守卫：数据标记合法 + 渲染放行白名单 + 样式存在
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok ? '' : ` (got ${JSON.stringify(got)} want ${JSON.stringify(want)})`));
  ok ? pass++ : fail++;
}

const html = read('pwa/map.html');
const css = read('pwa/css/style.css');
const MARK = /\[\[([kw]):([\s\S]*?)\]\]/g;

for (const subj of ['os', 'co', 'cn']) {
  const flow = JSON.parse(read(`pwa/data/${subj}_flow.json`));
  const items = flow.groups.flatMap(g => g.items);
  const orders = items.map(i => i.order || '');
  check(`${subj}: 每条说明都有重点标记`, orders.every(s => /\[\[[kw]:[\s\S]*?\]\]/.test(s)), true);
  check(`${subj}: 标记成对且无嵌套`, orders.every(s => {
    const opened = (s.match(/\[\[[kw]:/g) || []).length;
    const closed = (s.match(/\]\]/g) || []).length;
    return opened === closed && s.split(']]').every(part => (part.match(/\[\[/g) || []).length <= 1);
  }), true);
  check(`${subj}: 标记内容非空且不含 HTML 标签`, orders.every(s => {
    let m; MARK.lastIndex = 0;
    while ((m = MARK.exec(s))) if (!m[2].trim() || /<\/?[a-z][^>]*>/i.test(m[2])) return false;
    return true;
  }), true);
  check(`${subj}: 剥掉标记仍是完整说明`, orders.every(s => {
    const plain = s.replace(MARK, '$2');
    return plain.length > 8 && !plain.includes('[[') && !plain.includes(']]');
  }), true);
  const k = orders.reduce((n, s) => n + ((s.match(/\[\[k:/g) || []).length), 0);
  const w = orders.reduce((n, s) => n + ((s.match(/\[\[w:/g) || []).length), 0);
  check(`${subj}: 蓝/红标记均有使用`, k > 0 && w > 0, true);
}

check('map.html 渲染走 fmtFlowOrder', html.includes('<p class="fl-order">${fmtFlowOrder(it.order)}</p>'), true);
check('map.html 不再直接转义 order', !html.includes('${esc(it.order)}'), true);
check('渲染只放行 k/w 两种标记', html.includes('([kw]):(['), true);
check('搜索串剥掉标记壳', html.includes(".replace(/\\[\\[[kw]:|\\]\\]/g, '')"), true);
check('蓝色重点样式存在', /\.fl-order \.fl-key\s*\{[^}]*var\(--primary\)/.test(css), true);
check('红色警示样式存在', /\.fl-order \.fl-warn\s*\{[^}]*#c0392b/.test(css), true);
check('暗色两种重点都有覆盖', /\.dark \.fl-order \.fl-key/.test(css) && /\.dark \.fl-order \.fl-warn/.test(css), true);

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
