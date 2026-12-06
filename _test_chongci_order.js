/* 冲刺题章节树 / 下一题顺序回归：四科 → 章号 → 节号 → 题号 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/chongci.json'), 'utf8'));
const QUIZ = fs.readFileSync(path.join(ROOT, 'pwa/quiz.html'), 'utf8');
let pass = 0, fail = 0;
function check(name, got, want) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) pass++;
    else { fail++; console.log('FAIL', name, '| got', JSON.stringify(got), 'want', JSON.stringify(want)); }
}

const ORIGIN = { ds: 0, co: 1, os: 2, cn: 3 };
const chNum = s => { const m = /^第(\d+)章/.exec(String(s || '')); return m ? +m[1] : 999; };
const secNum = s => {
    const m = /^(\d+)(?:\.(\d+))?/.exec(String(s || ''));
    return m ? (+m[1]) * 10000 + (+(m[2] || 0)) : 9990000;
};
const cmp = (a, b) => (ORIGIN[a.origin_subject] ?? 9) - (ORIGIN[b.origin_subject] ?? 9)
    || chNum(a.chapter) - chNum(b.chapter)
    || secNum(a.section) - secNum(b.section)
    || (a.number || 0) - (b.number || 0);
const sorted = D.questions.slice().sort(cmp);

check('刷题页定义冲刺题排序器', /function ccQuestionOrder\(a, b\)/.test(QUIZ), true);
check('题集按章节顺序排序', /if \(IS_CC\) questions\.sort\(ccQuestionOrder\);/.test(QUIZ), true);
check('章节树章号排序', /groups\[k\]\.chapters\.sort\(\(a, b\) => ccChapterNum\(a\.name\) - ccChapterNum\(b\.name\)\)/.test(QUIZ), true);
check('章节树节号排序', /c\.sections\.sort\(\(a, b\) => ccSectionNum\(a\.name\) - ccSectionNum\(b\.name\)\)/.test(QUIZ), true);
check('排序不改变题数', sorted.length, 166);

const keys = sorted.map(q => `${q.origin_subject}/${chNum(q.chapter)}/${secNum(q.section)}`);
check('四科顺序 ds→co→os→cn', [...new Set(sorted.map(q => q.origin_subject))], ['ds', 'co', 'os', 'cn']);
check('四科各自章号单调不回头', ['ds', 'co', 'os', 'cn'].every(s => {
    const nums = sorted.filter(q => q.origin_subject === s).map(q => chNum(q.chapter));
    return nums.every((n, i) => i === 0 || n >= nums[i - 1]);
}), true);
check('同章节内题号单调不回头', sorted.every((q, i) => {
    if (i === 0) return true;
    const p = sorted[i - 1];
    return q.origin_subject !== p.origin_subject || q.chapter !== p.chapter || q.section !== p.section || q.number >= p.number;
}), true);
check('首题是数据结构 1.2', [sorted[0].origin_subject, sorted[0].section], ['ds', '1.2 算法和算法评价']);
check('前八题节序无跳跃', sorted.slice(0, 8).map(q => q.section), [
    '1.2 算法和算法评价',
    '2.3 线性表的链式表示', '2.3 线性表的链式表示',
    '3.1 栈', '3.3 栈和队列的应用',
    '5.2 二叉树的概念', '5.3 二叉树的遍历和线索二叉树', '5.3 二叉树的遍历和线索二叉树'
]);
check('第8章小节顺序 8.2→8.4→8.7', [...new Set(D.questions.filter(q => q.chapter === '第8章 排序').map(q => q.section))].sort((a, b) => secNum(a) - secNum(b)), [
    '8.2 插入排序', '8.4 选择排序', '8.7 外部排序'
]);

console.log(`passed ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
