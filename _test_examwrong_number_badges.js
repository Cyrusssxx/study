// 模拟考错题池右侧题号角标回归：
//   · 最近一次模拟考做对 → 题号绿色 exam-last-correct（覆盖全局 last_status 红/已做色）
//   · ×N = 历次模拟考做错次数，1 / 2 / ≥3 三档颜色
// 用法：NODE_PATH=<workspace>/node_modules node _test_examwrong_number_badges.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (e) { }
if (!JSDOM) { console.log('跳过：需要 jsdom（NODE_PATH=<workspace>/node_modules）'); process.exit(0); }

const ROOT = __dirname;
const QUIZ = fs.readFileSync(path.join(ROOT, 'pwa/quiz.html'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'pwa/css/style.css'), 'utf8');
const BACKEND = fs.readFileSync(path.join(ROOT, 'pwa/js/backend.js'), 'utf8');

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}

const m = QUIZ.match(/function numBtnHtml\(i, label\) \{[\s\S]*?\n    \}\n\n    function renderNumberPanel/);
if (!m) { console.log('FAIL 抽不到 numBtnHtml'); process.exit(1); }
const FN_SRC = m[0].replace(/\n\n    function renderNumberPanel$/, '');

function render(q, mode, answeredEntry) {
  const ctx = {
    MODE: mode,
    isExamwrongMode: () => mode === 'examwrong' || mode === 'examwrong_ge2',
    questions: [q],
    answered: answeredEntry ? { [q.id]: answeredEntry } : {},
    examDoubtIds: new Set(),
    currentIndex: 0
  };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC + '; __html = numBtnHtml(0, 7);', ctx);
  const dom = new JSDOM(ctx.__html);
  return dom.window.document.querySelector('button');
}

const base = { id: 'os_0108', exam_last_correct: null, exam_wrong_count: 0 };

console.log('--- 一、题号角标行为 ---');
{
  const b = render({ ...base, exam_last_correct: true, exam_wrong_count: 1 }, 'examwrong',
    { answer: 'B', isCorrect: false, correctAnswer: 'A' });
  check('最近一次模拟考做对：绿色类生效', b.classList.contains('exam-last-correct'), true);
  check('绿色覆盖全局 last_status 的红色', b.classList.contains('wrong'), false);
  check('1 次做错：低档颜色', b.classList.contains('ew-low'), true);
  check('角标显示 ×1', b.querySelector('.num-exam-wrong')?.textContent, '×1');
  check('tooltip 说明最近一次答对', /最近一次模拟考答对/.test(b.getAttribute('title')), true);
}
{
  const b = render({ ...base, exam_wrong_count: 2 }, 'examwrong');
  check('2 次做错：中档颜色', b.classList.contains('ew-mid'), true);
  check('中档角标 ×2', b.querySelector('.num-exam-wrong')?.textContent, '×2');
  check('最近一次无记录时不误标绿色', b.classList.contains('exam-last-correct'), false);
}
{
  const b = render({ ...base, exam_wrong_count: 3 }, 'examwrong');
  check('≥3 次做错：高档颜色', b.classList.contains('ew-high'), true);
  check('高档角标 ×3', b.querySelector('.num-exam-wrong')?.textContent, '×3');
}
{
  const b = render({ ...base, exam_last_correct: false, exam_wrong_count: 5 }, 'examwrong');
  check('5 次仍按高档（不新增档位）', b.classList.contains('ew-high'), true);
  check('tooltip 说明最近一次答错/未作答', /最近一次模拟考答错\/未作答/.test(b.getAttribute('title')), true);
}
{
  const b = render(base, 'examwrong');
  check('0 次做错不加错误次数类', /ew-(low|mid|high)/.test(b.className), false);
  check('0 次做错不显示 ×N', !!b.querySelector('.num-exam-wrong'), false);
  check('0 次仍有 tooltip', /模拟考做错 0 次/.test(b.getAttribute('title')), true);
}
{
  const b = render({ ...base, exam_last_correct: true, exam_wrong_count: 2 }, 'wrong');
  check('非模拟考错题模式不加绿色类', b.classList.contains('exam-last-correct'), false);
  check('非模拟考错题模式不显示 ×N', !!b.querySelector('.num-exam-wrong'), false);
}

console.log('\n--- 二、样式与接口守卫 ---');
check('CSS 有绿色题号类', /\.num-btn\.exam-last-correct\s*,/.test(CSS), true);
check('CSS 有 ×N 角标基础样式', /\.num-btn \.num-exam-wrong\s*\{/.test(CSS), true);
check('CSS 有三档错误次数颜色', /\.num-exam-wrong\.low/.test(CSS) && /\.num-exam-wrong\.mid/.test(CSS) && /\.num-exam-wrong\.high/.test(CSS), true);
check('暗色模式覆盖题号绿色与角标', /\.dark \.num-btn\.exam-last-correct/.test(CSS) && /\.dark \.num-exam-wrong\.high/.test(CSS), true);
check('后端统计函数存在', /async function examWrongHistoryStats\(\)/.test(BACKEND), true);
check('统计字段挂到 examwrong 题对象', /examStats\.get\(q\.id\)/.test(BACKEND), true);
check('只统计已交卷模拟考', /filter\(e => e\.status === 'submitted'\)/.test(BACKEND), true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
