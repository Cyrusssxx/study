// 大题专项：教材章节分类回归（2026-12-01 建，2026-12-05 改为 goto 真源全量校验）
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
const ok2 = (name, cond) => check(name, !!cond, true);

const EXPECT = [
  ['算法题（代码设计）', { '顺序表': 11, '二叉树': 5, '图': 5, '查找': 1, '排序': 1, '链表': 3 }],
  ['第3章 栈、队列和数组', { '3.1 栈': 1, '3.2 队列': 1 }],
  ['第5章 树与二叉树', { '5.1 树的基本概念': 1, '5.5 树与二叉树的应用': 2 }],
  ['第6章 图', { '6.2 图的存储及基本操作': 2, '6.4 图的应用': 7 }],
  ['第7章 查找', { '7.2 顺序查找和折半查找': 1, '7.5 散列（Hash）表': 3, '7.4 B树和B+树': 2 }],
  ['第8章 排序', { '8.4 选择排序': 1, '8.6 各种内部排序算法的比较及应用': 1, '8.7 外部排序': 3 }],
];

// 全量校验：每道题的章/节都必须与真题页「知识点跳转」的 goto 教材分类一致。
const KP = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt_bigq_kp.json'), 'utf8'));
const CH_NAME = {}, SEC_NAME = {};
for (const sid of ['ds', 'co', 'os', 'cn']) {
  const n = JSON.parse(fs.readFileSync(path.join(ROOT, `pwa/data/notes/${sid}_notes.json`), 'utf8'));
  for (const c of n.chapters || []) {
    const cm = /^第\s*(\d+)\s*章/.exec(c.title || c.chapter || '');
    if (!cm) continue;
    CH_NAME[sid + '|' + cm[1]] = (c.title || c.chapter).trim();
    for (const s of c.sections || []) {
      const sm = /^(\d+\.\d+)\s+/.exec(s.section || '');
      if (sm) SEC_NAME[sid + '|' + sm[1]] = s.section.trim();
    }
  }
}
const ALG_SEC = { '2': '顺序表', '3': '栈和队列', '5': '二叉树', '6': '图', '7': '查找', '8': '排序' };
const DS_FIX = { '2014|42': ['第6章 图', '6.4 图的应用'] };

