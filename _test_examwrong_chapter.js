// 模拟考错题页章节树回归：池子口径不变、计数来自池、0 题章节隐藏、点章节保持 examwrong
// 用法：NODE_PATH=<workspace>/node_modules node _test_examwrong_chapter.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (e) { }
if (!JSDOM) { console.log('跳过：需要 jsdom（NODE_PATH=<workspace>/node_modules）'); process.exit(0); }

const ROOT = __dirname;
const QUIZ = fs.readFileSync(path.join(ROOT, 'pwa/quiz.html'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'pwa/css/style.css'), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond) {
  console.log((cond ? 'PASS' : 'FAIL').padEnd(5), name);
  cond ? pass++ : fail++;
}

// 抽出章节树相关函数，用桩替换周边依赖后单测
const start = QUIZ.indexOf('    async function loadExamwrongChapterTree()');
const end = QUIZ.indexOf('    function bindChapterTreeNav()');
if (start < 0 || end < 0 || end <= start) { console.log('FAIL 抽不到章节树函数'); process.exit(1); }
const SRC = QUIZ.slice(start, end);

const POOL = [
  { id: 'os_0001', chapter: '第1章 概述', section: '1.1 概念' },
  { id: 'os_0002', chapter: '第1章 概述', section: '1.1 概念' },
  { id: 'cn_0001', chapter: '第1章 概述', section: '1.1 网络' },
  { id: 'ds_0001', chapter: '第2章 线性表', section: '2.1 顺序表' }
];

function makeCtx(subject, apiImpl) {
  const dom = new JSDOM('<div id="chapterTree"></div>');
  const ctx = {
    document: dom.window.document,
    SUBJECTS: {
      os: { name: '操作系统' }, co: { name: '计算机组成原理' },
      ds: { name: '数据结构' }, cn: { name: '计算机网络' }
    },
    SUBJECT: subject, MODE: 'examwrong', CHAPTER: '', SECTION: '',
    isExamwrongMode: () => ctx.MODE === 'examwrong' || ctx.MODE === 'examwrong_ge2',
    bindChapterTreeNav: () => { }, syncChapterTree: () => { },
    api: apiImpl || (async () => ({ json: async () => ({ questions: POOL }) }))
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { ctx, dom };
}

(async () => {
  // 1. 跨科目：树按池子统计，清空的章/节不出现
  {
    const { ctx, dom } = makeCtx('all');
    ctx.renderExamwrongChapterTree(POOL);
    const tree = dom.window.document.getElementById('chapterTree');
    const all = tree.querySelector('.tree-all-link');
    ok('树顶有回全部入口且计数=池子总数', !!all && all.textContent.includes('4题'));
    ok('回全部入口保持 examwrong', !!all && all.getAttribute('href') === 'quiz.html?subject=all&mode=examwrong');
    const links = [...tree.querySelectorAll('a[data-chapter]')];
    ok('可点节点全部保持 mode=examwrong', links.length > 0 && links.every(a => a.getAttribute('href').includes('mode=examwrong')));
    const osLink = links.find(a => a.dataset.subject === 'os' && a.dataset.section === '1.1 概念');
    ok('点节切到对应科目而非 subject=all', !!osLink && osLink.getAttribute('href').startsWith('quiz.html?subject=os&mode=examwrong'));
    ok('章节数字来自池子（OS 第1章 2 题）', /第1章 概述[\s\S]{0,200}?2题/.test(tree.textContent));
    ok('0 题章节不出现在树里', !tree.textContent.includes('第2章 进程管理') && !tree.querySelector('.tree-chapter.disabled'));
    ok('0 题小节不出现在树里', !tree.textContent.includes('1.2 已清空'));
    ok('未混入全库章节（无 999题）', !tree.textContent.includes('999题'));
  }

  // 2. 单科目：树同样按池子统计，且当前科目展开
  {
    const { ctx, dom } = makeCtx('os');
    ctx.renderExamwrongChapterTree(POOL);
    const tree = dom.window.document.getElementById('chapterTree');
    ok('单科模式树顶也有回全部入口', !!tree.querySelector('.tree-all-link'));
    const cur = tree.querySelector('.tree-subject.open .tree-subject-name');
    ok('当前科目展开为操作系统', !!cur && cur.textContent === '操作系统');
    const links = [...tree.querySelectorAll('a[data-chapter]')];
    ok('单科下链接仍保持 examwrong', links.every(a => a.getAttribute('href').includes('mode=examwrong')));
  }

  // 3. 单科目加载走全池请求（不读 /api/chapters 全库计数）
  {
    let called = '';
    const { ctx, dom } = makeCtx('os', async url => {
      called = url;
      return { json: async () => ({ questions: POOL }) };
    });
    await ctx.loadExamwrongChapterTree();
    ok('单科模考错题树走 /api/questions/all?mode=examwrong', called === '/api/questions/all?mode=examwrong&page=1&per_page=9999');
    ok('全池请求结果已渲染', dom.window.document.querySelectorAll('.tree-subject').length === 4);
  }

  // 4. 源码守卫
  {
    const init = QUIZ.slice(QUIZ.indexOf('async function init()'), QUIZ.indexOf('// ==================== 左右侧栏'));
    ok('examwrong 跨科目不隐藏章节栏', /if \(isExamwrongMode\(\)\)/.test(init) && !/if \(IS_ALL\) \{\s*\/\/.*模拟考错题/.test(init));
    ok('跨科目模考错题题集直接用于建树', /if \(isExamwrongMode\(\) && IS_ALL\) renderExamwrongChapterTree\(data\.questions \|\| \[\]\)/.test(QUIZ));
    ok('章节树直接由池子构建（0 题章节自然不出现）', /function renderExamwrongChapterTree\(pool\)/.test(QUIZ) && !/loadExamwrongChapterStructure/.test(QUIZ));
    ok('空结果给「全部模拟考错题」按钮', /<a href="quiz\.html\?subject=all&mode=\$\{MODE\}" class="btn btn-primary">\$\{ge2 \? '全部模拟考错≥2次' : '全部模拟考错题'\}<\/a>/.test(QUIZ));
    ok('章节链接在非试卷模式下保留 MODE', /const mode = \(MODE === 'exam_wrong' \|\| MODE === 'exam_review'\) \? 'sequential' : MODE;/.test(QUIZ));
    ok('CSS 有树顶入口样式', /\.tree-all-link\s*\{/.test(CSS));
    ok('CSS 已移除 0 题灰显样式', !/\.tree-section\.disabled/.test(CSS));
    ok('暗色模式覆盖树顶入口', /\.dark \.tree-all-link,/.test(CSS));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
