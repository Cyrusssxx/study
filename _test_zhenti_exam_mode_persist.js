// 真题套卷「做题模式」跨刷新保留回归
// 覆盖：进入做题模式 → 暂选两题 → 模拟刷新（新页面实例共享 localStorage/IndexedDB）
//       → 仍在做题态、暂选与进度恢复、白纸不泄题 → 对答案 → 存档清空 → 再刷新为浏览态
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_zhenti_exam_mode_persist.js
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { IDBFactory, IDBKeyRange } = require('fake-indexeddb');

const ROOT = __dirname;
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
function inline(html) {
  return html.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
    const p = path.join(ROOT, 'pwa', src);
    try { return '<script>' + fs.readFileSync(p, 'utf8') + '</script>'; } catch (e) { return ''; }
  });
}
function snapshot(ls) {
  const o = {};
  for (let i = 0; i < ls.length; i++) { const k = ls.key(i); o[k] = ls.getItem(k); }
  return o;
}

async function run() {
  const html = inline(fs.readFileSync(path.join(ROOT, 'pwa/zhenti.html'), 'utf8'));
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Could not load|not implemented/i.test(e.message)) console.log('JSDOM ERR:', e.message); });
  const idbFactory = new IDBFactory();
  const fileCache = {};
  const readFile = f => {
    if (!fileCache[f]) fileCache[f] = fs.readFileSync(path.join(ROOT, 'pwa', f), 'utf8');
    return fileCache[f];
  };
  const mkOptions = lsData => ({
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/zhenti.html',
    virtualConsole: vc,
    beforeParse(w) {
      w.indexedDB = idbFactory;
      w.IDBKeyRange = IDBKeyRange;
      w.alert = () => { };
      w.confirm = () => true;
      w.CSS = { escape: s => String(s).replace(/[^\w-]/g, c => '\\' + c) };
      w.Element.prototype.scrollIntoView = function () { };
      w.requestAnimationFrame = cb => setTimeout(cb, 0);
      if (lsData) for (const k of Object.keys(lsData)) w.localStorage.setItem(k, lsData[k]);
      w.fetch = async u => {
        const m = String(u).match(/data\/[\w./-]+\.(json|svg)/);
        if (!m) return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
        const rel = m[0];
        try {
          const t = readFile(rel);
          return {
            ok: true, status: 200,
            text: async () => /\.svg$/.test(rel) ? t.replace(/\s*color-scheme:\s*[^;"']*/g, '') : t,
            json: async () => JSON.parse(t)
          };
        } catch (e) {
          return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
        }
      };
    }
  });
  async function ready(w) {
    for (let i = 0; i < 60; i++) {
      await sleep(100);
      if (w.document.querySelectorAll('#yearList .ol-nav-item').length) break;
    }
    await sleep(250);
  }
  const btnText = w => (w.document.getElementById('ztExamModeBtn') || {}).textContent || '';
  const mainText = w => (w.document.getElementById('ztMain') || {}).textContent || '';

  console.log('\n--- 1. 进入做题模式并暂选两题 ---');
  const w1 = new JSDOM(html, mkOptions(null)).window;
  await ready(w1);
  check('首次打开是浏览态', btnText(w1).trim(), '做题模式');
  await w1.toggleExamMode();
  await sleep(250);
  check('按钮变「做题中」', btnText(w1).trim(), '做题中');
  check('工具栏出现「对答案」', /对答案/.test(mainText(w1)), true);
  const cards = [...w1.document.querySelectorAll('#ztMain .question-card')]
    .filter(c => c.querySelector('input[name^="q_"]')).slice(0, 2);
  const ids = cards.map(c => c.dataset.iid);
  check('找到两道选择题', ids.length, 2);
  cards.forEach(c => c.querySelector('input[type="radio"]').click());
  await sleep(100);
  check('进度显示已选 2/40', /已选 2\/40/.test(mainText(w1)), true);
  const stored = JSON.parse(w1.localStorage.getItem('zhentiPending_2026') || '{}');
  check('暂选按年份落盘', Object.keys(stored).sort(), ids.slice().sort());
  check('做题模式标记已落盘', w1.localStorage.getItem('zhentiExamMode'), '1');

  console.log('\n--- 2. 模拟刷新：恢复做题态与暂选 ---');
  const w2 = new JSDOM(html, mkOptions(snapshot(w1.localStorage))).window;
  await ready(w2);
  check('刷新后仍是「做题中」', btnText(w2).trim(), '做题中');
  check('刷新后仍有「对答案」', /对答案/.test(mainText(w2)), true);
  check('刷新后进度仍是已选 2/40', /已选 2\/40/.test(mainText(w2)), true);
  const checked = [...w2.document.querySelectorAll('#ztMain input[name^="q_"]:checked')].map(x => x.value);
  check('刷新后两题仍预选', checked.length, 2);
  check('刷新后不泄题（无结果条/解析面板）',
    w2.document.querySelectorAll('#ztMain .result-correct, #ztMain .result-wrong, #ztMain .explanation-panel').length, 0);
  check('刷新后年份完成度仍隐藏', /\/40/.test((w2.document.getElementById('yearList') || {}).textContent || ''), false);

  console.log('\n--- 3. 对答案：判分并清空暂选存档 ---');
  await w2.checkPending();
  await sleep(450);
  check('对完答案回到浏览态', btnText(w2).trim(), '做题模式');
  check('进度显示已做 2/40', /已做 2\/40/.test(mainText(w2)), true);
  check('结果条出现', w2.document.querySelectorAll('#ztMain .result-correct, #ztMain .result-wrong').length, 2);
  check('做题模式标记清空', w2.localStorage.getItem('zhentiExamMode'), null);
  check('暂选存档清空', w2.localStorage.getItem('zhentiPending_2026'), null);

  console.log('\n--- 4. 再刷新：浏览态，不再复活暂选 ---');
  const w3 = new JSDOM(html, mkOptions(snapshot(w2.localStorage))).window;
  await ready(w3);
  check('再刷新仍是浏览态', btnText(w3).trim(), '做题模式');
  check('再刷新显示历史已做 2/40', /已做 2\/40/.test(mainText(w3)), true);
  check('再刷新无「对答案」按钮', /对答案/.test(mainText(w3)), false);

  console.log(`\nPASS ${pass} / FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
}
run().catch(e => { console.error(e); process.exit(1); });
