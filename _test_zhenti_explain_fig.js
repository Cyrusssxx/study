/* 真题页第43题图解分页回归：FIG_HTML 登记 / 通用挂载 / SVG 存在 / 数据不被写回 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok ? '' : `  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`}`);
  ok ? pass++ : fail++;
}

const inline = fs.readFileSync(path.join(ROOT, 'pwa/js/explain_inline.js'), 'utf8');
const zj = fs.readFileSync(path.join(ROOT, 'pwa/js/zhenti.js'), 'utf8');
const svgPath = path.join(ROOT, 'pwa/data/zt_svg/zt_mock1019_43_explain_1.svg');
const svg = fs.readFileSync(svgPath, 'utf8');
const vol = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_mock1019.json'), 'utf8'));
const q43 = vol.items.find(x => x.i === 43);

console.log('--- 一、FIG_HTML 登记 ---');
check('登记 co_ztmock1019_43（模拟卷 iid 带 mock 前缀）', /co_ztmock1019_43:\s*`/ .test(inline), true);
check('旧 co_zt2024_44 仍在', /co_zt2024_44:\s*`/ .test(inline), true);
check('指向外置 SVG', inline.includes('data/zt_svg/zt_mock1019_43_explain_1.svg'), true);
check('沿用 fig-img 放大类', /class="fig-img"/.test(inline.slice(inline.indexOf('co_ztmock1019_43'), inline.indexOf('co_zt2024_44'))), true);
check('沿用 explainTabsHtml 导出', /window\.explainTabsHtml\s*=\s*tabsHtml/.test(inline), true);
check('沿用 switchExplainPane 导出', /window\.switchExplainPane\s*=\s*switchPane/.test(inline), true);
check('文字/图片双按钮', /文字解析/.test(inline) && /图片解析/.test(inline), true);
check('默认图片页', /=== 'text' \? 'text' : 'fig'/.test(inline), true);

console.log('--- 二、zhenti 挂载判断通用化 ---');
check('删掉逐题硬编码 co_zt2024_44', zj.includes("f.iid === 'co_zt2024_44'"), false);
check('按 f.iid 查 EXPLAIN_FIGS', zj.includes('window.EXPLAIN_FIGS[f.iid]'), true);
check('分页控件仍带 f.iid', zj.includes('window.explainTabsHtml(f.iid, body)'), true);
check('不改真题原解析 f.an', zj.includes('不改真题原解析'), true);

const common = fs.readFileSync(path.join(ROOT, 'pwa/js/common.js'), 'utf8');
check('折叠按钮继承 explain-pane 标记', common.includes('btn.dataset.explainPane = body.dataset.explainPane'), true);
check('折叠按钮初始跟随 pane 隐藏态', common.includes('btn.hidden = body.hidden'), true);

console.log('--- 三、SVG 内容 ---');
check('SVG 存在且非空', svg.length > 1000, true);
check('viewBox 720 宽', svg.includes('viewBox="0 0 720 '), true);
check('独立亮色底', svg.includes('fill="#ffffff"'), true);
check('三问齐全', ['定时查询', '中断', 'DMA'].every(k => svg.includes(k)), true);
check('三处结论齐全', ['0.8μs ≤ T ≤ 1μs', '不能采用该方式持续输入', '2048 B'].every(k => svg.includes(k)), true);
check('无 HTML 标签混入 SVG', /<(div|p|span|br|style)\b/i.test(svg), false);
check('无外链脚本', /<script/i.test(svg), false);

console.log('--- 四、真题数据未被写回 ---');
check('an 不含 fig-img 引用', /fig-img|<img/.test(q43.an || ''), false);
check('an 仍是原四段解析', (q43.an.match(/<p>/g) || []).length, 4);
check('q 修复 CPU 断行', /CPU总时间/.test(q43.q) && !/CPU<br\/>总时间/.test(q43.q), true);
check('q 修复 设备B 断行', /设备B 能否/.test(q43.q) && !/设备<br\/>B/.test(q43.q), true);
check('q 修复 𝑘 断行', !/且<br\/>𝑘/.test(q43.q), true);
check('q 修复 10⁶ 角标', q43.q.includes('1 MB = 10⁶ B'), true);
check('题号/科目/分值不变', [q43.i, q43.sid, q43.s], [43, 'co', 8]);
check('其余列举换行保留', (q43.q.match(/<br\/>/g) || []).length, 3);

console.log('--- 五、2026 三道大题图解 ---');
const bigq = [
  { iid: 'ds_zt2026_42', svg: 'zt_2026_42_explain_1.svg', keys: ['312', '卡特兰', '(4k−2)M'] },
  { iid: 'os_zt2026_45', svg: 'zt_2026_45_explain_1.svg', keys: ['22 次', '7 次', '20ms 抢占'] },
  { iid: 'os_zt2026_46', svg: 'zt_2026_46_explain_1.svg', keys: ['131', '最多 2 次', '目录数据块'] }
];
for (const b of bigq) {
  const seg = inline.slice(inline.indexOf(b.iid), inline.indexOf(b.iid) + 420);
  check(`${b.iid} 已登记`, /:\s*`/ .test(seg), true);
  check(`${b.iid} 指向外置 SVG`, inline.includes('data/zt_svg/' + b.svg), true);
  check(`${b.iid} 用 fig-img 放大类`, /class="fig-img"/.test(seg), true);
  const s = fs.readFileSync(path.join(ROOT, 'pwa/data/zt_svg/' + b.svg), 'utf8');
  check(`${b.svg} 720 宽白底`, s.includes('viewBox="0 0 720 ') && s.includes('fill="#ffffff"'), true);
  check(`${b.svg} 关键点齐全`, b.keys.every(k => s.includes(k)), true);
  check(`${b.svg} 无 HTML 标签混入`, /<(div|p|span|br|style)\b/i.test(s), false);
  check(`${b.svg} 无外链脚本`, /<script/i.test(s), false);
}
const vol26 = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_2026.json'), 'utf8'));
for (const b of bigq) {
  const n = Number(b.iid.split('_').pop());
  const q = vol26.items.find(x => x.i === n);
  check(`zt2026-${n} 原解析未被写回图引用`, /fig-img|<img/.test(q.an || ''), false);
}

console.log('--- 六、2026 批次2/3 三道大题图解 ---');
const bigq2 = [
  { iid: 'co_zt2026_43', svg: 'zt_2026_43_explain_1.svg', keys: ['9BCEH', '①=1110', '②=0000 0100', '③=1111 1011', '④=0000 0000 0010'], num: 43 },
  { iid: 'co_zt2026_44', svg: 'zt_2026_44_explain_1.svg', keys: ['多路选择器', '至少 2 位', 'MARsrc = 0', 'ALUAsrc = 0', 'ALUBsrc = 01', 'RegWr = 0', 'ALUBsrc = 10', 'RegWsrc = 1', 'RegDst = 1', 'RegWr = 1', 'ExtOp 可以与 M 型相同'], num: 44 },
  { iid: 'cn_zt2026_47', svg: 'zt_2026_47_explain_1.svg', keys: ['1001', '1500B', '1000B', '3002', '20ms', '0ms', '5ms', '10ms', '15ms'], num: 47 }
];
for (const b of bigq2) {
  const seg = inline.slice(inline.indexOf(b.iid), inline.indexOf(b.iid) + 500);
  check(`${b.iid} 已登记`, /:\s*`/ .test(seg), true);
  check(`${b.iid} 指向外置 SVG`, inline.includes('data/zt_svg/' + b.svg), true);
  check(`${b.iid} 用 fig-img 放大类`, /class="fig-img"/.test(seg), true);
  const s = fs.readFileSync(path.join(ROOT, 'pwa/data/zt_svg/' + b.svg), 'utf8');
  check(`${b.svg} 720 宽白底`, s.includes('viewBox="0 0 720 ') && s.includes('fill="#ffffff"'), true);
  check(`${b.svg} 关键点齐全`, b.keys.every(k => s.includes(k)), true);
  check(`${b.svg} 无 HTML 标签混入`, /<(div|p|span|br|style)\b/i.test(s), false);
  check(`${b.svg} 无外链脚本`, /<script/i.test(s), false);
  const q = vol26.items.find(x => x.i === b.num);
  check(`zt2026-${b.num} 原解析未被写回图引用`, /fig-img|<img/.test(q.an || ''), false);
}

console.log(`\n合计 ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
