// 真题页标记的选择题进模拟考抽题池 回归测试（2026-12-04）
//
// 用户规则：
//   1) 真题页（zhenti.html）标了 收藏/不熟/不会 的选择题（合成 id os_zt2026_15 等）要能进模拟考抽题；
//   2) 标记后冷静 2 天：added_at 起 2 天内不抽，第 3 天起放行；
//   3) 只处理选择题 t=1，大题（t=2/3）没 ABCD 不进池；
//   4) 题库题（os_0001 等）不受冷静期影响。
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_zt_mark_draw.js
const fs = require('fs');
const path = require('path');

let JSDOM = null, IDBFactory = null, IDBKeyRange = null;
try { ({ JSDOM } = require('jsdom')); } catch (e) { }
try { ({ IDBFactory, IDBKeyRange } = require('fake-indexeddb')); } catch (e) { }

if (!JSDOM || !IDBFactory) {
  console.log('跳过：需要 jsdom 与 fake-indexeddb（NODE_PATH=<workspace>/node_modules）');
  process.exit(0);
}

const ROOT = __dirname;
const BACKEND_SRC = fs.readFileSync(path.join(ROOT, 'pwa/js/backend.js'), 'utf8');
let EXAM_SRC = fs.readFileSync(path.join(ROOT, 'pwa/exam.html'), 'utf8');
const QUIZ_SRC = fs.readFileSync(path.join(ROOT, 'pwa/quiz.html'), 'utf8');
const CHAPTER_MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt_choice_chapter.json'), 'utf8'));
const CHOICE_CHAPTER_SRC = fs.readFileSync(path.join(ROOT, 'pwa/data/zt_choice_chapter.json'), 'utf8');

