// 模拟考「仅模拟考错题」模式回归测试
//
// 需求：组卷选项里加一个池子，只抽**历次模拟考里做错的题**。
// 与「仅错题」的区别：错题本（wrong store）混了刷题/套卷/模拟考所有来源，
// 这个池子只认模拟考这一条线。
//
// 口径（本测试锁定）：
//   · 历史曾错即入池：同一题只要任意一场做错过就永久算错题，后来做对也不移出（2026-12-01 口径）
//   · 未作答也算错（与成绩单口径一致）
//   · 已废弃（abandoned）的会话不计入
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_exam_wrongpool.js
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
const BACKEND_SRC = fs.readFileSync(path.join(ROOT, 'pwa/js/backend.js'), 'utf8');

const FIXTURE = {
  subject: 'cn', title: '计算机网络', source: 'test',
  questions: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({
    id: 'cn_000' + n, number: n, content: '题干' + n,
    options: { A: '甲', B: '乙', C: '丙', D: '丁' }, answer: 'A', explanation: '',
    chapter: '第1章 概述', section: '1.1 概念'
  }))
};

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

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

  // 三场模拟考：
  //   e1 (10/20)：cn_0001 答错(B)、cn_0002 答对(A)、cn_0003 未作答
  //   e2 (10/25)：cn_0001 答对(A)   ← 做对了也不算移出，历史曾错仍在池
  //   e3 (10/26)：cn_0004 答错(C)
  //   e4 (abandoned)：cn_0005 答错 → 不该计入
  //   e5 (10/28)：cn_0004 再错一次 → 用于题号角标的「做错 2 次」分级
  const mkExam = (id, sub, answers, qids, status) => ({
    id, mode: 'full', question_ids: qids, answers,
    total_count: qids.length, correct_count: 0, score: 0, duration_sec: 3600,
    status: status || 'submitted', started_at: sub, submitted_at: sub
  });
  await put('exams', [
    mkExam(1, '2026-10-20 10:00:00', { cn_0001: 'B', cn_0002: 'A' }, ['cn_0001', 'cn_0002', 'cn_0003']),
    mkExam(2, '2026-10-25 10:00:00', { cn_0001: 'A' }, ['cn_0001']),
    mkExam(3, '2026-10-26 10:00:00', { cn_0004: 'C' }, ['cn_0004']),
    mkExam(4, '2026-10-27 10:00:00', { cn_0005: 'B' }, ['cn_0005'], 'abandoned'),
    mkExam(5, '2026-10-28 10:00:00', { cn_0004: 'D' }, ['cn_0004'])
  ]);

  console.log('--- 一、池子口径 ---');
  // 首屏统计（pool）不碰题库：老会话没有 wrong_ids 时数字为 0（性能取舍）
  const pool0 = await w.api('/api/exam/pool').then(r => r.json());
  check('首屏 pool 不触发题库（老会话暂算 0）', pool0.exam_wrong, 0);

  // 补算接口才遍历题库，返回准确结果
  const calc = await w.api('/api/exam/examwrong').then(r => r.json());
  // 2026-12-03 起 os_0653（FAT 表容量题）作为手动种子永久进池，故总数 +1、os=1
  check('补算后：模拟考错题 4 题（cn 3 题 + 种子 os_0653）', calc.exam_wrong, 4);
  check('分科统计：网络 3', calc.exam_wrong_by_subject.cn, 3);
  check('种子题计入 os 科', [calc.exam_wrong_by_subject.ds, calc.exam_wrong_by_subject.co, calc.exam_wrong_by_subject.os], [0, 0, 1]);

  // 补算会把 wrong_ids 写回会话，之后 pool 直接命中
  const pool1 = await w.api('/api/exam/pool').then(r => r.json());
  check('写回后 pool 也能拿到准确数字', pool1.exam_wrong, 3);

  console.log('\n--- 二、组卷只抽模拟考错题 ---');
  const g = await w.api('/api/exam/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'examwrong', count: 5 })
  }).then(r => r.json());
  check('组卷成功', !!g.exam_id, true);
  const ids = (g.questions || []).map(q => q.id);
  check('前 3 题 = 池内三题', ids.slice(0, 3).sort(), ['cn_0001', 'cn_0003', 'cn_0004']);
  check('池子不够时从全题库补足到 5', ids.length, 5);
  check('后做对的 cn_0001 仍在池内（历史曾错）', ids.slice(0, 3).includes('cn_0001'), true);
  check('已废弃会话的 cn_0005 不在池内', ids.slice(0, 3).includes('cn_0005'), false);
  check('从没做错、只答对过的 cn_0002 不在池内', ids.slice(0, 3).includes('cn_0002'), false);
  check('组卷结果不含答案', (g.questions || []).every(q => q.answer === undefined), true);

  // 用户报障入口：quiz.html?subject=os&mode=examwrong 走 /api/questions/<sub>?mode=examwrong
  // 曾错后做对的题必须在这里可见（这是它和「最后一场仍错」口径的唯一差别）
  const rQuiz = await w.api('/api/questions/cn?mode=examwrong&page=1&per_page=9999').then(r => r.json());
  const quizIds = (rQuiz.questions || []).map(q => q.id);
  check('刷题页 examwrong 含曾错后做对的 cn_0001', quizIds.includes('cn_0001'), true);
  check('刷题页 examwrong 不含从没做错的 cn_0002', quizIds.includes('cn_0002'), false);
  check('刷题页 examwrong 数量 = 池内 3 题', quizIds.length, 3);

  const qMap = Object.fromEntries((rQuiz.questions || []).map(q => [q.id, q]));
  check('曾错后做对：exam_last_correct=true', qMap.cn_0001.exam_last_correct, true);
  check('曾错后做对：仍计 1 次模拟考做错', qMap.cn_0001.exam_wrong_count, 1);
  check('最近一次仍未作答：exam_last_correct=false', qMap.cn_0003.exam_last_correct, false);
  check('未作答也计 1 次模拟考做错', qMap.cn_0003.exam_wrong_count, 1);
  check('跨两场做错累计 2 次', qMap.cn_0004.exam_wrong_count, 2);
  check('最近一次做错：exam_last_correct=false', qMap.cn_0004.exam_last_correct, false);

  console.log('\n--- 三、错题池（含不熟/标记）与模拟考错题池的关系 ---');
  // 错题本里有 cn_0001（刷题来源错），它进错题池但不进模拟考错题池
  await put('wrong', [{ question_id: 'cn_0001', subject: 'cn', wrong_count: 2, is_resolved: 0, last_wrong_at: '2026-10-19 09:00:00' }]);
  const pool2 = await w.api('/api/exam/pool').then(r => r.json());
  check('错题本有 1 题，模拟考错题仍是 3 题', pool2.exam_wrong, 3);
  const gw = await w.api('/api/exam/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'wrong', count: 5 })
  }).then(r => r.json());
  check('「仅错题」模式能抽到 cn_0001（错题本来源）', (gw.questions || []).map(q => q.id).includes('cn_0001'), true);

  console.log('\n--- 四、前端接线 ---');
  const sel = w.document.getElementById('examMode');
  const opt = [...sel.options].find(o => o.value === 'examwrong');
  check('下拉有 examwrong 选项', !!opt, true);
  check('选项文案（含手动标记 + 做对仍可抽）', opt ? opt.textContent.trim() : '', '仅模拟考错题（含手动标记 · 做对后仍可抽）');
  check('「仅错题」文案标注了合并后的来源范围',
    /仅错题（含不熟\/不会 · 全部来源）/.test(sel.innerHTML), true);
  check('不熟池入口已从考试模式移除', /<option value="unfamiliar"/.test(EXAM_SRC), false);
  check('MODE_NAMES 有 examwrong', /examwrong: '仅模拟考错题'/.test(EXAM_SRC), true);
  check('getExamTitle 有对应标题', /if \(mode === 'examwrong'\) return '模拟考错题考试';/.test(EXAM_SRC), true);
  check('空池有引导文案', /模拟考做错过的题会自动进来；试卷回顾里点「7 天后重练」「猜对了」也会加进来/.test(EXAM_SRC), true);
  check('组卷前提示口径（含做对仍可抽）', /模拟考做错过的题 \+ 手动标记题 · 做对后仍留在池子里/.test(EXAM_SRC), true);

  console.log('\n--- 五、源码口径 ---');
  check('池子成员身份持久化（kind=examwrong）', /kind: 'examwrong'/.test(BACKEND_SRC), true);
  check('池子 = 动态错题 ∪ 持久标记', /async function examWrongPoolQids/.test(BACKEND_SRC), true);
  check('做错会清掉 mastered（重新可抽）', /rdWrong\.mastered = 0/.test(BACKEND_SRC), true);
  check('backend 有 examWrongQids', /async function examWrongQids\(calc\)/.test(BACKEND_SRC), true);
  check('只取已交卷会话', /filter\(e => e\.status === 'submitted'\)/.test(BACKEND_SRC), true);
  check('历史曾错即入池（everWrong 并集）', /for \(const qid of e\.wrong_ids\) everWrong\.add\(qid\);/.test(BACKEND_SRC), true);
  check('未作答算错（!ua）', /if \(!ua \|\| ua !== q\.answer\) ids\.push\(qid\);/.test(BACKEND_SRC), true);
  check('交卷时固化 wrong_ids（避免事后遍历题库）',
    /exam\.wrong_ids = details\.filter\(d => !d\.is_correct\)\.map\(d => d\.id\);/.test(BACKEND_SRC), true);
  check('首屏 pool 传 calc=false（不碰题库）',
    /examWrongQids\(false\)/.test(BACKEND_SRC), true);
  check('后台补算接口存在', /action === 'examwrong'/.test(BACKEND_SRC), true);
  check('组卷 isSpecial 含 examwrong',
    /const isSpecial = mode === 'favorites' \|\| mode === 'wrong' \|\| mode === 'unfamiliar' \|\| mode === 'examwrong';/.test(BACKEND_SRC), true);

  console.log('\n--- 六、错题本里的「模拟考错题专项」 ---');
  const WRONG_SRC = fs.readFileSync(path.join(ROOT, 'pwa/wrong.html'), 'utf8');
  const CSS_SRC = fs.readFileSync(path.join(ROOT, 'pwa/css/style.css'), 'utf8');
  check('错题本有专项卡片', /id="examWrongSpecial"/.test(WRONG_SRC), true);
  check('专项卡片有计数位与链接位',
    /id="examWrongMeta"/.test(WRONG_SRC) && /id="examWrongLinks"/.test(WRONG_SRC), true);
  check('页面初始化会拉专项数据', /loadExamWrongSpecial\(\);/.test(WRONG_SRC), true);
  check('专项样式已定义', /\.special-pool\s*\{/.test(CSS_SRC), true);

  // 行为：给定池子数据，专项区要渲染出按科目的刷题链接
  {
    const fnSrc = WRONG_SRC.match(/async function loadExamWrongSpecial\(\)[\s\S]*?\n    \}/)[0];
    const d2 = new JSDOM(
      '<div class="special-pool"><span id="examWrongMeta"></span><div id="examWrongLinks"></div></div>',
      { runScripts: 'outside-only' }
    );
    const w2 = d2.window;
    w2.eval(
      'const api = () => Promise.resolve({ json: async () => ({ exam_wrong: 7, exam_wrong_by_subject: { os: 4, co: 3 }, marked_mastered: 2 }) });\n' +
      'const loadRemovedPool = async () => {};  // 已移除入口：本测试只验证专项链接渲染\n' +
      fnSrc + '\nwindow.loadExamWrongSpecial = loadExamWrongSpecial;'
    );
    await w2.loadExamWrongSpecial();
    const meta = w2.document.getElementById('examWrongMeta');
    const links = w2.document.getElementById('examWrongLinks');
    check('专项显示可抽题数', /可抽 7 题/.test(meta.textContent), true);
    check('专项显示做对过数（仍可抽）', /其中做对过 2（仍可抽）/.test(meta.textContent), true);
    // 入口：全部科目（主）+ 分科目（次）
    const anchors = [...links.querySelectorAll('a')];
    check('入口数 = 全部科目 1 + 分科目 2', anchors.length, 3);
    check('第一个是「全部科目」主入口',
      anchors[0].getAttribute('href'), 'quiz.html?subject=all&mode=examwrong');
    check('主入口有 is-primary 样式', anchors[0].classList.contains('is-primary'), true);
    check('分科目入口 href 正确',
      anchors.slice(1).map(a => a.getAttribute('href')).sort(),
      ['quiz.html?subject=co&mode=examwrong', 'quiz.html?subject=os&mode=examwrong']);
    d2.window.close();
  }

  dom.window.close();
  console.log(`\n结果: ${pass} / ${pass + fail}` + (fail ? `，${fail} 项失败` : '，全部通过'));
  process.exit(fail ? 1 : 0);
})();
