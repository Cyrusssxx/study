/* 冲刺题角标 / 答案 / 代码排版回归 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/chongci.json'), 'utf8'));
const qs = D.questions;
const byNum = n => qs.find(q => q.number === n);
let pass = 0, fail = 0;
function check(name, got, want) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) pass++;
    else { fail++; console.log('FAIL', name, '| got', JSON.stringify(got), 'want', JSON.stringify(want)); }
}

// ---------- 角标 ----------
const all = qs.map(q => q.content + JSON.stringify(q.options) + q.explanation + (q.kp_analysis || '')).join('\n');
check('上/下标成对闭合', (all.match(/<(sup|sub)>/g) || []).length === (all.match(/<\/(sup|sub)>/g) || []).length, true);
check('角标内容非空且安全', qs.every(q => {
    const s = q.content + JSON.stringify(q.options) + q.explanation + (q.kp_analysis || '');
    return [...s.matchAll(/<(sup|sub)>([\s\S]*?)<\/\1>/g)].every(m => /^[0-9A-Za-z+\-−()β]+$/.test(m[2]));
}), true);
check('无 log 上标误写', /log\s*<sup>2<\/sup>/.test(all), false);
check('无 2k+1-1 丢角标', /2k\+1-1=2n-1/.test(all), false);
check('Q3 log 下标 + n 平方上标', byNum(3).content.includes('O(nlog<sub>2</sub>n)') && byNum(3).content.includes('O(n<sup>2</sup>)'), true);
check('Q29 n=2^k 上标', byNum(29).content.includes('n＝2<sup>k</sup>'), true);
check('Q29 解析 2^(k+1)-1=2n-1', byNum(29).explanation.includes('2<sup>k+1</sup>-1=2n-1'), true);
check('Q30 选项 log 下标', byNum(30).options.A.includes('O(log<sub>2</sub>n)') && byNum(30).options.B.includes('O(n log<sub>2</sub>n)'), true);
check('Q30 选项 n 平方上标', byNum(30).options.D.includes('O(n<sup>2</sup>)'), true);
check('Q58 浮点间隔 2^-10', byNum(58).content.includes('2<sup>-10</sup>'), true);
check('Q112 散列函数 H1/H2 下标', byNum(112).content.includes('H<sub>1</sub>') && byNum(112).content.includes('H<sub>2</sub>'), true);
check('Q114 顶点 v0..v4 下标', byNum(114).content.includes('v<sub>0</sub>') && byNum(114).content.includes('v<sub>4</sub>'), true);
check('Q124 栈 S1/S2 下标', byNum(124).content.includes('S<sub>1</sub>') && byNum(124).content.includes('S<sub>2</sub>'), true);
check('Q137 上标保真', byNum(137).options.B.includes('<sup>24</sup>'), true);

// ---------- 答案 ----------
check('答案均为 ABCD', qs.every(q => /^[ABCD]$/.test(q.answer)), true);
check('解析结论与答案一致', qs.every(q => {
    const tail = q.explanation.replace(/<[^>]+>/g, '').slice(-180);
    const picks = [...tail.matchAll(/(?:选|故|应采用|应为|因此)\s*([A-D])(?![A-Za-z0-9])/g)].map(m => m[1]);
    // 部分题官方解析末尾是「故三种信息均需要」这类无字母结论，只要不出现相反字母即可
    return !picks.some(l => l !== q.answer);
}), true);
check('考点分析答案与答案一致', qs.every(q => {
    const picks = [...(q.kp_analysis || '').matchAll(/答案\s*([A-D])/g)];
    return picks.length > 0 && picks[picks.length - 1][1] === q.answer;
}), true);
check('Q29 答案为 D（2n-1、O(log n)）', byNum(29).answer, 'D');

// ---------- 代码题排版 ----------
const codeQs = qs.filter(q => q.content.includes('<pre class="code-block">')).map(q => q.number);
check('代码/伪代码块题含新增预测题', codeQs, [29, 30, 63, 87, 178, 202, 203, 221, 224, 240]);
check('代码块成对闭合', qs.every(q => {
    const n = (q.content.match(/<pre class="code-block">/g) || []).length;
    return n === (q.content.match(/<\/pre>/g) || []).length;
}), true);
check('代码块内比较符已转义', qs.every(q => {
    const m = /<pre class="code-block">([\s\S]*?)<\/pre>/.exec(q.content);
    return !m || (!m[1].includes('<=') && !m[1].includes('>='));
}), true);
check('Q29 代码逐行还原', byNum(29).content.includes('<pre class="code-block">void F(int n) {\n    if (n == 1) return;\n    F(n / 2);\n    F(n / 2);\n}</pre>'), true);
check('Q87 消费者代码块', byNum(87).content.includes('P(full);\nP(full);\nP(mutex);\n取走2件产品;\nV(mutex);\nV(empty);\nV(empty);'), true);

// ---------- ASCII 图修复：树形图不压成文本串 ----------
const stripTags = s => s.replace(/<[^>]+>/g, '');
check('全库无黑红着色文本串', qs.every(q =>
    !/[黑红]{4,}/.test(stripTags(q.content + q.explanation))), true);
check('全库无 ASCII 树（数字+4空格+数字）', qs.every(q =>
    !/\d {4,}\d/.test(stripTags(q.content + q.explanation))), true);
const FIG_FIX = {
    24: ['cc_q24_forest.svg', 'cc_q24_bintree.svg'],
    117: ['cc_q117_bst.svg', 'cc_q117_rbcolors.svg'],
};
for (const [n, figs] of Object.entries(FIG_FIX)) {
    const q = byNum(Number(n));
    const blob = q.content + q.explanation;
    check(`Q${n} 树图已嵌满`, figs.every(f => blob.includes(`src="img/${f}"`)), true);
    check(`Q${n} 树图文件存在`, figs.every(f => fs.existsSync(path.join(ROOT, 'pwa/img', f))), true);
    check(`Q${n} 树图进 SW DATA 预缓存`,
        figs.every(f => fs.readFileSync(path.join(ROOT, 'pwa/sw.js'), 'utf8').includes(`'img/${f}'`)), true);
}
const sw = fs.readFileSync(path.join(ROOT, 'pwa/sw.js'), 'utf8');
check('4 张树图全部注册进 DATA_PRECACHE',
    ['cc_q117_bst','cc_q117_rbcolors','cc_q24_forest','cc_q24_bintree']
        .every(f => sw.includes(`img/${f}.svg`)), true);

console.log(`passed ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