(async () => {
  console.log('--- 零、教材分类全量校验 ---');
  const wrong = [];
  for (const s of ZT.subjects) for (const c of s.chapters) for (const sec of c.sections) for (const q of sec.questions) {
    if (q.source) continue;   // 必刷题按教材章节手工归位，不参与真题 goto 校验
    const node = (KP[String(q.year)] || {})[String(q.num)] || {};
    const fixKey = q.year + '|' + q.num;
    let go = node.goto || '';
    if (node.sub && node.sub !== q.sid && !DS_FIX[fixKey]) go = '';
    let want;
    if (q.sid === 'ds' && DS_FIX[fixKey]) {
      want = DS_FIX[fixKey];
    } else if (!go || !CH_NAME[q.sid + '|' + go.split('.')[0]]) {
      want = ['真题综合（未分章）', '第 ' + q.num + ' 题'];
    } else {
      const parts = go.split('.');
      const isAlg = q.sid === 'ds' && q.variant === 'daka';
      want = [isAlg ? '算法题（代码设计）' : CH_NAME[q.sid + '|' + parts[0]],
        isAlg
          ? ALG_SEC[parts[0]] || '算法题'
          : SEC_NAME[q.sid + '|' + parts.slice(0, 2).join('.')] || ('第 ' + q.num + ' 题')];
    }
    if (c.name !== want[0] || sec.name !== want[1])
      wrong.push(`${q.id}: ${c.name}/${sec.name} ≠ ${want[0]}/${want[1]}`);
  }
  check('126 题章节与 goto 教材分类全部一致', wrong, []);
  const bs = ZT.subjects.flatMap(s => s.chapters).flatMap(c => c.sections).flatMap(x => x.questions).filter(q => q.source);
  check('必刷题 50 道均有来源标注', bs.length, 50);
  ok2('必刷题均按教材章/节归位', bs.every(q => /^第\d+章|^算法题/.test(ZT.subjects.find(s=>s.chapters.some(c=>c.sections.some(x=>x.questions.includes(q)))).chapters.find(c=>c.sections.some(x=>x.questions.includes(q))).name)));
  check('无「真题综合（未分章）」残留', ZT.subjects.flatMap(s => s.chapters)
    .filter(c => c.name.includes('未分章')).length, 0);
  check('抽查 2018-43 归 I/O 方式', ZT.subjects.find(s => s.key === 'co').chapters
    .find(c => c.name === '第7章 输入/输出系统').sections[0].questions
    .some(q => q.year === 2018 && q.num === 43), true);
  check('抽查 2022-45 归索引节点', ZT.subjects.find(s => s.key === 'os').chapters
    .find(c => c.name === '第4章 文件管理').sections
    .find(x => x.name === '4.2 目录与文件').questions
    .some(q => q.year === 2022 && q.num === 45), true);
  check('抽查 2026-41 二叉搜索树归查找', ZT.subjects.find(s => s.key === 'ds').chapters
    .find(c => c.name === '算法题（代码设计）').sections
    .find(x => x.name === '查找').questions.some(q => q.year === 2026 && q.num === 41), true);

  console.log('--- 一、数据源分组 ---');
  const ds = ZT.subjects.find(s => s.key === 'ds');
  check('DS 章顺序固定，算法题排第一',
    ds.chapters.map(c => c.name), EXPECT.map(x => x[0]));
  check('每章的节与题数正确',
    ds.chapters.map(c => [c.name, Object.fromEntries(
      c.sections.map(s => [s.name, s.questions.length]))]), EXPECT);
  check('DS 总题数含必刷题（51）',
    ds.chapters.reduce((n, c) => n + c.sections.reduce((m, s) => m + s.questions.length, 0), 0), 51);
  const allDs = ds.chapters.flatMap(c => c.sections.flatMap(s => s.questions));
  check('题 id 无丢失/重复', new Set(allDs.map(q => q.id)).size, allDs.length);
  check('四科总题数含必刷题（176）',
    ZT.subjects.reduce((n, s) => n + s.chapters.reduce((m, c) => m + c.sections.reduce((k, x) => k + x.questions.length, 0), 0), 0), 176);
  check('18 道真题算法题全在算法章',
    [allDs.filter(q => q.variant === 'daka').length,
      ds.chapters[0].sections.flatMap(s => s.questions).filter(q => q.variant === 'daka').length],
    [18, 18]);
  check('算法章真题均为 daka，必刷题另标注来源',
    ds.chapters[0].sections.flatMap(s => s.questions).every(q => q.variant === 'daka' || q.source), true);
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
  check('算法题下拉项标注 26 题', sel.options[1].textContent, '算法题（代码设计）（26 题）');
  check('未分章后的总题数 = 51', w.eval('flatItems().length'), 51);

  w.setChapter('算法题（代码设计）');
  await sleep(150);
  check('选算法章 → 26 道代码题', w.eval('flatItems().length'), 26);
  check('选算法章 → 列表分组标题只有算法章',
    [...doc.querySelectorAll('.daka-group-title')].map(x => x.textContent.trim()),
    ['算法题（代码设计）（26 题）']);
  check('选算法章 → 小节标题是数据结构类型',
    [...doc.querySelectorAll('.dati-section-name')].map(x => x.textContent.trim()),
    ['顺序表', '二叉树', '图', '查找', '排序', '链表']);

  w.setChapter('第6章 图');
  await sleep(150);
  check('选图章 → 9 题（含 2014-42）', w.eval('flatItems().length'), 9);
  check('选图章 → 列表标题与题数一致',
    doc.querySelector('.daka-group-title').textContent.trim(), '第6章 图（9 题）');

  w.switchSubject('co');
  await sleep(250);
  check('切回计组 → 下拉按计组章重建，DS 章名消失',
    [...sel.options].some(o => o.value === '算法题（代码设计）'), false);
  check('切回计组 → 题量恢复 43', w.eval('flatItems().length'), 43);

  w.close();
  console.log(`\n结果: ${pass} / ${pass + fail}，${fail ? '有失败' : '全部通过'}`);
  process.exit(fail ? 1 : 0);
})();
