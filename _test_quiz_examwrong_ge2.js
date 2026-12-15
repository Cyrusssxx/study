// 刷题页练习设置「模拟考错≥2次」模式回归测试
//
// 需求：练习设置弹窗的模式列表加「模拟考错≥2次」，与错题本筛选同口径：
//   exam_wrong_count（历次模拟考做错次数，未作答也算错）>= 2。
// 落点：quiz.html 前端模式按钮 + backend.js questions 路由 examwrong_ge2。
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_quiz_examwrong_ge2.js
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
const QUIZ_SRC = fs.readFileSync(path.join(ROOT, 'pwa/quiz.html'), 'utf8');
const BACKEND_SRC = fs.readFileSync(path.join(ROOT, 'pwa/js/backend.js'), 'utf8');
const EXAM_SRC = fs.readFileSync(path.join(ROOT, 'pwa/exam.html'), 'utf8');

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
  // 用 exam.html 作宿主，只为拿到 backend.js 的 window.api（同一份 backend 源码）
  const idb = new IDBFactory();
  let html = EXAM_SRC.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
    const p = path.join(ROOT, 'pwa', src);
    return fs.existsSync(p) ? '<script>' + fs.readFileSync(p, 'utf8') + '</script>' : m;
  });
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true,
    url: 'https://x.test/exam.html',
    beforeParse(w) {
      w.indexedDB = idb; w.IDBKeyRange = IDBKeyRange;
      w.alert = () => { }; w.confirm = () => true; w.scrollTo = () => { };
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

  // 模拟考错次：0001→2, 0002→1, 0003→2(未作答), 0004→0
  const mkExam = (id, sub, wrongIds, qids) => ({
    id, mode: 'full', question_ids: qids, answers: {}, wrong_ids: wrongIds,
    total_count: qids.length, correct_count: qids.length - wrongIds.length,
    score: 0, duration_sec: 3600, status: 'submitted', started_at: sub, submitted_at: sub
  });
  await put('exams', [
    mkExam(1, '2026-10-20 10:00:00', ['cn_0001', 'cn_0003'], ['cn_0001', 'cn_0002', 'cn_0003']),
    mkExam(2, '2026-10-25 10:00:00', ['cn_0001', 'cn_0002', 'cn_0003'], ['cn_0001', 'cn_0002', 'cn_0003'])
  ]);

  console.log('--- 一、后端 questions 路由 examwrong_ge2 ---');
  const ge2 = await w.api('/api/questions/cn?mode=examwrong_ge2&page=1&per_page=9999').then(r => r.json());
  check('错≥2次：只出 0001/0003 两题', ge2.questions.map(q => q.id).sort(), ['cn_0001', 'cn_0003']);
  check('错≥2次：结果带 exam_wrong_count=2',
    ge2.questions.every(q => q.exam_wrong_count === 2), true);
  check('错≥2次：total 与题目数一致', ge2.total, 2);

  const all = await w.api('/api/questions/cn?mode=examwrong&page=1&per_page=9999').then(r => r.json());
  check('普通 examwrong 仍出全部曾错题（含只错1次的0002）',
    all.questions.map(q => q.id).sort(), ['cn_0001', 'cn_0002', 'cn_0003']);

  // 跨科目入口
  const cross = await w.api('/api/questions/all?mode=examwrong_ge2&page=1&per_page=9999').then(r => r.json());
  check('跨科目 all 放行 examwrong_ge2', Array.isArray(cross.questions), true);
  check('跨科目错≥2次筛出两题', cross.questions.map(q => q.id).sort(), ['cn_0001', 'cn_0003']);

  console.log('\n--- 二、前端模式按钮接线（源码断言）---');
  check('模式名含模拟考错≥2次', /'examwrong_ge2': '模拟考错≥2次'/.test(QUIZ_SRC), true);
  check('加入可切换模式列表', /SWITCHABLE_MODES = \[[^\]]*'examwrong_ge2'/s.test(QUIZ_SRC), true);
  check('统一判定函数覆盖两种模式',
    /isExamwrongMode = \(\) => MODE === 'examwrong' \|\| MODE === 'examwrong_ge2'/.test(QUIZ_SRC), true);
  check('章节树按当前模式请求', /mode=\$\{encodeURIComponent\(MODE\)\}&page=1/.test(QUIZ_SRC), true);
  check('空态文案区分错≥2次', /没有模拟考错≥2次的题/.test(QUIZ_SRC), true);
  check('题号面板 label 区分错≥2次', /MODE === 'examwrong_ge2' \? '模拟考错≥2次'/.test(QUIZ_SRC), true);
  check('角标复用统一判定', (QUIZ_SRC.match(/isExamwrongMode\(\)/g) || []).length >= 5, true);

  console.log('\n--- 三、后端源码口径 ---');
  check('questions 路由识别 examwrong_ge2',
    /mode === 'examwrong' \|\| mode === 'examwrong_ge2'/.test(BACKEND_SRC), true);
  check('跨科目放行错≥2次',
    /isAll && mode !== 'examwrong' && mode !== 'examwrong_ge2'/.test(BACKEND_SRC), true);
  check('按 exam_wrong_count<2 收窄', /if \(cnt < 2\) set\.delete\(id\);/.test(BACKEND_SRC), true);
  check('角标数据复用不重复扫', /if \(!examStats && mode === 'examwrong'\)/.test(BACKEND_SRC), true);

  dom.window.close();
  console.log(`\n结果: ${pass} / ${pass + fail}` + (fail ? `，${fail} 项失败` : '，全部通过'));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
