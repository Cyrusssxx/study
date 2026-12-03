// 模拟考错题池「手动移除 / 恢复」回归测试（2026-12-01）
//
// 口径（本测试锁定）：
//   · 移除 = 写入 localStorage 排除名单，永久不进模拟考错题池（历史曾错也压住）
//   · 两处消费统一过滤：examWrongPoolQids（刷题页 + 组卷）、/api/exam/pool 统计
//   · 恢复 = 从排除名单删除，重新可抽
//   · 只影响模拟考错题池；普通错题本 / 收藏 / exams 成绩单不动
//   · 排除名单进备份（collectLocalStorage 自动收集），换设备不丢
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_examwrong_remove.js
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
const QUIZ_SRC = fs.readFileSync(path.join(ROOT, 'pwa/quiz.html'), 'utf8');
const WRONG_SRC = fs.readFileSync(path.join(ROOT, 'pwa/wrong.html'), 'utf8');
const FIXTURE = {
  subject: 'cn', title: '计算机网络', source: 'test',
  questions: [1, 2, 3, 4].map(n => ({
    id: 'cn_000' + n, number: n, content: '题干' + n,
    options: { A: '甲', B: '乙', C: '丙', D: '丁' }, answer: 'A', explanation: '',
    chapter: '第1章 概述', section: '1.1 概念'
  }))
};
// 2026-12-03 起 os_0653 是模拟考错题池种子，fixture 需有对应题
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

