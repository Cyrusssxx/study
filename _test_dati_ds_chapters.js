// 大题专项：数据结构分章 + 算法题单列回归（2026-12-01）
// 用法：NODE_PATH=<workspace>/node_modules node _test_dati_ds_chapters.js
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const HTML = fs.readFileSync(path.join(ROOT, 'pwa/dati.html'), 'utf8');
const ZT = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/dati_zt.json'), 'utf8'));

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name,
    ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const EXPECT = [
  ['算法题（代码设计）', { '顺序表': 7, '链表': 4, '二叉树': 4, '图': 3 }],
  ['第3章 栈、队列和数组', { '第 42 题': 2 }],
  ['第5章 树与二叉树', { '第 42 题': 2 }],
  ['第6章 图', { '第 41 题': 2, '第 42 题': 5 }],
  ['第7章 查找', { '第 41 题': 1, '第 42 题': 2 }],
  ['第8章 排序', { '第 41 题': 1, '第 42 题': 3 }],
];

(async () => {
  console.log('--- 一、数据源分组 ---');
  const ds = ZT.subjects.find(s => s.key === 'ds');
  check('DS 章顺序固定，算法题排第一',
    ds.chapters.map(c => c.name), EXPECT.map(x => x[0]));
  check('每章的节与题数正确',
    ds.chapters.map(c => [c.name, Object.fromEntries(
      c.sections.map(s => [s.name, s.questions.length]))]), EXPECT);
  check('DS 总题数不变（36）',
    ds.chapters.reduce((n, c) => n + c.sections.reduce((m, s) => m + s.questions.length, 0), 0), 36);
  const allDs = ds.chapters.flatMap(c => c.sections.flatMap(s => s.questions));
  check('题 id 无丢失/重复', new Set(allDs.map(q => q.id)).size, allDs.length);
  check('四科总题数仍是 126',
    ZT.subjects.reduce((n, s) => n + s.chapters.reduce((m, c) => m + c.sections.reduce((k, x) => k + x.questions.length, 0), 0), 0), 126);
  check('18 道算法题全在算法章',
    [allDs.filter(q => q.variant === 'daka').length,
      ds.chapters[0].sections.flatMap(s => s.questions).filter(q => q.variant === 'daka').length],
    [18, 18]);
  check('算法章没有混入应用题',
    ds.chapters[0].sections.flatMap(s => s.questions).every(q => q.variant === 'daka'), true);
  check('2014-42（OSPF 拓扑）按图章，不再落到串章',
    ds.chapters.find(c => c.name === '第6章 图').sections
      .flatMap(s => s.questions).some(q => q.year === 2014 && q.num === 42), true);
  check('手工题解图 explainHtml 未被重建冲掉',
    ZT.subjects.flatMap(s => s.chapters).flatMap(c => c.sections).flatMap(s => s.questions)
      .filter(q => q.explainHtml).map(q => q.id), ['co_zt2024_44']);
  check('旧 id 迁移表仍完整（76 项）', Object.keys(ZT.legacy).length, 76);

  console.log('\n--- 二、页面渲染（jsdom + fake-indexeddb） ---');
  let JSDOM = null, IDBFactory = null, IDBKeyRange = null, VirtualConsole = null;
  try { ({ JSDOM, VirtualConsole } = require('jsdom')); } catch (e) { }
  try { ({ IDBFactory, IDBKeyRange } = require('fake-indexeddb')); } catch (e) { }
  if (!JSDOM || !IDBFactory) {
    console.log('跳过：需要 jsdom 与 fake-indexeddb');
    console.log(`\n结果: ${pass} / ${pass + fail}，${fail ? '有失败' : '全部通过'}`);
    process.exit(fail ? 1 : 0);
  }
  let html = HTML.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
    try { return '<script>' + fs.readFileSync(path.join(ROOT, 'pwa', src), 'utf8') + '</script>'; }
    catch (e) { return ''; }
  });
  const vc = new VirtualConsole(); vc.on('jsdomError', () => { });
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true,
    url: 'https://x.test/dati.html', virtualConsole: vc,
    beforeParse(w) {
      w.indexedDB = new IDBFactory(); w.IDBKeyRange = IDBKeyRange;
      w.alert = () => { }; w.confirm = () => true; w.scrollTo = () => { };
      w.Element.prototype.scrollIntoView = function () { };
      w.CSS = { escape: s => String(s).replace(/[^a-zA-Z0-9_-]/g, c => '\\' + c) };
      w.localStorage.setItem('datiSubject', 'ds');
      w.localStorage.setItem('datiView', 'list');
      w.localStorage.setItem('datiMode', 'chapter');
      w.localStorage.setItem('datiFilter', 'all');
      w.fetch = async url => {
        if (String(url).includes('dati_zt.json'))
          return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(ZT)) };
        if (String(url).includes('note_alias.json'))
          return { ok: true, status: 200, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => ({}) };
      };
    }
  });
  const w = dom.window, doc = w.document;
  const sel = doc.getElementById('chapterSel');
  for (let i = 0; i < 100 && sel.options.length < 2; i++) await sleep(40);
  check('章节下拉 = 全部章节 + 6 个 DS 章',
    [...sel.options].map(o => o.value), ['', ...EXPECT.map(x => x[0])]);
  check('算法题下拉项标注 18 题', sel.options[1].textContent, '算法题（代码设计）（18 题）');
  check('未分章后的总题数 = 36', w.eval('flatItems().length'), 36);

  w.setChapter('算法题（代码设计）');
  await sleep(150);
  check('选算法章 → 只剩 18 道代码题', w.eval('flatItems().length'), 18);
  check('选算法章 → 列表分组标题只有算法章',
    [...doc.querySelectorAll('.daka-group-title')].map(x => x.textContent.trim()),
    ['算法题（代码设计）（4 节）']);
  check('选算法章 → 小节标题是数据结构类型',
    [...doc.querySelectorAll('.dati-section-name')].map(x => x.textContent.trim()),
    ['顺序表', '链表', '二叉树', '图']);

  w.setChapter('第6章 图');
  await sleep(150);
  check('选图章 → 7 题（含 2014-42）', w.eval('flatItems().length'), 7);
  check('选图章 → 列表标题与题数一致',
    doc.querySelector('.daka-group-title').textContent.trim(), '第6章 图（2 节）');

  w.switchSubject('co');
  await sleep(250);
  check('切回计组 → 下拉按计组章重建，DS 章名消失',
    [...sel.options].some(o => o.value === '算法题（代码设计）'), false);
  check('切回计组 → 题量恢复 35', w.eval('flatItems().length'), 35);

  w.close();
  console.log(`\n结果: ${pass} / ${pass + fail}，${fail ? '有失败' : '全部通过'}`);
  process.exit(fail ? 1 : 0);
})();
