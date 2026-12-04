/* 测试：配图图集深链锚点 + 首页 CO 部件关系图入口 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, 'pwa');
let pass = 0, fail = 0;
function ok(cond, msg) { cond ? pass++ : (fail++, console.error('FAIL: ' + msg)); }

const figsHtml = fs.readFileSync(path.join(ROOT, 'figs.html'), 'utf8');
const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
const coNotes = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/notes/co_notes.json'), 'utf8'));

ok(/id="' \+ esc\(fid\) \+ '"/.test(figsHtml), '图卡片写入 id 属性');
ok(/const fid = 'fig-' \+ s\.subj \+ '-' \+ s\.num \+ '-' \+ \(idx \+ 1\)/.test(figsHtml), '锚点 id 规则 = 科目-节号-序号');
ok(/window\.addEventListener\('hashchange', focusHash\)/.test(figsHtml), '监听 hashchange');
ok(/focusHash\(\);/.test(figsHtml), '首屏加载后处理 hash');
ok(/card\.classList\.add\('figs-target'\)/.test(figsHtml), '命中后加高亮类');
ok(/ch\.open = true/.test(figsHtml), '命中后展开所属章');
ok(/\.figs-card\.figs-target\s*\{[^}]*outline/.test(figsHtml), '目标高亮样式存在');
ok(/\.btn-rel\s*\{[^}]*#b45309/.test(css), 'btn-rel 按钮样式存在');
ok(idxHtml.includes("figs.html?subject=co#fig-co-1.2.2-1"), '首页 CO 入口指向冯·诺依曼图锚点');
ok(/key === 'co'/.test(idxHtml) && /🔗 部件关系图/.test(idxHtml), '仅 CO 卡片显示部件关系图入口');

// 讲义里确有该图：1.2.2 节首张 fig-img = co_fig_von_neumann.svg
const sec = coNotes.chapters.flatMap(c => c.sections || [])
    .flatMap(s => [s].concat(s.subsections || []))
    .find(s => (s.section || '').startsWith('1.2.2'));
ok(!!sec, 'CO 讲义存在 1.2.2 子节');
const firstImg = sec && /<img[^>]*class="fig-img"[^>]*src="([^"]+)"/.exec(sec.html || '');
ok(firstImg && firstImg[1] === 'img/co_fig_von_neumann.svg', '1.2.2 首张图是冯·诺依曼五大部件图');

// 用 jsdom 跑图集内联脚本：加载四科讲义 → 生成卡片 → 带 hash 定位
const dom = new JSDOM(figsHtml, {
    url: 'http://localhost/figs.html?subject=co#fig-co-1.2.2-1',
    runScripts: 'outside-only',
    pretendToBeVisual: true
});
const { window } = dom;
window.fetch = async (url) => {
    const f = path.join(ROOT, url);
    if (!fs.existsSync(f)) return { ok: false, status: 404 };
    return { ok: true, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) };
};
window.scrollTo = () => {};
window.HTMLElement.prototype.scrollIntoView = function () { this.__scrolled = true; };
// 剥掉外链脚本，手动注入内联主脚本（避免 common.js/lightbox.js 依赖）
const inline = figsHtml.match(/<script>\s*\/\* 图集页[\s\S]*?<\/script>/);
ok(!!inline, '图集内联脚本可取');
if (inline) {
    try {
        window.eval(inline[0].replace(/^<script>|<\/script>$/g, ''));
    } catch (e) { console.error('inline eval error:', e.message); }
}

setTimeout(() => {
    const d = window.document;
    const target = d.getElementById('fig-co-1.2.2-1');
    ok(!!target, 'jsdom: 目标卡片 id 存在');
    if (target) {
        ok(target.classList.contains('figs-target'), 'jsdom: 目标图已高亮');
        ok(target.__scrolled === true, 'jsdom: 目标图已滚动定位');
        const ch = target.closest('.figs-chapter');
        ok(ch && ch.open, 'jsdom: 所属章已展开');
        const sj = target.closest('.figs-subj');
        ok(sj && !sj.hidden, 'jsdom: 所属科目已显示');
        ok((target.getAttribute('src') || target.querySelector('img')?.getAttribute('src') || '').includes('co_fig_von_neumann.svg'), 'jsdom: 定位到冯·诺依曼图');
    }
    const allIds = [...d.querySelectorAll('.figs-card[id]')].map(x => x.id);
    ok(allIds.length > 100, 'jsdom: 批量生成稳定锚点 (' + allIds.length + ' 张)');
    ok(new Set(allIds).size === allIds.length, 'jsdom: 锚点 id 无重复');

    console.log('\n' + '='.repeat(50));
    console.log('图集锚点测试: ' + pass + ' passed, ' + fail + ' failed');
    console.log('='.repeat(50));
    process.exit(fail ? 1 : 0);
}, 1500);
