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

console.log(`\n合计 ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
