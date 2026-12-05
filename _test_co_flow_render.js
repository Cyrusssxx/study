// _test_co_flow_render.js —— 计组流程图页真实 DOM 渲染回归（jsdom）
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = __dirname;

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok ? '' : ` (got ${JSON.stringify(got)} want ${JSON.stringify(want)})`));
  ok ? pass++ : fail++;
}

let html = fs.readFileSync(path.join(ROOT, 'pwa/map.html'), 'utf8');
html = html.replace(/<script src="js\/common\.js"><\/script>/,
  '<script>' + fs.readFileSync(path.join(ROOT, 'pwa/js/common.js'), 'utf8') + '</script>');
html = html.replace(/<script src="[^"]+"><\/script>/g, '');
const flow = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/co_flow.json'), 'utf8'));

const vc = new VirtualConsole();
vc.on('jsdomError', e => console.error('jsdom error:', e.message));
const dom = new JSDOM(html, {
  url: 'https://x.test/map.html?subject=co',
  runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    w.scrollTo = () => { };
    w.alert = () => { };
    w.fetch = async url => String(url).includes('co_flow.json')
      ? { ok: true, json: async () => JSON.parse(JSON.stringify(flow)) }
      : { ok: true, json: async () => ({}) };
  }
});

setTimeout(() => {
  const d = dom.window.document;
  check('标题随 co_flow.json 切换到流程图',
    d.getElementById('mapTitle').textContent.includes('计算机组成原理 · 流程图速查'), true);
  check('总卡片数 = 4 张 ISA 说明卡 + 63 张图解', d.querySelectorAll('.fl-card').length, 67);
  check('分组数 = 8', d.querySelectorAll('.fl-group').length, 8);
  check('ISA 说明卡渲染为 .fl-body', d.querySelectorAll('.fl-body').length, 4);
  check('独立图解走 img.fig-img', d.querySelectorAll('.fl-fig img.fig-img').length, 61);
  check('内联图解直接注入 figure.struct-fig', d.querySelectorAll('.fl-card figure.struct-fig').length, 2);
  check('左侧目录按组生成 8 条', d.querySelectorAll('#olNav .ol-nav-item').length, 8);
  check('跳回讲义链接带 subject=co',
    [...d.querySelectorAll('.fl-card .fl-jump')].every(a => a.getAttribute('href').startsWith('notes.html?subject=co&goto=')), true);

  const input = d.getElementById('mapSearch');
  input.value = 'DMA';
  input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  setTimeout(() => {
    const shown = [...d.querySelectorAll('.fl-card')].filter(c => c.style.display !== 'none').length;
    check('搜索 DMA 命中 > 0 且 < 总数', shown > 0 && shown < 67, true);
    check('搜索提示已刷新', /找到 \d+ 项流程\/图解/.test(d.getElementById('mapSearchHint').textContent), true);
    dom.window.close();
    console.log(`\n结果: ${pass} / ${pass + fail}${fail ? '，失败 ' + fail : '，全部通过'}`);
    process.exit(fail ? 1 : 0);
  }, 120);
}, 700);
