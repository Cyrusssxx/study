// 模拟考抽题分层 + 池子统计 + 7 天后重练 回归测试
//
// 用户规则（2026-10-27 修订）：
//   1) 答对的题**不要 7 天冷却**，改为优先级最低 —— 排在"做过的错题"之后，
//      只要上面几层抽完就照样抽到（不是"永远不抽"）
//   2) 错题的 7 天重抽门槛保留
//   3) 试卷回顾里做对的题，可手动排进"7 天后重练"池
//
// 分层顺序：due（到期错题 + 到期重练）→ fresh（没做过）→ wrongish（做过且错题未解决）
//           → correct（做过且答对）
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_exam_pool.js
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
const EXAM_SRC = fs.readFileSync(path.join(ROOT, 'pwa/exam.html'), 'utf8');
const QUIZ_SRC = fs.readFileSync(path.join(ROOT, 'pwa/quiz.html'), 'utf8');
const BACKEND_SRC = fs.readFileSync(path.join(ROOT, 'pwa/js/backend.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'pwa/css/style.css'), 'utf8');

const FIXTURE = {
  subject: 'cn', title: '计算机网络', source: 'test',
  questions: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({
    id: 'cn_000' + n, number: n, content: '题干' + n,
    options: { A: '甲', B: '乙', C: '丙', D: '丁' }, answer: 'A', explanation: '',
    chapter: '第1章 概述', section: '1.1 概念'
  }))
};
// 2026-12-03 起后端把 os_0653 作为模拟考错题池种子永久回填，fixture 需有对应题，
// 否则池统计含种子、刷题页按 os 题库取不到会假不一致。
const OS_FIXTURE = {
  subject: 'os', title: '操作系统', source: 'test', total: 1,
  questions: [{ id: 'os_0653', number: 653, content: 'FAT 表容量题',
    options: { A: '甲', B: '乙', C: '丙', D: '丁' }, answer: 'D', explanation: '',
    chapter: '第4章 文件管理', section: '4.2 目录与文件', subsection: '4.2.6 文件的物理结构' }]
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
        if (u.includes('data/notes/') || u.includes('_map.json') || u.includes('algo_notes')) obj = { chapters: [], sections: [] };
        else if (/data\/cn\.json/.test(u)) obj = JSON.parse(JSON.stringify(FIXTURE));
        else if (/data\/os\.json/.test(u)) obj = JSON.parse(JSON.stringify(OS_FIXTURE));
        // meta.json 带 excluded_ids（真实数据里是 ['ds_0633']），用 cn_0009 模拟缺陷题：
        // id 是题库题号（正则能过），但进了缺陷名单 → 组不进卷、不进第 1 格
        else if (u.includes('data/meta.json')) obj = { subjects: {}, ds_daka: 0, excluded_ids: ['cn_0009'] };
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

  // 性能护栏：首屏统计（pool）绝不能触发题库加载（4 个 JSON 共 2.9MB）
  let bankFetches = 0;
  const origFetch = w.fetch;
  w.fetch = (url) => {
    if (/data\/(ds|co|os|cn)\.json/.test(String(url))) bankFetches++;
    return origFetch(url);
  };
  bankFetches = 0;
  await w.api('/api/exam/pool').then(r => r.json());
  check('首屏 pool 不加载题库（性能护栏）', bankFetches, 0);

  // 收藏池 6 题，覆盖四层：
  //   cn_0001 没做过                        → fresh
  //   cn_0002 3 天前做过、答对              → correct（最低优先，但没有冷却）
  //   cn_0003 3 天前做过、答错且未解决      → wrongish（未满 7 天，不进 due）
  //   cn_0004 8 天前答错且未解决            → due（到期错题）
  //   cn_0005 没做过，但被排了已到期的重练  → due（重练层，排在错题之后）
  //   cn_0006 排了未到期的重练              → 不参与本轮
  await put('favorites', [1, 2, 3, 4, 5, 6].map(n => ({
    question_id: 'cn_000' + n, subject: 'cn', added_at: fmt(Date.now() - 30 * DAY)
  })));
  await put('progress', [
    { question_id: 'cn_0002', subject: 'cn', answered_at: fmt(Date.now() - 3 * DAY), is_correct: 1, user_answer: 'A' },
    { question_id: 'cn_0003', subject: 'cn', answered_at: fmt(Date.now() - 3 * DAY), is_correct: 0, user_answer: 'B' },
    { question_id: 'cn_0004', subject: 'cn', answered_at: fmt(Date.now() - 8 * DAY), is_correct: 0, user_answer: 'C' }
  ]);
  await put('wrong', [
    { question_id: 'cn_0003', subject: 'cn', wrong_count: 1, is_resolved: 0, last_wrong_at: fmt(Date.now() - 3 * DAY) },
    { question_id: 'cn_0004', subject: 'cn', wrong_count: 1, is_resolved: 0, last_wrong_at: fmt(Date.now() - 8 * DAY) }
  ]);
  await put('redo', [
    { question_id: 'cn_0005', subject: 'cn', added_at: fmt(Date.now() - 10 * DAY), due_at: Date.now() - DAY },
    { question_id: 'cn_0006', subject: 'cn', added_at: fmt(Date.now()), due_at: Date.now() + 5 * DAY }
  ]);

  const gen = (mode, count) => w.api('/api/exam/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, count })
  }).then(r => r.json());

  console.log('--- 一、抽题分层顺序（2026-11-13 新口径：新题 → 对题 → 错题）---');
  const g = await gen('favorites', 6);
  check('组卷成功', !!g.exam_id, true);
  const ids = (g.questions || []).map(q => q.id);
  const at = id => ids.indexOf(id);
  check('抽出 6 题', ids.length, 6);
  // 用户口径：错题必须 < 1/3，新题占比最大 → 三题没做过的排最前
  check('新题（cn_0001 未做）排第 1', at('cn_0001'), 0);
  check('新题全部排在做过前面', at('cn_0005') < at('cn_0002') && at('cn_0006') < at('cn_0002'), true);
  check('做过的错题排在做过对题之后', at('cn_0003') > at('cn_0002') && at('cn_0004') > at('cn_0002'), true);
  check('到期错题 cn_0004 仍在错题档内（不插队到最前）', at('cn_0004') > 0, true);
  check('答对的 cn_0002 不再是最后一位（错题垫底）', at('cn_0002'), ids.length - 3);
  check('错题合计 ≤ floor(6/3)=2', ids.filter(x => x === 'cn_0003' || x === 'cn_0004').length <= 2, true);
  check('到期重练 cn_0005 进池（本身没做过 → 走新题档）', at('cn_0005') >= 0, true);
  check('未到期的重练 cn_0006 也按新题抽（不是不抽）', at('cn_0006') >= 0, true);

  console.log('\n--- 二、答对的题不再有 7 天冷却 ---');
  check('3 天前答对的题仍被抽到（没有冷却硬排除）', at('cn_0002') >= 0, true);
  check('源码里已无 cooling 层', /cooling\.push\(q\)/.test(BACKEND_SRC), false);
  check('源码三档 = splitTiers 返回 fresh/correct/wrong',
    /return \{ fresh, correct, wrong \};/.test(BACKEND_SRC), true);
  check('错题预算 = floor(total/3)',
    /const wrongCap = isExamMode \? Math\.floor\(total \/ 3\) : Infinity;/.test(BACKEND_SRC), true);

  console.log('\n--- 三、池子统计与抽题同口径 ---');
  // 不熟/不会各放一条「没做过」和「做过」的，验证未做数只算前者
  await put('unfamiliar', [{ question_id: 'cn_0007', subject: 'cn', added_at: fmt(Date.now()) }]);
  await put('dontknow', [
    { question_id: 'cn_0008', subject: 'cn', added_at: fmt(Date.now()) },
    { question_id: 'cn_0002', subject: 'cn', added_at: fmt(Date.now()) }   // cn_0002 做过
  ]);
  const pool = await w.api('/api/exam/pool').then(r => r.json());
  check('收藏池总数 6', pool.favorites_total, 6);
  check('待抽（没做过）3 题（cn_0001 / cn_0005 / cn_0006）', pool.favorites_fresh, 3);
  check('做过的错题 2 题（cn_0003 / cn_0004）', pool.favorites_wrongish, 2);
  check('做过的对题 1 题（cn_0002）', pool.favorites_correct, 1);
  check('三层之和 = 收藏总数',
    pool.favorites_fresh + pool.favorites_wrongish + pool.favorites_correct, pool.favorites_total);
  // 可组卷口径（2026-11-27 抽题池显示优化）：第 1 格的大数字用它，不是 raw 总量
  check('可组卷收藏 6（fixture 全是题库题号、无缺陷题）', pool.favorites_drawable, 6);
  check('可组卷待抽 3', pool.favorites_drawable_fresh, 3);
  check('可组卷三档之和 = 可组卷总数',
    pool.favorites_drawable_fresh + pool.favorites_drawable_wrongish + pool.favorites_drawable_correct,
    pool.favorites_drawable);
  check('不可组卷 0', pool.favorites_undrawable, 0);
  // 「模拟考抽过/没抽过 × 做对/做错」口径（2026-11-27 界面显示）：
  // 尚无模拟考会话 → 抽过 0、没抽过 6、无排除、可抽 = 可组卷 6
  check('模拟考抽过 0（还没造考试记录）', pool.favorites_exam_seen, 0);
  check('模拟考没抽过 = 可组卷 6', pool.favorites_exam_unseen, 6);
  check('答对排除 0', pool.favorites_blocked, 0);
  check('真实可抽 = 可组卷 6', pool.favorites_available, pool.favorites_drawable);
  check('可抽三档之和 = 可抽',
    pool.favorites_available_fresh + pool.favorites_available_correct + pool.favorites_available_wrongish,
    pool.favorites_available);
  check('到期错题 1 题', pool.due_wrong, 1);
  check('重练池：已到期 1 / 待到期 1', [pool.redo_due, pool.redo_pending], [1, 1]);
  check('本用例没造模拟考会话 → exam_answered 0', pool.exam_answered, 0);
  check('已交卷场数 0', pool.exam_sessions, 0);
  check('不熟 1 题', pool.unfamiliar, 1);
  check('不熟池里未做的 1 题（cn_0007）', pool.unfamiliar_undone, 1);
  check('不会 2 题', pool.dontknow, 2);
  check('不会池里未做的 1 题（cn_0008；cn_0002 做过不算）', pool.dontknow_undone, 1);

  // 2026-12-06：统一口径 —— 真题/模拟卷选择题合成 id 走 getQuestionById 反查能抽到，
  // 统计必须计入；只排除大题(41-47)、旧代码题 ds_code_*、excluded 缺陷题。
  // 首屏性能护栏不变：只读 id 正则 + meta，不 fetch 2.9MB 题库 / 真题卷。
  check('可组卷正则 = 四科题库题号', BACKEND_SRC.includes('(?:co|ds|os|cn)_\\d+$'), true);
  check('缺陷题名单来自 meta.excluded_ids', BACKEND_SRC.includes('excluded_ids'), true);
  check('真题合成 id 走 ZT_ID_RE 判定可组卷', BACKEND_SRC.includes('ZT_ID_RE.exec(s)'), true);
  await put('unfamiliar', [{ question_id: 'cn_ztmock1019_1', subject: 'cn', added_at: fmt(Date.now()) }]);
  const poolWithMock = await w.api('/api/exam/pool').then(r => r.json());
  check('模拟卷选择题合成 id 计入不熟池统计', poolWithMock.unfamiliar, 2);
  // 大题合成 id（题号 41-47）不是选择题，组不进卷
  await put('unfamiliar', [{ question_id: 'cn_ztmock1019_44', subject: 'cn', added_at: fmt(Date.now()) }]);
  const poolWithBig = await w.api('/api/exam/pool').then(r => r.json());
  check('模拟卷大题合成 id 不计入不熟池统计', poolWithBig.unfamiliar, 2);

  console.log('\n--- 四、7 天后重练：加入 / 取消 ---');
  const r1 = await w.api('/api/mark/redo/cn_0007', { method: 'POST' }).then(r => r.json());
  check('加入成功', r1.is_redo, true);
  check('回传冷却天数 7', r1.days, 7);
  check('due_at 约为 7 天后', Math.abs(r1.due_at - (Date.now() + 7 * DAY)) < 5000, true);
  const pool2 = await w.api('/api/exam/pool').then(r => r.json());
  check('重练池待到期 +1', pool2.redo_pending, 2);

  const r2 = await w.api('/api/mark/redo/cn_0007', { method: 'POST' }).then(r => r.json());
  check('再次点击取消', r2.is_redo, false);
  const pool3 = await w.api('/api/exam/pool').then(r => r.json());
  check('重练池待到期回到 1', pool3.redo_pending, 1);

  console.log('\n--- 四半、不熟/不会：标记永久保留，答对只移出抽题池 ---');
  // 2026-11-09 用户要求解耦：标记是主观标签（试卷回顾里要能复盘），
  // 答对只影响「是否还在抽题池」——activeMarkIds() 比较 progress 与标记 added_at。
  // 不删记录、不新增 store、不升 DB_VER；再答错或重新标记会自动恢复可抽。
  await w.api('/api/mark/unfamiliar/cn_0008', { method: 'POST' }).then(r => r.json());
  let marks = await w.api('/api/marks?kind=all').then(r => r.json());
  const beforeCorrect = marks.total;
  const beforeActive = marks.total_active;
  check('cn_0008 已标不熟', marks.marks.some(m => m.question_id === 'cn_0008'), true);
  check('新标记默认可抽', (marks.marks.find(m => m.question_id === 'cn_0008') || {}).active, true);

  await w.applyAnswer('cn_0008', 'cn', 'A', true, null, false);
  marks = await w.api('/api/marks?kind=all').then(r => r.json());
  check('答对后标记仍在（不再被删除）', marks.total, beforeCorrect);
  check('答对后 cn_0008 仍在标记列表', marks.marks.some(m => m.question_id === 'cn_0008'), true);
  check('答对后该标记变为不可抽', (marks.marks.find(m => m.question_id === 'cn_0008') || {}).active, false);
  check('可抽数 -1', marks.total_active, beforeActive - 1);

  const poolAfter = await w.api('/api/exam/pool').then(r => r.json());
  check('池子统计区分标记总数与可抽数',
    poolAfter.unfamiliar >= poolAfter.unfamiliar_active, true);

  // 答错 → 恢复可抽（错题本口径不变，标记仍保留）
  await w.applyAnswer('cn_0008', 'cn', 'B', false, null, false);
  marks = await w.api('/api/marks?kind=all').then(r => r.json());
  check('答错后标记保留', marks.marks.some(m => m.question_id === 'cn_0008'), true);
  check('答错后恢复可抽', (marks.marks.find(m => m.question_id === 'cn_0008') || {}).active, true);

  // 只有手动再点一次按钮才真正删除标记
  await w.api('/api/mark/unfamiliar/cn_0008', { method: 'POST' }).then(r => r.json());
  marks = await w.api('/api/marks?kind=all').then(r => r.json());
  check('手动取消才删除标记', marks.marks.some(m => m.question_id === 'cn_0008'), false);

  console.log('\n--- 四半·补：源码层不再清除标记 ---');
  check('applyAnswer 不再 dbDelete(unfamiliar/dontknow)',
    /dbDelete\('unfamiliar', qid\)|dbDelete\('dontknow', qid\)/.test(BACKEND_SRC), false);
  check('抽题池改用 activeMarkIds', /qids = await activeMarkIds\(\)/.test(BACKEND_SRC), true);

  console.log('\n--- 五、前端：统计条 / 二次确认 / 重练按钮 ---');
  for (const id of ['examPoolBar', 'psFav', 'psFavSub', 'psExam', 'psExamSub', 'psUnfam', 'psDk']) {
    check(`设置页有 #${id}`, !!w.document.getElementById(id), true);
  }
  check('统计条 4 格', w.document.querySelectorAll('#examPoolBar .pool-cell').length, 4);
  // 第 1 格是「真实可抽」（按模拟考抽过/做对做错算），第 2 格是模拟考做过 —— 口径不同，别混
  w.renderPoolStats(pool);
  check('第 1 格显示真实可抽数（不是 raw 总量）', w.document.getElementById('psFav').textContent, String(pool.favorites_available));
  check('第 1 格副标按新题/对题/错题三档写', /新题 \d+ · 对题 \d+ · 错题 \d+/.test(w.document.getElementById('psFavSub').textContent), true);
  check('第 2 格显示模拟考做过题数', w.document.getElementById('psExam').textContent, String(pool.exam_answered));
  check('第 2 格副标点出场数', /模拟考做过 · \d+ 场/.test(w.document.getElementById('psExamSub').textContent), true);
  check('不熟副标带未做数', /不熟 · 未做 \d+/.test(w.document.getElementById('psUnfamSub').textContent), true);
  check('不会副标带未做数', /不会 · 未做 \d+/.test(w.document.getElementById('psDkSub').textContent), true);
  // 范围标签：回答"为什么没收藏的题也在池子里显示"——后 3 格是全库口径
  check('4 格都带范围标签', w.document.querySelectorAll('#examPoolBar .pool-scope').length, 4);
  check('第 1 格标「仅收藏」，后 3 格标「全库 · 含未收藏」',
    [...w.document.querySelectorAll('#examPoolBar .pool-scope')].map(e => e.textContent),
    ['仅收藏', '全库 · 含未收藏', '全库 · 含未收藏', '全库 · 含未收藏']);
  check('tooltip 分区块说明口径', /【收藏池[\s\S]*【模拟考[\s\S]*【标记/.test(w.document.getElementById('examPoolBar').title), true);
  check('tooltip 写明收藏总数 = 可组卷 + 不可组卷', /＝ 可组卷 \d+ ＋ 不可组卷 \d+/.test(w.document.getElementById('examPoolBar').title), true);
  check('清除记录有二次确认', /再确认一次/.test(EXAM_SRC), true);
  check('二次确认列出会话数', /即将删除 \$\{total\} 场会话/.test(EXAM_SRC), true);
  check('quiz 有 toggleRedo', /async function toggleRedo\(questionId\)/.test(QUIZ_SRC), true);
  check('重练按钮仅在试卷回顾 + 答对时出现',
    /MODE === 'exam_review' \|\| MODE === 'exam_wrong'\) && q\.exam_user_answer && q\.exam_user_answer === q\.answer/.test(QUIZ_SRC), true);
  check('题号面板有 redo 角标类', /if \(q\.is_redo\) cls \+= ' redo'/.test(QUIZ_SRC), true);
  check('CSS 有 .num-btn.redo 角标', /\.num-btn\.redo::after\s*\{/.test(CSS), true);
  check('CSS 有 .mark-btn.mark-redo', /\.mark-btn\.mark-redo\s*\{/.test(CSS), true);

  console.log('\n--- 六、DB 版本与 store ---');
  check('DB_VER 升到 4（新增 redo store）', /const DB_VER = 4;/.test(BACKEND_SRC), true);
  check('建库列表含 redo', /'unfamiliar', 'dontknow', 'redo'/.test(BACKEND_SRC), true);

  console.log('\n--- 七、数据库被占用时不能永久转圈 ---');
  // 其他页面持有旧连接 → 升级 blocked。旧实现 1.2s 就 reject 且立刻重试，
  // 会陷入「reject → 重试 → 再 blocked」死循环，页面永远显示加载中。
  check('连接持有 onversionchange（主动让路给升级）',
    /db\.onversionchange = \(\) => \{/.test(BACKEND_SRC), true);
  check('blocked 只等 2.5 秒就降级（不无限等）',
    /req\.onblocked = \(\) => \{[\s\S]{0,700}?\}, 2500\);/.test(BACKEND_SRC), true);
  check('失败不缓存 promise（允许重试）',
    /_dbPromise = null;   \/\/ 失败不缓存/.test(BACKEND_SRC), true);
  check('exam 页有接口超时包装 apiTimeout', /function apiTimeout\(url, opts, ms\)/.test(EXAM_SRC), true);
  check('loadHistory 有 try/catch + 重试按钮',
    /async function loadHistory\(\)[\s\S]{0,700}?onclick="loadHistory\(\)">重试/.test(EXAM_SRC), true);
  check('checkActive 有超时兜底（不挡首屏）',
    /apiTimeout\('\/api\/exam\/active', undefined, 6000\)/.test(EXAM_SRC), true);
  check('统计失败把原因写进 tooltip', /池子统计读取失败：/.test(EXAM_SRC), true);

  // 行为验证：接口抛错时，历史区要给出错误 + 重试，而不是停在「加载中」
  const realApi = w.api;
  w.api = () => Promise.reject(new Error('模拟数据库不可用'));
  await w.loadHistory();
  await sleep(50);
  const histHtml = w.document.getElementById('historyList').innerHTML;
  check('接口失败后不再显示「加载中」', /加载中/.test(histHtml), false);
  check('接口失败后显示错误原因', /历史成绩加载失败/.test(histHtml), true);
  check('接口失败后提供重试按钮', /onclick="loadHistory\(\)">重试/.test(histHtml), true);
  w.api = realApi;

  console.log('\n--- 八、降级打开（其它页面占着旧连接时不卡死）---');
  check('openRaw 支持不带版本打开（不触发升级 → 不会被 blocked）',
    /function openRaw\(ver\)[\s\S]{0,260}?ver \? indexedDB\.open\(DB_NAME, ver\) : indexedDB\.open\(DB_NAME\)/.test(BACKEND_SRC), true);
  check('blocked 后降级打开当前版本',
    /if \(!e\.blocked\) throw e;[\s\S]{0,220}?const db = await openRaw\(\);/.test(BACKEND_SRC), true);
  check('降级标记暴露给页面', /window\.__dbDegraded = _dbDegraded/.test(BACKEND_SRC), true);
  check('缺 store 时读操作返回空（不抛错）',
    /async function dbAll\(store\)[\s\S]{0,160}?if \(!db\.objectStoreNames\.contains\(store\)\) return \[\];/.test(BACKEND_SRC), true);
  check('缺 store 时 dbGet 返回 undefined',
    /async function dbGet\(store, key\)[\s\S]{0,160}?if \(!db\.objectStoreNames\.contains\(store\)\) return undefined;/.test(BACKEND_SRC), true);
  check('缺 store 时写操作明确报错（不静默）',
    /async function dbPut\(store, val\)[\s\S]{0,220}?throw new Error\(`本地数据库缺少 \$\{store\}/.test(BACKEND_SRC), true);
  check('页面有降级提示条', /function showDbDegradedTip\(\)/.test(EXAM_SRC), true);
  check('CSS 有 .db-degraded-tip', /\.db-degraded-tip\s*\{/.test(CSS), true);

  // 行为：读一个不存在的 store 必须返回空数组，而不是抛错把整页拖垮
  const ghost = await w.dbAll('__not_exist__');
  check('dbAll 读不存在的 store 返回 []', ghost, []);

  console.log('\n--- 九、模拟考答对 → 退出抽题；「猜对了」→ 放回垫底 ---');
  // cn_0002 在收藏池里、状态是"做过且答对"（correct 层）。造一场模拟考也答对它。
  await put('exams', [{
    id: 99, mode: 'full', question_ids: ['cn_0002'], answers: { cn_0002: 'A' },
    total_count: 1, correct_count: 1, score: 2, duration_sec: 3600,
    status: 'submitted', started_at: '2026-10-26 10:00:00', submitted_at: '2026-10-26 10:50:00'
  }]);
  const g2 = await gen('favorites', 6);
  const ids2 = (g2.questions || []).map(q => q.id);
  check('模拟考答对的 cn_0002 退出抽题', ids2.includes('cn_0002'), false);
  check('其余题照常抽出', ids2.length, 6);

  // 标「猜对了」→ 放回垫底层
  const gs = await w.api('/api/mark/guessed/cn_0002', { method: 'POST' }).then(r => r.json());
  check('「猜对了」标记成功', gs.is_guessed, true);
  const g3 = await gen('favorites', 6);
  const ids3 = (g3.questions || []).map(q => q.id);
  check('标「猜对了」后重新可抽', ids3.includes('cn_0002'), true);
  check('放回后落在第二档（新题之后、错题之前）', ids3.indexOf('cn_0002'), ids3.length - 3);

  // 再点一次取消 → 又退出
  await w.api('/api/mark/guessed/cn_0002', { method: 'POST' }).then(r => r.json());
  const g4 = await gen('favorites', 6);
  check('取消「猜对了」后再次退出', (g4.questions || []).map(q => q.id).includes('cn_0002'), false);

  // 「猜对了」不能污染 7 天后重练池的统计
  await w.api('/api/mark/guessed/cn_0002', { method: 'POST' }).then(r => r.json());
  const poolG = await w.api('/api/exam/pool').then(r => r.json());
  check('guessed 单独计数', poolG.guessed, 1);
  check('guessed 不计入重练池已到期', poolG.redo_due, 1);   // 仍是最初那条 cn_0005

  console.log('\n--- 十、标记题并入「模拟考错题」池；做对后仍可抽 ---');
  // 此时 cn_0002 有 guessed 标记（第九节末），cn_0006 有 fixture 里的 redo 标记（5 天后到期）
  // 注意：用池子函数断言，不用「组卷结果」——池子不足时第三轮会从全库补题，结果带随机性
  let poolFn = await w.examWrongPoolQids(false);
  check('guessed 标记题进了模拟考错题池', poolFn.pending.includes('cn_0002'), true);
  check('已到期的「7 天后重练」进池', poolFn.pending.includes('cn_0005'), true);
  check('未到期的「7 天后重练」不进池（7 天就是 7 天）', poolFn.pending.includes('cn_0006'), false);

  let ex = await w.api('/api/exam/examwrong').then(r => r.json());
  // fixture 里 cn_0005 也有 redo 标记（已到期）→ 池子共 3 题
  check('API 可抽数 = 到期的重练 + guessed + 种子（cn_0005/0002 + os_0653）', ex.exam_wrong, 3);
  check('API 已掌握 0', ex.marked_mastered, 0);

  // 做对一次 → mastered：仍留在可抽池（2026-12-01 口径）
  await w.applyAnswer('cn_0002', 'cn', 'A', true, null, false);
  poolFn = await w.examWrongPoolQids(false);
  check('做对后仍可抽', poolFn.pending.includes('cn_0002'), true);
  check('做对后记入 mastered 统计', poolFn.mastered.includes('cn_0002'), true);
  check('其它标记题不受影响', poolFn.pending.includes('cn_0005'), true);

  ex = await w.api('/api/exam/examwrong').then(r => r.json());
  check('API 可抽数仍为 3（做对不移出，含种子）', ex.exam_wrong, 3);
  check('API 已掌握 1', ex.marked_mastered, 1);

  const poolM = await w.api('/api/exam/pool').then(r => r.json());
  check('pool：标记未掌握 2（未到期的重练不计；种子 os_0653 也是池成员）', poolM.marked_pending, 2);
  check('pool：标记已掌握 1', poolM.marked_mastered, 1);
  check('pool：池子可抽数（含种子 os_0653）', poolM.exam_pool_total, 3);

  // 再点一次「已掌握」按钮 → 记录删除、彻底移出池子
  await w.api('/api/mark/guessed/cn_0002', { method: 'POST' }).then(r => r.json());
  const poolR = await w.api('/api/exam/pool').then(r => r.json());
  check('手动移出后已掌握计数归零', poolR.marked_mastered, 0);

  console.log('\n--- 十一、模拟考错题：做对后仍可抽，做错清掉做对标记 ---');
  // 造一场模拟考，cn_0003 答错（正确答案 A，答 B）
  await put('exams', [{
    id: 100, mode: 'full', question_ids: ['cn_0003'], answers: { cn_0003: 'B' },
    total_count: 1, correct_count: 0, score: 0, duration_sec: 3600,
    status: 'submitted', started_at: '2026-10-29 10:00:00', submitted_at: '2026-10-29 10:50:00'
  }]);
  let p11 = await w.examWrongPoolQids(true);
  check('模拟考做错的 cn_0003 进池', p11.pending.includes('cn_0003'), true);
  const rec = await w.dbGet('redo', 'cn_0003');
  check('池子成员身份已持久化（kind=examwrong）', rec && rec.kind, 'examwrong');

  // 做对一次 → 仍可抽，mastered 只作统计
  await w.applyAnswer('cn_0003', 'cn', 'A', true, null, false);
  p11 = await w.examWrongPoolQids(false);
  check('做对后仍可抽', p11.pending.includes('cn_0003'), true);
  check('做对后记入 mastered 统计', p11.mastered.includes('cn_0003'), true);
  const rec2 = await w.dbGet('redo', 'cn_0003');
  check('记录未被删除（只是置 mastered）', !!(rec2 && rec2.mastered === 1), true);

  // 再做错 → 清掉 mastered 统计标记
  await w.applyAnswer('cn_0003', 'cn', 'B', false, null, false);
  p11 = await w.examWrongPoolQids(false);
  check('做错后重新变回可抽', p11.pending.includes('cn_0003'), true);
  check('做错后不再算 mastered', p11.mastered.includes('cn_0003'), false);

  console.log('\n--- 十二、刷题页大批量练：mode=examwrong / mode=wrong ---');
  // 刷题页的 examwrong 模式只出池内题（不限题量、不计时，与考试组卷互不影响）
  const poolNow = await w.examWrongPoolQids(false);
  const rEx = await w.api('/api/questions/cn?mode=examwrong&page=1&per_page=9999').then(r => r.json());
  const exIds = (rEx.questions || []).map(q => q.id);
  check('刷题 examwrong 只出池内题', exIds.every(id => poolNow.pending.includes(id)), true);
  // 池含跨科种子 os_0653，本页只取 cn 题库 → 只比对本科池成员数
  check('刷题 examwrong 数量与本科池成员一致', exIds.length, poolNow.pending.filter(id => id.startsWith('cn_')).length);

  // 跨科目入口：subject=all 只服务 examwrong（错题本「全部科目」按钮用它）
  const poolTrue = await w.examWrongPoolQids(true);
  const rAll = await w.api('/api/questions/all?mode=examwrong&page=1&per_page=9999').then(r => r.json());
  check('subject=all 返回跨科目池（数量与池一致）', (rAll.questions || []).length, poolTrue.pending.length);
  check('subject=all 的题都来自池内', (rAll.questions || []).every(q => poolTrue.pending.includes(q.id)), true);
  const rAllBad = await w.api('/api/questions/all?mode=sequential&page=1&per_page=9999').then(r => r.json());
  check('subject=all 拒绝非 examwrong 模式', !!rAllBad.error, true);

  // 错题池已并入不熟/不会：cn_0007 只有不熟标记、从未做错，也应出现在「错题模式」
  const rWrong = await w.api('/api/questions/cn?mode=wrong&page=1&per_page=9999').then(r => r.json());
  const wrongIds2 = (rWrong.questions || []).map(q => q.id);
  check('错题模式包含不熟标记题（不熟池已并入）', wrongIds2.includes('cn_0007'), true);

  console.log('\n--- 十三、前端接线：刷题页模式 + 考试页批量入口 ---');
  check('刷题页 SWITCHABLE_MODES 含 examwrong',
    /SWITCHABLE_MODES = \[[^\]]*'examwrong'/.test(QUIZ_SRC), true);
  check('刷题页 modeNames 有 examwrong', /'examwrong': '模拟考错题'/.test(QUIZ_SRC), true);
  check('backend /api/questions 有 examwrong 分支',
    /mode === 'examwrong'\) \{[\s\S]{0,160}?examWrongPoolQids/.test(BACKEND_SRC), true);
  check('考试页有「刷题式练」行', /id="bulkPracticeRow"/.test(EXAM_SRC), true);
  // 2026-12-07：冲刺题 cc_ 全量显示考点面板，四科仍保持「收藏 + 有考点分析」。
  // 2026-12-13：冲刺题不再常开——默认收起，点「考点分析」才看；四科收藏题维持默认展开。
  check('刷题页定义 hasKpOf（冲刺题全量 + 四科收藏）',
    /const hasKpOf = q => !!\(q && q\.kp_analysis && \(String\(q\.id \|\| ''\)\.startsWith\('cc_'\) \|\| q\.is_favorited\)\)/.test(QUIZ_SRC), true);
  check('刷题页定义 kpDefaultOf（冲刺题收起 / 四科收藏展开）',
    /const kpDefaultOf = q => \(String\(\(q && q\.id\) \|\| ''\)\.startsWith\('cc_'\) \? false : hasKpOf\(q\)\)/.test(QUIZ_SRC), true);
  check('考点分析在 7 处切题路径都按题重算（含试卷回顾取消疑惑后的重筛）',
    (QUIZ_SRC.match(/kpShown = kpDefaultOf\(/g) || []).length, 7);
  check('切题时不再把考点分析硬置为收起',
    /currentIndex[\s\S]{0,120}?kpShown = false/.test(QUIZ_SRC), false);

  check('题号面板在 examwrong 模式平铺（不按章节分组）',
    /MODE === 'exam_wrong' \|\| MODE === 'exam_review' \|\| MODE === 'examwrong'/.test(QUIZ_SRC), true);
  check('考试页生成按科目的刷题链接',
    /quiz\.html\?subject=\$\{k\}&mode=examwrong/.test(EXAM_SRC), true);

  console.log('\n--- 十四、套卷「加入错题池」的 7 天冷却 ---');
  // 6 道收藏题，其中 cn_0003 刚加入错题池（7 天冷却）
  await put('favorites', ['cn_0001', 'cn_0002', 'cn_0003', 'cn_0004', 'cn_0005', 'cn_0006']
    .map(id => ({ question_id: id, subject: 'cn', added_at: fmt(Date.now()) })));
  await put('redo', [{ question_id: 'cn_0003', subject: 'cn', kind: 'ztwrong', added_at: fmt(Date.now()), due_at: Date.now() + 7 * DAY }]);

  const gCool = await gen('favorites', 6);
  check('冷却期内收藏池组卷不含该题', (gCool.questions || []).map(q => q.id).includes('cn_0003'), false);
  check('其余收藏题照常抽出', (gCool.questions || []).length, 6);
  // 2026-11-27 用户要求：池子抽空、常规题也补不满时，才把冷却中的题算上。
  // 把题量提到 8（题库 9 道：cn 8 + 种子 os_0653，其中 cn_0009 是 excluded 缺陷题、cn_0003 冷却），
  // 常规候选 7 道 < 8 → 冷却题兜底进卷。
  const gDry = await gen('favorites', 8);
  check('抽空兜底：冷却题被算上', (gDry.questions || []).map(q => q.id).includes('cn_0003'), true);
  check('抽空兜底：组满请求题量', (gDry.questions || []).length, 8);
  // 兜底不得把「模拟考答对过」的题也放回来 —— 冷却放宽 ≠ 答对题回锅
  check('兜底仍排除缺陷题 cn_0009', (gDry.questions || []).map(q => q.id).includes('cn_0009'), false);

  // 到期后自动回到抽题（改成昨天到期）
  await put('redo', [{ question_id: 'cn_0003', subject: 'cn', kind: 'ztwrong', added_at: fmt(Date.now()), due_at: Date.now() - DAY }]);
  const gDue = await gen('favorites', 6);
  check('7 天到期后重新进入抽题', (gDue.questions || []).map(q => q.id).includes('cn_0003'), true);

  // 冷却题在「错题池」不受影响（专项重练随时可刷）
  await put('redo', [{ question_id: 'cn_0003', subject: 'cn', kind: 'ztwrong', added_at: fmt(Date.now()), due_at: Date.now() + 7 * DAY }]);
  const rw = await w.api('/api/questions/cn?mode=wrong&page=1&per_page=9999').then(r => r.json());
  check('冷却期内「错题」刷题仍含该题', (rw.questions || []).map(q => q.id).includes('cn_0003'), true);

  console.log('\n--- 十五、交卷答对后，试卷回顾仍带出标记 ---');
  // 放在最后：造 exam 记录会影响「模拟考答对过的题退出收藏池补足」的判定，
  // 不能插在第十四节之前。applyAnswer 就是交卷时逐题调用的函数。
  await w.api('/api/mark/dontknow/cn_0008', { method: 'POST' }).then(r => r.json());
  await w.applyAnswer('cn_0008', 'cn', 'A', true, null, false);
  const marksEnd = await w.api('/api/marks?kind=all').then(r => r.json());
  check('交卷答对后标记没被清除', marksEnd.marks.some(m => m.question_id === 'cn_0008'), true);
  check('但该标记已退出抽题池', (marksEnd.marks.find(m => m.question_id === 'cn_0008') || {}).active, false);
  await put('exams', [{
    id: 101, mode: 'full', question_ids: ['cn_0008'], answers: { cn_0008: 'A' },
    total_count: 1, correct_count: 1, score: 2, duration_sec: 3600,
    status: 'submitted', started_at: '2026-10-30 10:00:00', submitted_at: '2026-10-30 10:50:00'
  }]);
  const rev = await w.api('/api/questions/cn?mode=exam_review&exam_id=101&page=1&per_page=9999').then(r => r.json());
  const rq = (rev.questions || []).find(q => q.id === 'cn_0008');
  check('试卷回顾仍带出 is_dontknow（用户报的「不显示了」）', !!(rq && rq.is_dontknow), true);

  console.log('\n--- 十六、可组卷口径：缺陷题不进第 1 格，来源行写对账 ---');
  // cn_0009 是题库题号（正则能过）但进了 meta.excluded_ids（mock 里模拟真实数据的 ds_0633）：
  // 收藏总数要 +1，可组卷数不动、可组卷待抽也不动 —— 用户看到的第 1 格永远是"真抽得出的"。
  await put('favorites', [{ question_id: 'cn_0009', subject: 'cn', added_at: fmt(Date.now()) }]);
  const poolX = await w.api('/api/exam/pool').then(r => r.json());
  check('收藏总数含缺陷题', poolX.favorites_total, 7);
  check('可组卷不含缺陷题', poolX.favorites_drawable, 6);
  check('不可组卷 = 1', poolX.favorites_undrawable, 1);
  check('raw 待抽 +1（缺陷题从没做过）', poolX.favorites_fresh, 4);
  check('可组卷待抽不变（缺陷题抽不出，别显示成待抽）', poolX.favorites_drawable_fresh, 3);

  // 来源行对账：/api/favorites 只回能解析的 6 题，全量 7 题来自 _poolStats —— 两者差 = 组不进卷
  await w.loadPoolStats();          // 刷新统计缓存（真实页面在首屏就完成这一步）
  await w.onModeChange();           // 再渲染来源行
  const srcTxt = w.document.getElementById('sourceText').textContent;
  check('收藏来源行写「收藏 7 · 可组卷 6 · 可抽 N」对账', /收藏 7 题 · 可组卷 6 题 · 可抽 \d+ 题/.test(srcTxt), true);
  check('来源行点明差额原因（组不进卷）', /组不进卷/.test(srcTxt), true);

  console.log('\n--- 十七、收藏池「模拟考抽过 × 做对/做错」口径 ---');
  // 造一场模拟考：cn_0002（收藏·做过的对题）答对、cn_0003（收藏·未解决错题）答错。
  // 口径：抽过 2（对 1 / 错 1）；cn_0002 错题已了结 + 答对 → 排除；
  // cn_0003 错题未解决 → 答对也拦不住，仍在可抽池（splitTiers 错题优先）。
  await put('exams', [{
    id: 777, mode: 'full', question_ids: ['cn_0002', 'cn_0003'],
    right_ids: ['cn_0002'], wrong_ids: ['cn_0003'],
    answers: { cn_0002: 'A', cn_0003: 'B' }, total_count: 2, correct_count: 1,
    score: 2, duration_sec: 3600, status: 'submitted',
    started_at: '2026-11-27 10:00:00', submitted_at: '2026-11-27 10:50:00'
  }]);
  const poolSeen = await w.api('/api/exam/pool').then(r => r.json());
  check('模拟考抽过 2 题', poolSeen.favorites_exam_seen, 2);
  check('抽过且做对 1 题（cn_0002）', poolSeen.favorites_exam_seen_right, 1);
  check('抽过且做错 1 题（cn_0003）', poolSeen.favorites_exam_seen_wrong, 1);
  check('没抽过 = 可组卷 - 抽过', poolSeen.favorites_exam_unseen, poolSeen.favorites_drawable - 2);
  check('答对排除 1 题（cn_0002）', poolSeen.favorites_blocked, 1);
  check('可抽 = 可组卷 - 排除', poolSeen.favorites_available, poolSeen.favorites_drawable - 1);
  check('未解决错题答对了仍留在可抽池',
    poolSeen.favorites_available_wrongish >= 2, true);
  // 界面三处一致：第 1 格 / tooltip / 来源行都走 favorites_available
  w.renderPoolStats(poolSeen);
  check('第 1 格随排除数更新', w.document.getElementById('psFav').textContent, String(poolSeen.favorites_available));
  check('tooltip 写出抽过题数', /抽过 2 题/.test(w.document.getElementById('examPoolBar').title), true);
  check('tooltip 写出答对排除数', /排除 1 题/.test(w.document.getElementById('examPoolBar').title), true);

  dom.window.close();
  console.log(`\n结果: ${pass} / ${pass + fail}` + (fail ? `，${fail} 项失败` : '，全部通过'));
  process.exit(fail ? 1 : 0);
})();
