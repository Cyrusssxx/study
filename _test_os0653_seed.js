// os_0653（FAT 表容量题）入池回归：2026-12-03 用户要求
//   · 进刷题池：题库 os.json 新增 os_0653，答案 D
//   · 进模拟考错题池：backend 种子回填 redo(kind='examwrong', due_at=0)
//   · 幂等：已移除名单里的题不回填；移除后可用 wrong.html 恢复路径重新进池
// 用法：NODE_PATH=<workspace>/node_modules node _test_os0653_seed.js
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
const OS = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/os.json'), 'utf8'));

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  console.log('--- 一、题库字段 ---');
  const q = OS.questions.find(x => x.id === 'os_0653');
  check('题库有 os_0653', !!q, true);
  check('number 连续 653', q && q.number, 653);
  check('答案是 D', q && q.answer, 'D');
  check('D 选项 = 4TB，4MB', q && q.options.D, '4TB，4MB');
  check('归 OS 第4章物理结构', q && [q.chapter, q.section, q.subsection], ['第4章 文件管理', '4.2 目录与文件', '4.2.6 文件的物理结构']);
  check('题号唯一', OS.questions.filter(x => x.number === 653).length, 1);
  check('number 全连续', OS.questions.every((x, i) => x.number === i + 1), true);
  check('total 字段同步', OS.total, OS.questions.length);
  check('解析含 30 位块号与 4TB/4MB 推导',
    /30位表示块号/.test(q.explanation) && /4TB/.test(q.explanation) && /4MB/.test(q.explanation), true);

  console.log('\n--- 二、后端种子口径 ---');
  check('种子常量登记 os_0653', /const EXAMWRONG_SEED_QIDS = \['os_0653'\];/.test(BACKEND_SRC), true);
  check('种子并入回填集合', /for \(const qid of \[\.\.\.dynamic, \.\.\.seedQids\]\)/.test(BACKEND_SRC), true);
  check('种子过滤手动移除名单', /EXAMWRONG_SEED_QIDS\.filter\(qid => !removed\.has\(qid\)\)/.test(BACKEND_SRC), true);
  check('种子回填为 kind=examwrong', /kind: 'examwrong'/.test(BACKEND_SRC), true);

  console.log('\n--- 三、真实跑：种子进池 / 组卷 / 移除 / 恢复 ---');
  const idb = new IDBFactory();
  const FIX = {
    subject: '操作系统', subject_key: 'os', total: 1,
    questions: [q]
  };
  const html = fs.readFileSync(path.join(ROOT, 'pwa/exam.html'), 'utf8')
    .replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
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
        else if (/data\/os\.json/.test(u)) obj = JSON.parse(JSON.stringify(FIX));
        else if (/data\/[a-z_0-9]+\.json/.test(u)) obj = { subject: 'x', questions: [] };
        else obj = { questions: [], chapters: [], sections: [], subjects: {}, total: 0 };
        return { ok: true, status: 200, json: async () => obj };
      };
    }
  });
  const w = dom.window;
  await sleep(300);
  const db = await w.openDB();
  const getRow = (store, key) => new Promise((res, rej) => {
    const tx = db.transaction(store, 'readonly');
    const rq = tx.objectStore(store).get(key);
    rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
  });
  const putRow = (store, row) => new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(row);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });

  // 首次调用 examWrongPoolQids：种子回填
  const r1 = await w.api('/api/questions/os?mode=examwrong&page=1&per_page=9999').then(r => r.json());
  check('刷题页 examwrong 含 os_0653', (r1.questions || []).map(x => x.id), ['os_0653']);
  const row = await getRow('redo', 'os_0653');
  check('redo 落库 os_0653', !!row, true);
  check('kind=examwrong', row && row.kind, 'examwrong');
  check('due_at=0（立即可抽）', row && row.due_at, 0);

  // 组卷也能抽到
  const g = await w.api('/api/exam/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'examwrong', count: 5 })
  }).then(r => r.json());
  check('模拟考组卷含 os_0653', (g.questions || []).map(x => x.id).includes('os_0653'), true);

  // 用户点「移出错题池」→ localStorage 排除名单
  w.localStorage.setItem('examwrong_removed_v1', JSON.stringify(['os_0653']));
  const r2 = await w.api('/api/questions/os?mode=examwrong&page=1&per_page=9999').then(r => r.json());
  check('移除后刷题页不再出现', (r2.questions || []).map(x => x.id), []);

  // wrong.html 的恢复路径：清空排除名单 → 重新进池（幂等，不重复写 redo）
  w.localStorage.setItem('examwrong_removed_v1', '[]');
  const r3 = await w.api('/api/questions/os?mode=examwrong&page=1&per_page=9999').then(r => r.json());
  check('恢复后重新进池', (r3.questions || []).map(x => x.id), ['os_0653']);
  check('redo 记录仍唯一（幂等）', (await w.dbAll('redo')).filter(x => x.question_id === 'os_0653').length, 1);

  dom.window.close();
  console.log(`\n结果: ${pass} / ${pass + fail}` + (fail ? `，${fail} 项失败` : '，全部通过'));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
