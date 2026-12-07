// 真题套卷：不熟 / 不会 / 考点分析 回归（2026-11-03）
//
// 需求：套卷里每道题也能像刷题页那样标记「不熟 / 不会」；考点分析常驻显示。
//
// 关键约束（本测试锁定）：
//   ① 「不熟 / 不会」：所有题都有（映射题/无映射选择题/大题），2026-11-26 起模拟卷选择题也接入；
//      标记写 IndexedDB，按本页 iid 存；合成 id 不进抽题池（isBankQid 排除）
//   ② 考点分析默认收起（2026-12-07 用户要求）：选择题有按钮但不渲染面板，点了才展开，
//      展开状态按题存 localStorage('zhentiKpOpen')
//   ③ 考点分析含「答案 X」，**做题模式（examMode）下必须整块隐藏**
//   ④ 数据来源：映射题取题库 kp_analysis（随知识点入口那次拉取一起收下），
//      未映射选择题取 data/zt_kp.json；两者都不再走 /api/kp
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_zhenti_marks.js
const fs = require('fs');
const path = require('path');

let JSDOM = null, IDBFactory = null, IDBKeyRange = null, VirtualConsole = null;
try { ({ JSDOM, VirtualConsole } = require('jsdom')); } catch (e) { }
try { ({ IDBFactory, IDBKeyRange } = require('fake-indexeddb')); } catch (e) { }

if (!JSDOM || !IDBFactory) {
  console.log('跳过：需要 jsdom 与 fake-indexeddb（NODE_PATH=<workspace>/node_modules）');
  process.exit(0);
}

const ROOT = __dirname;
const PAGE = fs.readFileSync(path.join(ROOT, 'pwa/zhenti.html'), 'utf8');

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 套卷：第 1 题映射到 os_0001；第 2 题无映射的选择题；第 3 题是综合题（大题，永远无映射）
const PAPER = {
  y: 2020, n: 3,
  items: [
    { i: 1, t: 1, sid: 'os', s: 2, q: '题干一', o: ['甲', '乙', '丙', '丁'], a: 'A', an: '解析一', qid: 'os_0001' },
    { i: 2, t: 1, sid: 'os', s: 2, q: '题干二（无题库映射）', o: ['甲', '乙', '丙', '丁'], a: 'B', an: '解析二' },
    { i: 3, t: 2, sid: 'os', s: 7, q: '综合题三', a: '参考答案三', an: '大题解析三' }
  ]
};
const INDEX = { years: [2020], counts: { 2020: { choice: 2, big: 1 } }, iids: { 2020: ['os_0001', 'os_zt2020_2', 'os_zt2020_3'] } };
// 未映射选择题的考点分析（真题卷里没有题库条目的那批，走 data/zt_kp.json）
const ZT_KP = { 'os_zt2020_2': '<div class="kp-sec"><b>考点</b>未映射题考点</div>' };
const OS_BANK = {
  subject: '操作系统', total: 1,
  questions: [{
    id: 'os_0001', number: 1, content: '题库题干', options: { A: '甲', B: '乙', C: '丙', D: '丁' },
    answer: 'A', explanation: '', chapter: '第1章', section: '1.1',
    kp_analysis: '<div class="kp-sec"><b>考点</b>测试考点内容</div>'
  }]
};

