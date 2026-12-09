// 模拟卷（三）/（五）/（1019）/（二）/（四）/（六）/（七）/（八）数据回归（2026-11-26）
// 校验 index 登记、47题、考点分析、答案、科目归属、题图存在、目录项可点击。
// 用法：NODE_PATH=<workspace>/node_modules node _test_zt_mock_vols.js
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}
const J = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const INDEX = J('pwa/data/zt/index.json');
const ZT = fs.readFileSync(path.join(ROOT, 'pwa/js/zhenti.js'), 'utf8');

check('模拟卷目录十一项（…八/9/10）', (INDEX.mocks || []).map(m => m.y), ['mock1', 'mock3', 'mock5', 'mock1019', 'mock2', 'mock4', 'mock6', 'mock7', 'mock8', 'mock9', 'mock10']);
check('末尾两卷按用户指定命名', (INDEX.mocks || []).slice(-2).map(m => m.label), ['模拟卷9', '模拟卷10']);
check('目录项 onclick 用单引号包裹字符串年份',
  /typeof y === 'number' \? String\(y\) : "'" \+ String\(y\)/.test(ZT), true);

for (const [y, label, paperY] of [['mock3', '模拟卷（三）', '模拟三'], ['mock5', '模拟卷（五）', '模拟五'], ['mock1019', '模拟卷（1019）', '模考1019'], ['mock2', '模拟卷（二）', '模拟二'], ['mock4', '模拟卷（四）', '模拟四'], ['mock6', '模拟卷（六）', '模拟六'], ['mock7', '模拟卷（七）', '模拟七'], ['mock8', '模拟卷（八）', '模拟八'], ['mock9', '模拟卷9', '模拟9'], ['mock10', '模拟卷10', '模拟10']]) {
  const d = J(`pwa/data/zt/zt_${y}.json`);
  check(`${label} 47题`, d.items.length, 47);
  check(`${label} 数据内卷标识`, d.y, paperY);
  check(`${label} 选择题答案齐全`, d.items.filter(i => i.t === 1 && i.a).length, 40);
  check(`${label} 科目归属齐全`, d.items.every(i => ['ds', 'co', 'os', 'cn'].includes(i.sid)), true);
  check(`${label} 47题考点分析齐全`, d.items.filter(i => i.kp && i.kp.trim()).length, 47);
  // 2026-12-07：与冲刺卷同一口径——要点置顶、查重（不照抄考点首句）、三段齐全。
  check(`${label} 考点格式统一`, d.items.every(i => {
    const kp = i.kp || '';
    const divs = kp.match(/<div class="kp-sec">[\s\S]*?<\/div>/g) || [];
    if (divs.length !== 3) return false;
    if (!divs[0].includes('<b>要点</b>') || !divs[1].includes('<b>考点</b>')) return false;
    if (!divs[2].includes('<b>易错点</b><span class="kp-trap">')) return false;
    const strip = s => s.replace(/<[^>]+>/g, '').trim();
    const dian = strip(divs[0].split('<b>要点</b>')[1]).replace(/（答案 [A-D]）$/, '');
    const exam = strip(divs[1].split('<b>考点</b>')[1]);
    return dian.length >= 6 && dian !== exam && !exam.startsWith(dian);
  }), true);
  const figs = [];
  for (const it of d.items) for (const m of it.q.matchAll(/data\/zt_img\/(zt_mock\d+_\d+\.png)/g)) figs.push(m[1]);
  check(`${label} 题图均为 fig-img 可放大`, d.items.filter(i => i.q.includes('fig-img')).length, figs.length);
  check(`${label} 题图文件存在`, figs.every(f => fs.existsSync(path.join(ROOT, 'pwa/data/zt_img', f))), true);
  check(`${label} 题图无整题截图残留`, d.items.every(i => !i.q.includes('img-container')), true);
  // 2026-12-09：IPv4 不得被 PDF 断行切碎（172.<br/>20.<br/>6. 0/24）或段内留空格（6. 0/24）
  const ipBreak = /\d{1,3}\.\s*<br\/>\s*\d{1,3}\./;
  const ipSpace = /\d{1,3}\.\s+\d{1,3}\s*\/\d{1,2}/;
  const badIp = d.items.filter(i => [i.q, i.an, i.kp, ...(i.o || [])]
    .some(v => typeof v === 'string' && (ipBreak.test(v) || ipSpace.test(v))));
  check(`${label} IPv4 无断行/段内空格`, badIp.map(i => i.i), []);
}

// 2026-11-26：mock1/3/5 曾有 21 道选择题选项为空（截图清 o 或 OCR 把选项挤进题干），页面只剩 A/B/C/D 空框。
for (const [y, label] of [['mock1', '模拟卷（一）'], ['mock3', '模拟卷（三）'], ['mock5', '模拟卷（五）'], ['mock1019', '模拟卷（1019）'], ['mock2', '模拟卷（二）'], ['mock4', '模拟卷（四）'], ['mock6', '模拟卷（六）'], ['mock7', '模拟卷（七）'], ['mock8', '模拟卷（八）'], ['mock9', '模拟卷9'], ['mock10', '模拟卷10']]) {
  const d = J(`pwa/data/zt/zt_${y}.json`);
  const choices = d.items.filter(i => i.t === 1);
  check(`${label} 40道选择题选项均为4项非空`,
    choices.filter(i => i.o && i.o.length === 4 && i.o.every(x => String(x).trim())).length, 40);
  // 题干里不得残留挤成一行的 A./B./D. 选项文字
  const inline = choices.filter(i => /A[.．]\s*\S{1,250}?B[.．]/.test(i.q.replace(/<[^>]+>/g, '')) && /D[.．]/.test(i.q));
  check(`${label} 题干无挤行选项残留`, inline.map(i => i.i), []);
}
console.log(`\n结果: ${pass} / ${pass + fail}，${fail ? '有失败' : '全部通过'}`);
process.exit(fail ? 1 : 0);