(async () => {
  const idb = new IDBFactory();
  let html = fs.readFileSync(path.join(ROOT, 'pwa/exam.html'), 'utf8')
    .replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
      const p = path.join(ROOT, 'pwa', src);
      return fs.existsSync(p) ? '<script>' + fs.readFileSync(p, 'utf8') + '</script>' : m;
    });
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://x.test/exam.html',
    beforeParse(w) {
      w.indexedDB = idb; w.IDBKeyRange = IDBKeyRange;
      w.alert = () => { }; w.confirm = () => true; w.scrollTo = () => { };
      w.fetch = async (url) => {
        const u = String(url); let obj;
        if (/data\/cn\.json/.test(u)) obj = JSON.parse(JSON.stringify(FIXTURE));
        else if (/data\/os\.json/.test(u)) obj = JSON.parse(JSON.stringify(OS_FIXTURE));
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
  const mkExam = (id, sub, answers, qids) => ({
    id, mode: 'full', question_ids: qids, answers, wrong_ids: qids.filter(q => answers[q] !== 'A'),
    total_count: qids.length, correct_count: 0, score: 0, duration_sec: 3600,
    status: 'submitted', started_at: sub, submitted_at: sub
  });
  await put('exams', [
    mkExam(1, '2026-10-20 10:00:00', { cn_0001: 'B', cn_0002: 'B' }, ['cn_0001', 'cn_0002']),
    mkExam(2, '2026-11-12 10:00:00', { cn_0001: 'A' }, ['cn_0001'])  // cn_0001 后来做对
  ]);
  // 普通错题本 + 收藏：移除不应影响它们
  await put('wrong', [{ question_id: 'cn_0003', subject: 'cn', wrong_count: 1, last_wrong_at: '2026-10-20 10:00:00', is_resolved: 0, correct_streak: 0 }]);
  await put('favorites', [{ question_id: 'cn_0004', subject: 'cn', added_at: '2026-10-20 10:00:00' }]);

  console.log('--- 一、基线：历史曾错全进池 ---');
  let pool = await w.examWrongPoolQids(false);
  check('池内 3 题（曾错 + 后来做对 + 种子）', pool.pending.slice().sort(), ['cn_0001', 'cn_0002', 'os_0653']);
  let stats = await w.api('/api/exam/pool').then(r => r.json());
  check('pool 统计可抽 3（含种子）', stats.exam_pool_total, 3);

  console.log('--- 二、移除：cn_0001 从池永久排除 ---');
  const rm = await w.api('/api/examwrong/remove/cn_0001', {method: 'POST'}).then(r => r.json());
  check('API 返回已移除', [rm.question_id, rm.removed, rm.total], ['cn_0001', true, 1]);
  check('localStorage 写入排除名单', JSON.parse(w.localStorage.getItem('examwrong_removed_v1')), ['cn_0001']);
  pool = await w.examWrongPoolQids(false);
  check('池内剩 cn_0002 + 种子（曾错做对的题被排除）', pool.pending.slice().sort(), ['cn_0002', 'os_0653']);
  stats = await w.api('/api/exam/pool').then(r => r.json());
  check('pool 统计同步降到 2（含种子）', stats.exam_pool_total, 2);
  check('exam_wrong 统计也降到 1', stats.exam_wrong, 1);
  const examStats = await w.api('/api/exam/examwrong').then(r => r.json());
  check('后台补算也降到 2（含种子）', examStats.exam_wrong, 2);
  const quizList = await w.api('/api/questions/cn?mode=examwrong&page=1&per_page=9999').then(r => r.json());
  check('刷题页只出 cn_0002', quizList.questions.map(q => q.id), ['cn_0002']);
  // 其它池不受影响
  check('普通错题本仍有 cn_0003', (await w.dbAll('wrong')).some(r => r.question_id === 'cn_0003'), true);
  check('收藏仍有 cn_0004', (await w.dbAll('favorites')).some(r => r.question_id === 'cn_0004'), true);
  check('成绩单 wrong_ids 未改', (await w.dbAll('exams'))[0].wrong_ids, ['cn_0001', 'cn_0002']);

  console.log('--- 三、备份带走排除名单 ---');
  const backup = await w.api('/api/backup/export').then(r => r.json());
  check('备份 local 含排除名单', JSON.parse(backup.local.examwrong_removed_v1), ['cn_0001']);

  console.log('--- 四、列表与恢复 ---');
  const listed = await w.api('/api/examwrong/removed').then(r => r.json());
  check('已移除列表返回 cn_0001', listed.removed, ['cn_0001']);
  const rs = await w.api('/api/examwrong/restore/cn_0001', {method: 'POST'}).then(r => r.json());
  check('API 返回已恢复', [rs.question_id, rs.removed, rs.total], ['cn_0001', false, 0]);
  pool = await w.examWrongPoolQids(false);
  check('池内恢复 3 题（含种子）', pool.pending.slice().sort(), ['cn_0001', 'cn_0002', 'os_0653']);
  stats = await w.api('/api/exam/pool').then(r => r.json());
  check('pool 统计回到 3（含种子）', stats.exam_pool_total, 3);

  console.log('--- 五、源码口径守卫 ---');
  check('排除名单用 localStorage（备份自动带走）', /EXAM_REMOVED_KEY = 'examwrong_removed_v1'/.test(BACKEND_SRC), true);
  check('不改 DB_VER', /const DB_VER = 4;/.test(BACKEND_SRC), true);
  check('examWrongPoolQids 消费点过滤', /for \(const qid of dynamic\) if \(!removed\.has\(qid\)\) pending\.add\(qid\);/.test(BACKEND_SRC), true);
  check('统计消费点过滤', /examWrongIds = examWrongIds\.filter\(qid => !removedIds\.has\(qid\)\);/.test(BACKEND_SRC), true);
  check('刷题页只在 examwrong 模式显示移除按钮', /MODE === 'examwrong' \? `<button class="mark-btn mark-remove" onclick="removeFromExamwrong/.test(QUIZ_SRC), true);
  check('移除有二次确认', (QUIZ_SRC.match(/confirm\(/g) || []).length >= 3 && /removeFromExamwrong[\s\S]{0,800}confirm\([\s\S]{0,600}confirm\(/.test(QUIZ_SRC), true);
  check('错题本有恢复入口', /removedPoolBox/.test(WRONG_SRC) && /restoreExamwrong/.test(WRONG_SRC), true);

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
