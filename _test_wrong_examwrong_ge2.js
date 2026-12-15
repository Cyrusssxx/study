// 错题本「模拟考错≥2次」筛选回归测试
//
// 需求：错题本页加筛选，只显示历次模拟考做错 2 次及以上的题。
// 口径（用户拍板）：统一用 exam_wrong_count（模拟考做错次数，未作答也算错，
//   与 examwrong 题号角标 ×N 一致），不是 wrong_count（全局累计错次）。
// 落点：只在错题本页（wrong.html），不动刷题页。
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_wrong_examwrong_ge2.js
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
const WRONG_SRC = fs.readFileSync(path.join(ROOT, 'pwa/wrong.html'), 'utf8');
const BACKEND_SRC = fs.readFileSync(path.join(ROOT, 'pwa/js/backend.js'), 'utf8');

const FIXTURE = {
  subject: 'cn', title: '计算机网络', source: 'test',
  questions: [1, 2, 3, 4].map(n => ({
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
  let html = WRONG_SRC.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
    const p = path.join(ROOT, 'pwa', src);
    return fs.existsSync(p) ? '<script>' + fs.readFileSync(p, 'utf8') + '</script>' : m;
  });

  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://x.test/wrong.html',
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

  // 四道题都进了错题本（wrong store，全局累计错次各异）
  await put('wrong', [1, 2, 3, 4].map(n => ({
    question_id: 'cn_000' + n, subject: 'cn', wrong_count: n,
    is_resolved: 0, last_wrong_at: `2026-10-2${n} 09:00:00`
  })));

  // 模拟考错次：
  //   cn_0001 → 2 次（e1 错、e2 错）
  //   cn_0002 → 1 次（e1 错、e2 对）
  //   cn_0003 → 2 次（e1 未作答、e2 未作答，都算错）
  //   cn_0004 → 0 次（只在错题本，从没进模拟考）
  const mkExam = (id, sub, wrongIds, qids) => ({
    id, mode: 'full', question_ids: qids, answers: {},
    wrong_ids: wrongIds,   // 交卷时固化的做错题号（examWrongHistoryStats 只读它）
    total_count: qids.length, correct_count: qids.length - wrongIds.length,
    score: 0, duration_sec: 3600,
    status: 'submitted', started_at: sub, submitted_at: sub
  });
  await put('exams', [
    mkExam(1, '2026-10-20 10:00:00', ['cn_0001', 'cn_0003'], ['cn_0001', 'cn_0002', 'cn_0003']),
    mkExam(2, '2026-10-25 10:00:00', ['cn_0001', 'cn_0002', 'cn_0003'], ['cn_0001', 'cn_0002', 'cn_0003'])
  ]);

  console.log('--- 一、后端 /api/wrong 模拟考错次 ---');
  const all = await w.api('/api/wrong').then(r => r.json());
  check('不带参数：4 道错题全返回', all.wrong_questions.length, 4);
  // 按需优化：不筛选时不读 exams → exam_wrong_count 恒为 0（避免普通列表多一次全表扫描）
  check('不带参数时 exam_wrong_count 恒为 0（未读 exams）',
    all.wrong_questions.every(q => (q.exam_wrong_count || 0) === 0), true);

  const ge2 = await w.api('/api/wrong?min_exam_wrong=2').then(r => r.json());
  const gmap = Object.fromEntries(ge2.wrong_questions.map(q => [q.id, q]));
  check('筛选结果附带 exam_wrong_count', gmap.cn_0001.exam_wrong_count, 2);
  check('未作答两次的题也计 2 次', gmap.cn_0003.exam_wrong_count, 2);
  check('min_exam_wrong=2：只留 2 道', ge2.wrong_questions.length, 2);
  check('筛出的是 cn_0001 / cn_0003',
    ge2.wrong_questions.map(q => q.id).sort(), ['cn_0001', 'cn_0003']);
  check('未作答两次的题也命中（口径同角标）',
    ge2.wrong_questions.map(q => q.id).includes('cn_0003'), true);

  const ge3 = await w.api('/api/wrong?min_exam_wrong=3').then(r => r.json());
  check('min_exam_wrong=3：无题命中', ge3.wrong_questions.length, 0);

  // 与科目/真题筛选组合
  const combo = await w.api('/api/wrong?min_exam_wrong=2&subject=cn').then(r => r.json());
  check('组合科目筛选仍生效', combo.wrong_questions.length, 2);
  const combo2 = await w.api('/api/wrong?min_exam_wrong=2&subject=os').then(r => r.json());
  check('科目不匹配时筛掉', combo2.wrong_questions.length, 0);

  console.log('\n--- 二、前端接线（源码断言）---');
  check('筛选栏有复选框', /id="examWrongGe2"/.test(WRONG_SRC), true);
  check('复选框文案含口径提示', /模拟考错≥2次/.test(WRONG_SRC), true);
  check('复选框 onchange 触发重加载',
    /id="examWrongGe2" onchange="loadWrongQuestions\(\)"/.test(WRONG_SRC), true);
  check('loadWrongQuestions 传 min_exam_wrong=2',
    /if \(examWrongGe2\) params\.set\('min_exam_wrong', '2'\);/.test(WRONG_SRC), true);
  check('导出复用同一筛选参数', (WRONG_SRC.match(/min_exam_wrong', '2'/g) || []).length >= 2, true);
  check('状态持久化含 examWrongGe2', /examWrongGe2: document\.getElementById\('examWrongGe2'\)\.checked/.test(WRONG_SRC), true);
  check('恢复状态设 examWrongGe2', /setCk\('examWrongGe2', ps\.examWrongGe2\)/.test(WRONG_SRC), true);
  check('筛选变化时导出缓存失效', /_exportCache = null;   \/\/ 筛选条件可能变化/.test(WRONG_SRC), true);
  check('列表显示模拟考错次角标', /模拟考错 \$\{q\.exam_wrong_count\} 次/.test(WRONG_SRC), true);
  check('角标只在开启筛选时显示',
    /examWrongGe2'\)\.checked && q\.exam_wrong_count >= 2/.test(WRONG_SRC), true);

  console.log('\n--- 三、后端源码口径 ---');
  check('/api/wrong 读 min_exam_wrong 参数', /parseInt\(p\.get\('min_exam_wrong'\)/.test(BACKEND_SRC), true);
  check('按需调 examWrongHistoryStats',
    /minExamWrong \? await examWrongHistoryStats\(\) : null/.test(BACKEND_SRC), true);
  check('按 exam_wrong_count 过滤',
    /if \(minExamWrong && examWrongCount < minExamWrong\) continue;/.test(BACKEND_SRC), true);
  check('结果附带 exam_wrong_count', /exam_wrong_count: examWrongCount/.test(BACKEND_SRC), true);

  // 前端行为：勾选复选框后点击筛选，验证发往后端的 URL 含 min_exam_wrong=2
  {
    const cb = w.document.getElementById('examWrongGe2');
    cb.checked = true;
    const urls = [];
    const origApi = w.api;
    w.api = async (u) => { urls.push(String(u)); return origApi(u); };
    await w.loadWrongQuestions();
    check('勾选后请求带 min_exam_wrong=2', urls.some(u => u.includes('min_exam_wrong=2')), true);
    const listHtml = w.document.getElementById('wrongList').innerHTML;
    check('列表仅渲染 2 题', (listHtml.match(/class="list-item list-item-link/g) || []).length, 2);
    check('列表显示模拟考错次角标', /模拟考错 2 次/.test(listHtml), true);
    w.api = origApi;
    cb.checked = false;
  }

  dom.window.close();
  console.log(`\n结果: ${pass} / ${pass + fail}` + (fail ? `，${fail} 项失败` : '，全部通过'));
  process.exit(fail ? 1 : 0);
})();
