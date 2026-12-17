// 166 冲刺题「只看冷门考点」模式回归测试
//
// 需求：收集 CO/CN/OS 真题出现<=1次（含从未考过）的冷门考点，支持在 166 里筛选。
// 口径：三级小节在 2009-2026 真题选择题出现次数 <=1（tools/build_cold_tags.py 打标）。
// 落点：chongci.json 的 cold/cold_freq 字段 + backend questions 路由 mode=cold
//       + quiz.html 练习设置弹窗 cold 开关（仅 IS_CC 显示）。
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_quiz_cold.js
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const QUIZ_SRC = fs.readFileSync(path.join(ROOT, 'pwa/quiz.html'), 'utf8');
const BACKEND_SRC = fs.readFileSync(path.join(ROOT, 'pwa/js/backend.js'), 'utf8');
const CC = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/chongci.json'), 'utf8'));

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}

console.log('--- 一、打标数据 ---');
const TAGGED = ['co', 'cn', 'os'];
const cold = CC.questions.filter(q => q.cold === true);
const coCold = cold.filter(q => q.origin_subject === 'co');
const cnCold = cold.filter(q => q.origin_subject === 'cn');
const osCold = cold.filter(q => q.origin_subject === 'os');
check('冷门题共 90 题', cold.length, 90);
check('CO 冷门 28 题', coCold.length, 28);
check('CN 冷门 28 题', cnCold.length, 28);
check('OS 冷门 34 题', osCold.length, 34);
check('冷门全为 CO/CN/OS', cold.every(q => TAGGED.includes(q.origin_subject)), true);
check('非 CO/CN/OS 无 cold 字段', CC.questions.filter(q => !TAGGED.includes(q.origin_subject)).every(q => q.cold === undefined), true);
check('cold_freq 均为 0 或 1', cold.every(q => q.cold_freq === 0 || q.cold_freq === 1), true);
check('非冷门 CO/CN/OS 均 cold=false', CC.questions.filter(q => TAGGED.includes(q.origin_subject) && q.cold !== true).every(q => q.cold === false), true);
check('cold_freq 与 cold 一致（freq<=1 即 cold）',
  CC.questions.filter(q => TAGGED.includes(q.origin_subject)).every(q => q.cold === (q.cold_freq <= 1)), true);

console.log('--- 二、后端 mode=cold ---');
check('questions 路由有 cold 分支', /\}\s*else if \(mode === 'cold'\)[\s\S]{0,300}q\.cold === true/.test(BACKEND_SRC), true);
check('cold 分支在 favorite 之前', BACKEND_SRC.indexOf("mode === 'cold'") < BACKEND_SRC.indexOf("mode === 'favorite'"), true);

console.log('--- 三、前端练习设置开关 ---');
check('modeNames 有 cold', /'cold':\s*'只看冷门考点'/.test(QUIZ_SRC), true);
check('switchableModes 仅 IS_CC 加 cold', /function switchableModes\(\)[\s\S]{0,120}IS_CC[\s\S]{0,120}'cold'/.test(QUIZ_SRC), true);
check('renderModeSwitch 用 switchableModes', /function renderModeSwitch\(\)[\s\S]{0,200}const modes = switchableModes\(\)/.test(QUIZ_SRC), true);
check('switchPracticeMode 校验用 switchableModes', /!switchableModes\(\)\.includes\(m\)/.test(QUIZ_SRC), true);
check('章节树 cold 过滤', /MODE === 'cold' && q\.cold !== true/.test(QUIZ_SRC), true);
check('cold 空态文案', /MODE === 'cold' \? '该章节没有冷门考点题/.test(QUIZ_SRC), true);
check('cold 空态链接回全部冷门', /quiz\.html\?subject=cc&mode=cold/.test(QUIZ_SRC), true);
check('热切换重载章节树', /m === 'cold' \|\| prevMode === 'cold'/.test(QUIZ_SRC), true);
check('冷门树链接文字', /MODE === 'cold' \? '全部冷门考点' : '全部冲刺题'/.test(QUIZ_SRC), true);

console.log(`--- 结果: ${pass} 通过 ${fail} 失败 ---`);
process.exit(fail ? 1 : 0);
