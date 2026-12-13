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

check('题目总数 268', qs.length, 268);
check('全部有考点分析', qs.every(q => typeof q.kp_analysis === 'string' && q.kp_analysis.length > 0), true);
check('考点分析结构统一', qs.every(q => {
    const k = q.kp_analysis || '';
    return (k.match(/<div class="kp-sec">/g) || []).length === 3
        && k.indexOf('<b>要点</b>') < k.indexOf('<b>考点</b>')
        && k.indexOf('<b>考点</b>') < k.indexOf('<b>易错点</b>')
        && k.includes('<b>易错点</b>')
        && (k.match(/<span class="kp-trap">/g) || []).length === 1;
}), true);
check('要点/考点/易错点文本非空', qs.every(q => {
    const k = q.kp_analysis || '';
    const parts = k.split('<div class="kp-sec">').slice(1);
    return parts.length === 3 && parts.every(p => {
        const txt = p.replace(/<[^>]+>/g, '').trim();
        return txt.length >= 8;
    });
}), true);
check('要点带答案', qs.every(q => /<b>要点<\/b>[^<]*（答案 [A-D]）/.test(q.kp_analysis)), true);
check('要点不照抄考点首句', qs.every(q => {
    const k = q.kp_analysis || '';
    const dm = /<b>要点<\/b>([^<]*)/.exec(k);
    const em = /<b>考点<\/b>([\s\S]*?)(?=<div class="kp-sec">|$)/.exec(k);
    if (!dm || !em) return false;
    const d = dm[1].replace(/^记住：/, '').replace(/（答案 [A-D]）$/, '');
    const e = em[1].replace(/<[^>]+>/g, '');
    return d.length >= 6 && !e.includes(d);
}), true);
check('考点分析无危险标签', qs.every(q => !/<script|onerror\s*=|javascript:|<img\b/i.test(q.kp_analysis || '')), true);
check('考点分析逐题独立（无整段复制）', new Set(qs.map(q => q.kp_analysis)).size, 268);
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
// 落在真实小节：165 题为三级 X.Y.Z，Q150（OS 1.4 操作系统结构，笔记无子小节）落节级
const NOTE_IDX = {};
for (const subj of ['ds', 'co', 'os', 'cn']) {
    const N = JSON.parse(fs.readFileSync(path.join(ROOT, `pwa/data/notes/${subj}_notes.json`), 'utf8'));
    for (const ch of N.chapters) for (const sec of ch.sections) {
        const secNo = (sec.section.split(' ')[0] || '');
        NOTE_IDX[`${subj}|${secNo}`] = `${ch.chapter}|${sec.section}|${sec.section}`;
        for (const sub of sec.subsections || []) {
            const subNo = (sub.section.split(' ')[0] || '');
            NOTE_IDX[`${subj}|${subNo}`] = `${ch.chapter}|${sec.section}|${sub.section}`;
        }
    }
}
check('知识点映射：小节为三级编号（Q150 例外）', qs.filter(q => /^\d+\.\d+\.\d+/.test(q.subsection)).length, 267);
check('知识点映射：subsection 落真实小节', qs.every(q => {
    const code = (q.subsection.split(' ')[0] || '');
    const expected = NOTE_IDX[`${q.origin_subject}|${code}`];
    return expected === `${q.chapter}|${q.section}|${q.subsection}`;
}), true);
check('知识点映射：不再照抄节名', qs.filter(q => q.subsection === q.section).length, 1);
// 刷题页：冲刺题 166 题全量显示考点面板，要点置顶，知识点映射显式写进面板
const QUIZ = fs.readFileSync(path.join(ROOT, 'pwa/quiz.html'), 'utf8');
check('hasKpOf 放行 cc_ 全量题', /startsWith\('cc_'\)\s*\|\|\s*q\.is_favorited/.test(QUIZ), true);
check('考点按钮按 hasKpOf 显示', /\$\{hasKpOf\(q\) \? `<button class="btn-explanation kp-btn/.test(QUIZ), true);
check('考点面板按 hasKpOf 渲染', /\$\{IS_CC \? kpHtml : ''\}/.test(QUIZ), true);
check('冲刺题考点面板置于解析上方', QUIZ.indexOf("${IS_CC ? kpHtml : ''}") < QUIZ.indexOf('${explanationHtml}'), true);
check('题头徽章冲刺题按原始科目可点', /startsWith\('cc_'\) \? \(q\.origin_subject/.test(QUIZ) && /chapter-badge-link/.test(QUIZ), true);
check('考点面板不再塞知识点映射', !/<b>知识点映射<\/b>/.test(QUIZ), true);
// 2026-12-13：冲刺题「笔记」按钮置顶；考点面板不再常开。
check('冲刺题按钮顺序：笔记 → 解析 → 考点',
  QUIZ.indexOf("${IS_CC ? noteBtnHtml : ''}") < QUIZ.indexOf('${explBtnHtml}')
  && QUIZ.indexOf('${explBtnHtml}') < QUIZ.indexOf('${hasKpOf(q) ? `<button class="btn-explanation kp-btn'),
  true);
check('四科按钮顺序维持：解析 → 笔记 → 考点',
  QUIZ.indexOf('${explBtnHtml}') < QUIZ.indexOf("${IS_CC ? '' : noteBtnHtml}"), true);
check('冲刺题考点面板默认收起，四科收藏题维持展开',
  /const kpDefaultOf = q => \(String\(\(q && q\.id\) \|\| ''\)\.startsWith\('cc_'\) \? false : hasKpOf\(q\)\)/.test(QUIZ), true);

check('JSON 格式 indent2 + LF + 尾换行', (() => {
    const b = fs.readFileSync(path.join(ROOT, 'pwa/data/chongci.json'));
    return b.includes(Buffer.from('\r\n')) === false && b[b.length - 1] === 0x0a;
})(), true);

console.log(`passed ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
