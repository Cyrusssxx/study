/* 全库代码题排版护栏：题干内代码块必须块化、安全、不压行 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let pass = 0, fail = 0;
function check(name, got, want) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) pass++;
    else { fail++; console.log('FAIL', name, '| got', JSON.stringify(got), 'want', JSON.stringify(want)); }
}
function load(rel) { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); }

const BANKS = ['os', 'co', 'ds', 'cn', 'chongci'];
const CODE_RE = /\b(void\s+\w+\s*\(|int\s+\w+\s*\(|for\s*\(|while\s*\(|switch\s*\(|typedef\s+struct|semaphore|P\s*\(chop|P\s*\(seat|V\s*\(chop|V\s*\(seat)/i;
const allQs = [];
for (const b of BANKS) {
    const d = load(`pwa/data/${b}.json`);
    for (const q of d.questions) allQs.push({ bank: b, q });
}

// 代码题必须走 <pre>，不得压成一行散文
const codeQs = allQs.filter(({ q }) => CODE_RE.test(q.content || ''));
const flat = codeQs.filter(({ q }) => !/<pre[\s>]/.test(q.content || '') &&
    !/^(printf|sizeof|int|double|if)/.test((q.content || '').trim()));
check('代码题均已块化（允许纯叙述题例外）', flat.map(x => x.q.id), []);

// pre 成对、无裸尖括号、无属性注入
check('pre 标签成对闭合', allQs.every(({ q }) => {
    const s = q.content || '';
    return (s.match(/<pre[\s>]/g) || []).length === (s.match(/<\/pre>/g) || []).length;
}), true);
// 带属性的 pre 必须统一 code-block；存量裸 pre（os_0263/os_0266）渲染正常，不强改
check('带属性的 pre 只用 code-block', allQs.every(({ q }) => {
    const s = q.content || '';
    return [...s.matchAll(/<pre([^>]*)>/g)].every(m => !m[1].trim() || /^class="code-block"$/.test(m[1].trim()));
}), true);
check('pre 内无裸尖括号', allQs.every(({ q }) => {
    const s = q.content || '';
    return [...s.matchAll(/<pre[^>]*>([\s\S]*?)<\/pre>/g)].every(m =>
        !/<(?![/!]?(sup|sub|br)\b)/i.test(m[1]));
}), true);
// 新增的 code-block 不得混 <br>；存量裸 pre 的 <br> 已被 CSS white-space:pre 正确处理
check('code-block 内无 <br> 混排', allQs.every(({ q }) => {
    const s = q.content || '';
    return [...s.matchAll(/<pre\s+class="code-block">([\s\S]*?)<\/pre>/g)].every(m => !/<br/i.test(m[1]));
}), true);

// 冲刺题 4 道代码题保留逐行结构
const cc = load('pwa/data/chongci.json');
for (const n of [29, 30, 63, 87]) {
    const q = cc.questions.find(x => x.number === n);
    const m = /<pre class="code-block">([\s\S]*?)<\/pre>/.exec(q.content);
    check(`冲刺 Q${n} 代码块 ≥3 行`, m && m[1].split('\n').length >= 3, true);
}
// OS 哲学家就餐伪代码不再压行
const os = load('pwa/data/os.json');
const os262 = os.questions.find(x => x.id === 'os_0262');
const m262 = /<pre class="code-block">([\s\S]*?)<\/pre>/.exec(os262.content);
check('os_0262 伪代码 ≥8 行', m262 && m262[1].split('\n').length >= 8, true);
check('os_0262 答案未变', os262.answer, 'C');

console.log(`PASS ${pass} / FAIL ${fail}`);
process.exit(fail ? 1 : 0);
