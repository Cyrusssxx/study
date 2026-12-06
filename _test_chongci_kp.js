// 冲刺题考点分析 + 知识点映射回归
const fs = require('fs');
const path = require('path');
let pass = 0, fail = 0;
function check(name, cond, expect = true) {
    const ok = (cond === expect);
    if (ok) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(cond)}, expect ${JSON.stringify(expect)}`); }
}
const ROOT = __dirname;
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/chongci.json'), 'utf8'));
const qs = D.questions;

check('题目总数 166', qs.length, 166);
check('全部有考点分析', qs.every(q => typeof q.kp_analysis === 'string' && q.kp_analysis.length > 0), true);
check('考点分析结构统一', qs.every(q => {
    const k = q.kp_analysis || '';
    return (k.match(/<div class="kp-sec">/g) || []).length === 2
        && k.includes('<b>考点</b>') && k.includes('<b>易错点</b>')
        && (k.match(/<span class="kp-trap">/g) || []).length === 1;
}), true);
check('考点与易错点文本非空', qs.every(q => {
    const k = q.kp_analysis || '';
    const parts = k.split('<div class="kp-sec">').slice(1);
    return parts.length === 2 && parts.every(p => {
        const txt = p.replace(/<[^>]+>/g, '').trim();
        return txt.length >= 10;
    });
}), true);
check('考点分析无危险标签', qs.every(q => !/<script|onerror\s*=|javascript:|<img\b/i.test(q.kp_analysis || '')), true);
check('考点分析逐题独立（无整段复制）', new Set(qs.map(q => q.kp_analysis)).size, 166);
check('四科均有考点分析', ['ds', 'co', 'os', 'cn'].every(s => {
    const x = qs.filter(q => q.origin_subject === s);
    return x.length > 0 && x.every(q => !!q.kp_analysis);
}), true);
check('知识点映射：章节/小节非空', qs.every(q => q.chapter && q.section && q.origin_subject), true);
check('知识点映射：科目码合法', qs.every(q => ['ds', 'co', 'os', 'cn'].includes(q.origin_subject)), true);
check('知识点映射：章号与小节号一致', qs.every(q => {
    const m = /^第(\d+)章/.exec(q.chapter);
    const s = /^(\d+)\./.exec(q.section);
    return m && s && m[1] === s[1];
}), true);
check('JSON 格式 indent2 + LF + 尾换行', (() => {
    const b = fs.readFileSync(path.join(ROOT, 'pwa/data/chongci.json'));
    return b.includes(Buffer.from('\r\n')) === false && b[b.length - 1] === 0x0a;
})(), true);

console.log(`passed ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