// 真题数据：2026 年 2 道选择题 + 1 道大题；mock1019 1 道选择题
const ZT_2026 = {
  y: 2026, n: 3, items: [
    { i: 15, t: 1, s: 2, sid: 'os', q: '<p>2026 第15题</p>', o: ['甲', '乙', '丙', '丁'], a: 'B', an: '<p>解析15</p>', kp: '<div class="kp-sec"><b>考点</b>测试考点</div>' },
    { i: 16, t: 1, s: 2, sid: 'os', q: '<p>2026 第16题</p>', o: ['A', 'B', 'C', 'D'], a: 'A', an: '' },
    { i: 41, t: 2, s: 10, sid: 'os', q: '<p>2026 大题</p>', o: [], a: '', an: '' }
  ]
};
const ZT_MOCK = {
  y: 'mock1019', n: 1, items: [
    { i: 43, t: 1, s: 2, sid: 'co', q: '<p>模拟卷1019 第43题</p>', o: ['①', '②', '③', '④'], a: 'C', an: '', kp: '<div class="kp-sec"><b>考点</b>模拟卷考点</div>' }
  ]
};
const OS_BANK = {
  subject: 'os', title: '操作系统', source: 'test', total: 2,
  questions: [1, 2].map(n => ({
    id: 'os_000' + n, number: n, content: '题库题' + n,
    options: { A: '甲', B: '乙', C: '丙', D: '丁' }, answer: 'A', explanation: ''
  }))
};

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmt = ms => {
  const d = new Date(ms), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const DAY = 86400000;

(async () => {
  const idb = new IDBFactory();
  const inline = src => fs.existsSync(path.join(ROOT, 'pwa', src))
    ? '<script>' + fs.readFileSync(path.join(ROOT, 'pwa', src), 'utf8') + '</script>' : '';
  let html = EXAM_SRC.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
    const p = path.join(ROOT, 'pwa', src);
    return fs.existsSync(p) ? '<script>' + fs.readFileSync(p, 'utf8') + '</script>' : m;
  });

  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://x.test/exam.html',
    beforeParse(w) {
      w.indexedDB = idb;
      w.IDBKeyRange = IDBKeyRange;
      w.alert = () => { };
      w.confirm = () => true;
      w.scrollTo = () => { };
      w.fetch = async (url) => {
        const u = String(url);
        let obj;
        if (/data\/zt_choice_chapter\.json/.test(u)) obj = JSON.parse(JSON.stringify(CHAPTER_MAP));
        else if (/data\/zt\/zt_2026\.json/.test(u)) obj = JSON.parse(JSON.stringify(ZT_2026));
        else if (/data\/zt\/zt_mock1019\.json/.test(u)) obj = JSON.parse(JSON.stringify(ZT_MOCK));
        else if (/data\/os\.json/.test(u)) obj = JSON.parse(JSON.stringify(OS_BANK));
        else if (u.includes('data/meta.json')) obj = { subjects: {}, ds_daka: 0, excluded_ids: [] };
        else if (/data\/[a-z_0-9]+\.json/.test(u)) obj = { subject: 'x', questions: [] };
        else obj = { questions: [], chapters: [], sections: [], subjects: {}, total: 0 };
        return { ok: true, status: 200, json: async () => obj };
      };
    }
  });
  const w = dom.window;
  await sleep(300);

  const db = await w.openDB();
  const put = (store, rows) => new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    for (const r of rows) tx.objectStore(store).put(r);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
  const gen = (mode, count) => w.api('/api/exam/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, count })
  }).then(r => r.json());
  const q = id => w.getQuestionById(id);

  console.log('--- 一、真题合成 id 反查通道 ---');
  const q15 = await q('os_zt2026_15');
  check('真题选择题能反查到', !!q15, true);
  check('反查题干正确', q15 && q15.content, '<p>2026 第15题</p>');
  check('反查答案正确', q15 && q15.answer, 'B');
  check('反查选项 ABCD', q15 && JSON.stringify(q15.options),
    JSON.stringify({ A: '甲', B: '乙', C: '丙', D: '丁' }));
  check('反查带 zt_source 标记', q15 && q15.zt_source, true);
  check('反查带真题年份', q15 && q15.exam_year, 2026);
  check('模拟卷合成 id 也能反查', !!(await q('co_ztmock1019_43')), true);
  check('大题不反查（无 ABCD）', await q('os_zt2026_41'), null);
  const m15 = CHAPTER_MAP['2026']['15'];
  check('反查题带章节归属（2026）', q15 && q15.chapter, m15 && m15.chapter);
  check('反查题带节名（2026）', q15 && q15.section, m15 && m15.section);
  check('反查题带 goto（2026）', q15 && q15.kp_goto, m15 && m15.goto);
  check('反查题带小节（2026）', q15 && q15.subsection, m15 && m15.subsection);
  check('反查题带卷面 kp（2026）', q15 && q15.kp, ZT_2026.items[0].kp);
  check('模拟卷反查也带卷面 kp', (await q('co_ztmock1019_43')).kp, ZT_MOCK.items[0].kp);
  check('题库题照旧返回', !!(await q('os_0001')), true);
  check('非法 id 返回 null', await q('xx_zt2026_15'), null);

  console.log('\n--- 二、冷静期：标记后 2 天内不抽，第 3 天放行 ---');
  await put('favorites', [
    { question_id: 'os_zt2026_15', subject: 'os', added_at: fmt(Date.now() - 3 * DAY) },  // 3 天前 → 应抽到
    { question_id: 'os_zt2026_16', subject: 'os', added_at: fmt(Date.now() - 1 * DAY) }   // 1 天前 → 冷静
  ]);
  let g = await gen('favorites', 2);
  let ids = (g.questions || []).map(x => x.id);
  check('3 天前标记的真题选择题进池', ids.includes('os_zt2026_15'), true);
  check('1 天前标记的真题选择题被冷静', ids.includes('os_zt2026_16'), false);
  check('抽出池内全部 3 题（真题1 + 未冷静题库2）', ids.length, 3);

  console.log('\n--- 三、不熟/不会 标记同样进池 + 冷静 ---');
  await put('favorites', []);   // 清空收藏（pwa 的 clear store 走 dbClear，这里直接重开事务）
  const db2 = await w.openDB();
  await new Promise((res, rej) => {
    const tx = db2.transaction('favorites', 'readwrite');
    tx.objectStore('favorites').clear();
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
  await put('unfamiliar', [
    { question_id: 'os_zt2026_15', subject: 'os', added_at: fmt(Date.now() - 5 * DAY) },
    { question_id: 'os_zt2026_16', subject: 'os', added_at: fmt(Date.now() - 12 * 3600000) }
  ]);
  await put('dontknow', [
    { question_id: 'co_ztmock1019_43', subject: 'co', added_at: fmt(Date.now() - 4 * DAY) }
  ]);
  g = await gen('wrong', 3);
  ids = (g.questions || []).map(x => x.id);
  check('不熟 5 天前的真题选择题进池', ids.includes('os_zt2026_15'), true);
  check('不熟 12 小时前的仍冷静', ids.includes('os_zt2026_16'), false);
  check('不会 4 天前的模拟卷选择题进池', ids.includes('co_ztmock1019_43'), true);
  check('抽出池内全部 4 题（2 真题 + 2 题库题）', ids.length, 4);

  console.log('\n--- 四、题库题不受冷静期影响 ---');
  await put('favorites', [
    { question_id: 'os_0001', subject: 'os', added_at: fmt(Date.now()) }  // 刚刚收藏的题库题
  ]);
  g = await gen('favorites', 1);
  ids = (g.questions || []).map(x => x.id);
  check('刚收藏的题库题立即可抽（无冷静期）', ids.includes('os_0001'), true);

  console.log('\n--- 六、模拟考错题机制照常（合成 id 做错进池） ---');
  const db3 = await w.openDB();
  const clear = store => new Promise((res, rej) => {
    const tx = db3.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
  await clear('exams'); await clear('redo');
  const examBase = {
    subject: 'all', status: 'submitted',
    question_ids: ['os_zt2026_15', 'os_0001'],
    submitted_at: fmt(Date.now() - 2 * DAY), id: 9001
  };
  // 第一场：真题合成 id 做错（正确答案 B，填 A）
  await put('exams', [{
    ...examBase,
    answers: { os_zt2026_15: 'A', os_0001: 'A' },
    wrong_ids: ['os_zt2026_15'], right_ids: ['os_0001']
  }]);
  const ewIds = await w.examWrongQids(false);
  check('合成 id 做错进 examwrong 历史池', ewIds.includes('os_zt2026_15'), true);
  const ewPool = await w.examWrongPoolQids(false);
  check('合成 id 进 examwrong 抽题池', ewPool.pending.includes('os_zt2026_15'), true);
  let stats = await w.examWrongHistoryStats();
  check('模拟考错次 =1', stats.get('os_zt2026_15') && stats.get('os_zt2026_15').exam_wrong_count, 1);
  check('最后一次模拟考做错 → 题号非绿', stats.get('os_zt2026_15') && stats.get('os_zt2026_15').exam_last_correct, false);
  // 第二场：同一题做对 → 历史曾错永久留池，角标翻绿，错次不清零
  await put('exams', [{
    ...examBase, id: 9002,
    submitted_at: fmt(Date.now() - 1 * DAY),
    answers: { os_zt2026_15: 'B', os_0001: 'A' },
    wrong_ids: [], right_ids: ['os_zt2026_15', 'os_0001']
  }]);
  const ewPool2 = await w.examWrongPoolQids(false);
  check('做对也不移出（历史曾错永久留池）', ewPool2.pending.includes('os_zt2026_15'), true);
  stats = await w.examWrongHistoryStats();
  check('最后一次做对 → 题号翻绿', stats.get('os_zt2026_15').exam_last_correct, true);
  check('错次仍累计为 1', stats.get('os_zt2026_15').exam_wrong_count, 1);
  // 列表接口：池里有但刷题页看不到 = 白做。must 走反查补进 qs。
  const listAll = await w.api('/api/questions/all?mode=examwrong&page=1&per_page=9999')
    .then(r => r.json());
  check('examwrong 列表（全部科目）能看到合成 id',
    (listAll.questions || []).some(x => x.id === 'os_zt2026_15'), true);
  const listOs = await w.api('/api/questions/os?mode=examwrong&page=1&per_page=9999')
    .then(r => r.json());
  check('examwrong 列表（单科 os）能看到合成 id',
    (listOs.questions || []).some(x => x.id === 'os_zt2026_15'), true);
  const listCo = await w.api('/api/questions/co?mode=examwrong&page=1&per_page=9999')
    .then(r => r.json());
  check('单科 co 不串进 os 的合成题',
    (listCo.questions || []).some(x => x.id === 'os_zt2026_15'), false);
  const listed15 = (listAll.questions || []).find(x => x.id === 'os_zt2026_15');
  check('examwrong 列表的合成题带章节（不再未分类）', listed15 && listed15.chapter, m15.chapter);
  check('examwrong 列表的合成题带节名', listed15 && listed15.section, m15.section);

  console.log('\n--- 五、章节映射数据完整性 ---');
  for (const year of ['2026', 'mock1019', 'mock1', 'mock2', 'mock3', 'mock4', 'mock5', 'mock6', 'mock7', 'mock8', 'mock9', 'mock10']) {
    const noMap = CHAPTER_MAP[year] || {};
    const real = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_' + year + '.json'), 'utf8'));
    const cho = real.items.filter(it => String(it.t) === '1');
    check(`${year} 选择题全部有映射`, cho.every(it => !!noMap[String(it.i)]), true);
    check(`${year} 映射条目都是选择题`, Object.keys(noMap).every(n => cho.some(it => String(it.i) === n)), true);
    for (const [no, meta] of Object.entries(noMap)) {
      if (!(meta.chapter && meta.section && /^\d+\.\d+$/.test(meta.goto))) {
        check(`${year} 第${no}题映射字段完整`, false, true);
      }
    }
  }
  check('映射覆盖真题与全部十一套模拟卷', Object.keys(CHAPTER_MAP).sort().join(','), '2026,mock1,mock10,mock1019,mock2,mock3,mock4,mock5,mock6,mock7,mock8,mock9');
  check('映射文件为 LF + 尾换行', !CHOICE_CHAPTER_SRC.includes('\r') && CHOICE_CHAPTER_SRC.endsWith('\n'), true);
  check('SW 预缓存映射文件', fs.readFileSync(path.join(ROOT, 'pwa/sw.js'), 'utf8').includes("'data/zt_choice_chapter.json'"), true);

  console.log('\n--- 六、真题 kp 数据完整性（2026 与 mock1019 同构） ---');
  const KP_FORMAT = s => typeof s === 'string'
    && s.includes('<div class="kp-sec"><b>考点</b>')
    && s.includes('<b>易错点</b>') && s.includes('kp-trap');
  const ztKp = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt_kp.json'), 'utf8'));
  for (const year of ['2026', 'mock1019']) {
    const real = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_' + year + '.json'), 'utf8'));
    check(`${year} 全部 47 题卷面自带 kp`, real.items.every(it => KP_FORMAT(it.kp)), true);
    check(`${year} item 键顺序与 1019 一致`,
      real.items.every(it => Object.keys(it).join(',') === 'i,t,s,a,sid,q,o,an,qid,kp'), true);
  }
  const real26 = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_2026.json'), 'utf8'));
  check('2026 选择题 kp 沿用 zt_kp.json 原文',
    real26.items.filter(it => String(it.t) === '1')
      .every(it => it.kp === ztKp[`${it.sid}_zt2026_${it.i}`]), true);
  const ZT26_SRC = fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_2026.json'), 'utf8');
  check('2026 卷面为 LF + 无尾换行', !ZT26_SRC.includes('\r') && !ZT26_SRC.endsWith('\n'), true);
  const q45 = real26.items.find(it => it.i === 45);
  check('45 题题干按原卷：抢占式优先权 + 仅时钟中断后抢占',
    q45.q.includes('基于抢占式优先权（优先级值越大优先权越高）')
    && q45.q.includes('仅在时钟中断发生之后才能抢占 CPU'), true);
  check('45 题题干按原卷：优先级减 1 带 >0 前提', q45.q.includes('若其优先级值大于 0，则优先级值减 1'), true);
  check('45 题题干按原卷：被抢占回队优先级不变', q45.q.includes('进程因优先级低被抢占 CPU 而再次进入就绪队列时，其优先级值不变'), true);
  check('45 题表头按原卷', q45.q.includes('<th>到达时刻</th><th>初始优先级值</th><th>CPU执行时间</th>'), true);
  check('45 题设问只问 P1、P3、P4 首次执行时刻',
    q45.q.includes('第一次执行 P1、P3、P4 的时刻分别是什么？') && !q45.q.includes('P1、P2、P3、P4'), true);
  check('45 题（2）问沿用官方措辞',
    q45.q.includes('则 CPU 的调度次数增加、不变还是减少？')
    && q45.q.includes('则系统开销会增加、不变还是减少？'), true);
  check('45 题解析首次执行时刻不含 P2',
    q45.an.includes('<strong>首次执行时刻</strong>')
    && q45.an.includes('<li>P1:90') && q45.an.includes('<li>P3:140') && q45.an.includes('<li>P4:20')
    && !q45.an.includes('P2:10'), true);

  console.log('\n--- 六·五、2026 全卷题干按官方公布版精校 ---');
  const qByNo = n => real26.items.find(it => it.i === n).q;
  check('1 题按原卷：线性表 n(n≥3) + 一定会移动多个元素',
    qByNo(1).includes('线性表 L 含有 n(n≥3) 个元素') && qByNo(1).includes('一定会移动多个元素'), true);
  check('4 题按原卷：5 棵树结点数 2,3,4,5,7',
    qByNo(4).includes('结点个数分别是 2,3,4,5,7'), true);
  check('15 题 D 选项为 0F02 0014H',
    real26.items.find(it => it.i === 15).o[3], '0F02 0014H');
  check('22 题 B 选项为中断判优',
    real26.items.find(it => it.i === 22).o[1], '中断判优');
  check('30 题按原卷：共享页 S / PT1 PT2 / VA1 VA2',
    qByNo(30).includes('共享一个页 S') && qByNo(30).includes('PT1 和 PT2'), true);
  check('32 题按原卷：鼠标中断处理程序四个选项',
    real26.items.find(it => it.i === 32).o[3], '将输入数据从设备接口的数据寄存器传送到内核数据区');
  check('41 题按原卷：BinTNode / BTree / searchX',
    qByNo(41).includes('} BinTNode;') && qByNo(41).includes('typedef BinTNode *BTree;')
    && qByNo(41).includes('void searchX(BTree root, int k)'), true);
  const q41An = real26.items.find(it => it.i === 41).an || '';
  check('41 题解析按官方：沿查找路径迭代，类型名/参数名与题干一致',
    q41An.includes('void searchX(BTree root, int k)')
    && q41An.includes('BTree p = root, pmin1, pmin2;')
    && q41An.includes('p-&gt;data &gt; k') && q41An.includes('p-&gt;left')
    && !q41An.includes('BTNode') && !q41An.includes('int K'), true);
  const q44 = qByNo(44);
  check('44 题含图右下角注：busA/busB/RegWr',
    q44.includes('注：busA=R[ra],busB=R[rb],R[rw]=busW') && q44.includes('GPRs 可写入信息'), true);
  check('44 题控制信号大小写按原卷',
    q44.includes('MARsrc、ALUA src、ALUB src') && !q44.includes('MARSrC'), true);
  check('44 题设问（2）含「控制信号 ExtOP」', q44.includes('控制信号 ExtOP 至少有几位'), true);
  check('47 题补齐 AI 算力背景段',
    qByNo(47).includes('人工智能 AI 是引领未来的战略性技术')
    && qByNo(47).includes('算力调度平台聚合各地'), true);
  check('2026 全卷 47 题题干非空', real26.items.every(it => (it.q || '').length > 10), true);
  check('2026 选择题选项均非空', real26.items.filter(it => it.t === 1).every(it => Array.isArray(it.o) && it.o.length === 4), true);

  console.log('\n--- 七、源码护栏 ---');
  check('真题反查正则覆盖年份与 mock',
    BACKEND_SRC.includes('mock[\\w-]+') && BACKEND_SRC.includes('const ZT_ID_RE ='), true);
  check('冷静期常量为 2 天', /ZT_MARK_FREEZE_DAYS = 2/.test(BACKEND_SRC), true);
  check('只处理选择题 t=1', /it\.t !== 1/.test(BACKEND_SRC), true);
  check('反查通道输出卷面 kp', /explanation: it\.an \|\| '', kp: it\.kp \|\| ''/.test(BACKEND_SRC), true);
  check('冷静覆盖三种标记表', /\['favorites', 'unfamiliar', 'dontknow'\]/.test(BACKEND_SRC), true);

  console.log(`\n结果: ${pass} / ${pass + fail}，${fail ? fail + ' 失败' : '全部通过'}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