(async () => {
  let html = PAGE.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
    const p = path.join(ROOT, 'pwa', src);
    try { return '<script>' + fs.readFileSync(p, 'utf8') + '</script>'; } catch (e) { return ''; }
  });

  const vc = new VirtualConsole();
  vc.on('jsdomError', () => { });

  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://x.test/zhenti.html',
    virtualConsole: vc,
    beforeParse(w) {
      w.indexedDB = new IDBFactory();
      w.IDBKeyRange = IDBKeyRange;
      w.alert = () => { };
      w.confirm = () => true;
      w.scrollTo = () => { };
      w.Element.prototype.scrollIntoView = function () { };
      w.CSS = { escape: s => String(s).replace(/[^a-zA-Z0-9_-]/g, c => '\\' + c) };
      w.fetch = async (url) => {
        const u = String(url);
        const j = obj => ({ ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(obj)) });
        if (/data\/zt\/index\.json/.test(u)) return j(INDEX);
        if (/data\/zt\/zt_2020\.json/.test(u)) return j(PAPER);
        if (/data\/os\.json/.test(u)) return j(OS_BANK);
        if (/data\/zt_kp\.json/.test(u)) return j(ZT_KP);
        if (/data\/zt_svg\//.test(u)) return { ok: true, status: 200, text: async () => '<svg></svg>' };
        if (/data\/(ds_daka|ds_code|ds_code_extra)\.json/.test(u)) return j({ cards: [], list: [] });
        return j({ questions: [], chapters: [], sections: [] });
      };
    }
  });
  const w = dom.window;
  const doc = w.document;

  await sleep(600);

  const card = iid => doc.getElementById('card-' + iid);
  const c1 = card('os_0001'), c2 = card('os_zt2020_2'), c3 = card('os_zt2020_3');

  console.log('--- 一、卡片渲染 ---');
  check('套卷渲染出三张卡（含 1 道大题）', !!c1 && !!c2 && !!c3, true);

  console.log('\n--- 二、不熟 / 不会：所有题都有（含模拟卷/无映射选择题） ---');
  const marks1 = c1 ? c1.querySelectorAll('.mark-btn').length : -1;
  const marks2 = c2 ? c2.querySelectorAll('.mark-btn').length : -1;
  check('映射题有 2 个标记按钮（不熟/不会）', marks1, 2);
  check('无映射的选择题也显示标记按钮（模拟卷 1019 等）', marks2, 2);
  // 大题（综合题）一律有标记：它没有题库映射，但标记写的是本页的 unfamiliar/dontknow 表
  check('大题有 2 个标记按钮（不熟/不会）',
    c3 ? c3.querySelectorAll('.mark-btn').length : -1, 2);

  console.log('\n--- 三、考点分析：默认收起、点开才显示（做题模式隐藏） ---');
  const kpBtn = c => [...c.querySelectorAll('.btn-explanation')].find(b => /考点分析/.test(b.textContent));
  const kpPanel = iid => card(iid) ? card(iid).querySelector('.kp-panel') : null;
  // 2026-12-07 用户要求「不默认显示考点分析」：按钮在，但面板默认不渲染
  check('未收藏也有「考点分析」按钮', !!kpBtn(card('os_0001')), true);
  check('默认不渲染 kp-panel', !!kpPanel('os_0001'), false);
  check('按钮默认 ▾（收起态）', /▾/.test(kpBtn(card('os_0001')).textContent), true);
  check('未映射的选择题也不默认显示', !!kpPanel('os_zt2020_2'), false);
  check('大题不给考点分析入口', !!kpPanel('os_zt2020_3'), false);

  // 点开：面板内容来自题库 kp_analysis（题库异步到位后回填）
  kpBtn(card('os_0001')).click();
  await sleep(150);
  check('点开后出现 kp-panel', !!kpPanel('os_0001'), true);
  check('面板内容来自题库 kp_analysis',
    /测试考点内容/.test((kpPanel('os_0001') || {}).innerHTML || ''), true);
  check('按钮变 ▴（展开态）', /▴/.test(kpBtn(card('os_0001')).textContent), true);
  kpBtn(card('os_0001')).click();  // 收起回初始态，便于后面做题模式断言
  await sleep(150);

  // 未映射题点开：数据来自 data/zt_kp.json
  kpBtn(card('os_zt2020_2')).click();
  await sleep(150);
  check('未映射题点开后显示面板', !!kpPanel('os_zt2020_2'), true);
  check('未映射题面板内容来自 zt_kp.json',
    /未映射题考点/.test((kpPanel('os_zt2020_2') || {}).innerHTML || ''), true);
  kpBtn(card('os_zt2020_2')).click();
  await sleep(150);

  // 考点分析写明答案 → 做题模式必须整块隐藏
  await w.toggleExamMode();
  await sleep(250);
  check('做题模式下无「考点分析」按钮', !!kpBtn(card('os_0001')), false);
  check('做题模式下无 kp-panel', !!kpPanel('os_0001'), false);
  await w.toggleExamMode();
  await sleep(250);
  check('退出做题模式后按钮仍在、面板仍默认收起',
    !!kpBtn(card('os_0001')) && !kpPanel('os_0001'), true);

  console.log('\n--- 四、点「不熟」写入标记库并变色 ---');
  const unBtn = [...card('os_0001').querySelectorAll('.mark-btn')].find(b => /不熟/.test(b.textContent));
  check('找到「不熟」按钮', !!unBtn, true);
  unBtn.click();
  await sleep(250);
  const unfams = await w.dbAll('unfamiliar');
  check('unfamiliar 表里出现 os_0001', unfams.some(r => r.question_id === 'os_0001'), true);
  const unBtn2 = [...card('os_0001').querySelectorAll('.mark-btn')].find(b => /不熟/.test(b.textContent));
  check('按钮变为已标记样式', unBtn2.classList.contains('mark-unfamiliar'), true);

  console.log('\n--- 五、面板点开 / 再收起，展开状态按题记住 ---');
  kpBtn(card('os_0001')).click();
  await sleep(150);
  check('点一次展开面板', !!kpPanel('os_0001'), true);
  check('按钮变 ▴', /▴/.test(kpBtn(card('os_0001')).textContent), true);
  check('展开状态写入 localStorage(zhentiKpOpen)',
    JSON.parse(w.localStorage.getItem('zhentiKpOpen') || '[]').includes('os_0001'), true);

  kpBtn(card('os_0001')).click();
  await sleep(150);
  check('再点收起', !!kpPanel('os_0001'), false);
  check('收起后 localStorage 里已移除',
    JSON.parse(w.localStorage.getItem('zhentiKpOpen') || '[]').includes('os_0001'), false);
  kpBtn(card('os_0001')).click();   // 恢复展开，给后面收藏解耦断言用
  await sleep(150);
  check('重开后内容仍在（走缓存，不重新请求）',
    /测试考点内容/.test((kpPanel('os_0001') || {}).innerHTML || ''), true);

  console.log('\n--- 五之一、收藏与考点分析解耦 ---');
  const star = card('os_0001').querySelector('.btn-icon');
  check('找到收藏星', !!star, true);
  star.click();
  await sleep(250);
  check('收藏后 kp 面板仍在（不因收藏状态变化收起）', !!kpPanel('os_0001'), true);
  check('收藏后按钮仍是常驻（只是星变实）',
    !!kpBtn(card('os_0001')) && card('os_0001').querySelector('.btn-icon').classList.contains('favorited'), true);
  star.click();
  await sleep(200);
  check('取消收藏后 kp 面板依然常驻', !!kpPanel('os_0001'), true);

  console.log('\n--- 五之二、大题标记 + 右侧题号标黄/标红 ---');
  const fqOf = iid => doc.querySelector(`#fqList .zt-fq-i[data-iid="${iid}"]`);
  const c3Now = card('os_zt2020_3');      // 前面 toggleExamMode 整卷重绘过，旧引用已失效
  const bigBtn = kind => [...card('os_zt2020_3').querySelectorAll('.mark-btn')].find(b => b.textContent.includes(kind));
  check('大题卡渲染在「综合题」分组', !!fqOf('os_zt2020_3'), true);
  bigBtn('不会').click();
  await sleep(250);
  check('大题「不会」写入 dontknow 表',
    (await w.dbAll('dontknow')).some(r => r.question_id === 'os_zt2020_3'), true);
  check('大题卡按钮变不会样式',
    bigBtn('不会').classList.contains('mark-dontknow'), true);
  check('右侧题号 + dk（标紫，与做错红区分）', fqOf('os_zt2020_3').classList.contains('dk'), true);
  check('题号 title 标注「不会」', /不会/.test(fqOf('os_zt2020_3').title), true);
  // 互斥：再点「不熟」→ 不会自动清掉，题号由紫转黄
  bigBtn('不熟').click();
  await sleep(250);
  check('互斥：不熟清掉不会', (await w.dbAll('dontknow')).some(r => r.question_id === 'os_zt2020_3'), false);
  check('互斥：不熟已入库', (await w.dbAll('unfamiliar')).some(r => r.question_id === 'os_zt2020_3'), true);
  check('右侧题号 + un（标黄）、dk 已移除',
    [fqOf('os_zt2020_3').classList.contains('un'), fqOf('os_zt2020_3').classList.contains('dk')], [true, false]);
  // 标记切换不得整卡重绘（重绘会让题图退回占位、按钮行跳）
  check('标记后卡片节点未变（原地更新，不整卡重绘）', card('os_zt2020_3') === c3Now, true);

  console.log('\n--- 五之三、题号优先级：做错(红) 压过 不会(紫)/不熟(黄) ---');
  const fq2 = () => doc.querySelector('#fqList .zt-fq-i[data-iid="os_zt2020_2"]');
  const mark2 = kind => [...card('os_zt2020_2').querySelectorAll('.mark-btn')].find(b => b.textContent.includes(kind));
  mark2('不会').click();
  await sleep(220);
  check('先标「不会」：题号 +dk（紫）', fq2().classList.contains('dk'), true);
  await w.pickOption('os_zt2020_2', 'A');   // 正确答案 B → 判错
  await sleep(250);
  check('答错后：题号 +bad（红）', fq2().classList.contains('bad'), true);
  check('答错后：dk 不再叠加（紫让位红）', fq2().classList.contains('dk'), false);
  check('答错后 title 只报「做错」、不报「不会」',
    [/做错/.test(fq2().title), /不会/.test(fq2().title)], [true, false]);
  // CSS 双保险：bad 写在 un/dk 之后，即使外部同时挂类也由红色胜出
  const CSS = fs.readFileSync(path.join(ROOT, 'pwa/css/style.css'), 'utf8');
  check('CSS 中 bad 排在 dk/un 之后（红色压过紫/黄）',
    CSS.indexOf('.zt-fq-i.bad {') > CSS.indexOf('.zt-fq-i.dk {')
    && CSS.indexOf('.dark .zt-fq-i.bad') > CSS.indexOf('.dark .zt-fq-i.dk'), true);
  // 做对不标绿（2026-12-07）：ok class 保留作状态语义，但 CSS 不得写绿色规则
  check('CSS 无 .zt-fq-i.ok 颜色规则（做对不标绿）',
    [/\.zt-fq-i\.ok\s*\{/, /\.dark\s+\.zt-fq-i\.ok\s*\{/].some(r => r.test(CSS)), false);

  console.log('\n--- 五之四、答完题自动展开考点分析（2026-12-07） ---');
  const kpStored = () => JSON.parse(w.localStorage.getItem('zhentiKpOpen') || '[]');
  // 「收藏解耦」段落把 os_0001 恢复成展开态，这里先收起，自造干净前置态
  if (kpPanel('os_0001')) { kpBtn(card('os_0001')).click(); await sleep(150); }
  check('答题前：考点面板收起', !!kpPanel('os_0001'), false);
  check('答题前：未作答的大题也不展开', !!kpPanel('os_zt2020_3'), false);
  await w.pickOption('os_0001', 'B');   // 正确答案 A → 浏览模式直接判错
  await sleep(250);
  check('浏览模式答完：自动展开 kp-panel', !!kpPanel('os_0001'), true);
  check('自动展开写入 localStorage(zhentiKpOpen)', kpStored().includes('os_0001'), true);
  check('自动展开后按钮 ▴', /▴/.test(kpBtn(card('os_0001')).textContent), true);
  check('未作答的题不受影响（仍收起）', !!kpPanel('os_zt2020_3'), false);
  // 手动收起 → 做题模式暂选 → 对答案
  kpBtn(card('os_0001')).click();
  await sleep(150);
  check('手动收起后 kpOpen 已移除', kpStored().includes('os_0001'), false);
  await w.toggleExamMode();
  await sleep(220);
  await w.pickOption('os_0001', 'B');   // 做题模式：只暂存，不判分
  await sleep(220);
  check('做题模式暂选中：仍无考点按钮（防泄题）', !!kpBtn(card('os_0001')), false);
  check('做题模式暂选中：无 kp-panel', !!kpPanel('os_0001'), false);
  check('暂选阶段 kpOpen 未写入', kpStored().includes('os_0001'), false);
  await w.checkPending();              // 对答案 = 判分 + 退出做题模式
  await sleep(320);
  check('对答案后：自动展开 kp-panel', !!kpPanel('os_0001'), true);
  check('对答案后：按钮 ▴', /▴/.test(kpBtn(card('os_0001')).textContent), true);
  check('对答案后：kpOpen 持久化', kpStored().includes('os_0001'), true);

  console.log('\n--- 六、加入错题池（手动入池，与「7 天后重练」同一张 redo 表） ---');
  const poolBtn = () => card('os_0001').querySelector('.pool-btn');
  check('映射题有「加入错题池」按钮', !!poolBtn(), true);
  check('无映射题没有该按钮', !!card('os_zt2020_2').querySelector('.pool-btn'), false);
  check('初始文案', /加入错题池/.test(poolBtn().textContent), true);

  poolBtn().click();
  await sleep(300);
  const rec = (await w.dbAll('redo')).find(r => r.question_id === 'os_0001');
  check('redo 表写入 kind=ztwrong', rec && rec.kind, 'ztwrong');
  const DAY = 86400000;
  const inDays = rec ? (rec.due_at - Date.now()) / DAY : -99;
  check('due_at = 加入后 7 天', inDays > 6.9 && inDays <= 7.01, true);
  check('按钮变为「已在错题池」', /已在错题池/.test(poolBtn().textContent), true);

  const poolNow = await w.examWrongPoolQids(false);
  check('该题进入模拟考错题池', poolNow.pending.includes('os_0001'), true);

  // 冷却期内：错题池刷题仍可刷到，但收藏池组卷要排除
  const rWrong = await w.api('/api/questions/os?mode=wrong&page=1&per_page=9999').then(r => r.json());
  check('冷却期内「错题」刷题仍能刷到', (rWrong.questions || []).map(q => q.id).includes('os_0001'), true);
  check('冷却逻辑：收藏池按 ztwrong.due_at 排除',
    /ztCooling\.has\(q\.id\)/.test(fs.readFileSync(path.join(ROOT, 'pwa/js/backend.js'), 'utf8')), true);

  // 再做对一次 → 仍在可抽池，mastered 只作统计
  await w.applyAnswer('os_0001', 'os', 'A', true, null, false);
  const poolAfter = await w.examWrongPoolQids(false);
  check('做对后仍可抽', poolAfter.pending.includes('os_0001'), true);
  check('做对后仍留在池里（mastered）', poolAfter.mastered.includes('os_0001'), true);

  // 清掉 mastered 后点按钮移出
  await w.dbPut('redo', Object.assign({}, rec, { mastered: 0 }));
  await sleep(100);
  poolBtn().click();
  await sleep(300);
  check('再点一次移出 redo 表', (await w.dbAll('redo')).some(r => r.question_id === 'os_0001'), false);

  console.log(`\n结果: ${pass} / ${pass + fail}` + (fail ? `，${fail} 项失败` : '，全部通过'));
  dom.window.close();
  process.exit(fail ? 1 : 0);
})();
