/* 冲刺题刷题回归：数据完整性 + 独立题库隔离 + 四科章节树 + 首页入口 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, '| got', JSON.stringify(got), 'want', JSON.stringify(want)); }
}

// ---------- 数据 ----------
const raw = fs.readFileSync(path.join(ROOT, 'pwa/data/chongci.json'));
const data = JSON.parse(raw.toString('utf8'));
check('冲刺题总数 166', data.questions.length, 166);
check('total 字段一致', data.total, 166);
check('id 唯一', new Set(data.questions.map(q => q.id)).size, 166);
check('题号连续 1..166', data.questions.every((q, i) => q.number === i + 1), true);
check('答案为 ABCD', data.questions.every(q => /^[ABCD]$/.test(q.answer)), true);
check('四选项非空', data.questions.every(q => ['A','B','C','D'].every(k => (q.options[k] || '').trim())), true);
check('题干非空', data.questions.every(q => (q.content || '').length > 8), true);
check('解析含正文', data.questions.every(q => /【解析】/.test(q.explanation || '')), true);
check('id 前缀 cc', data.questions.every(q => q.id.startsWith('cc_')), true);
const originCount = data.questions.reduce((m, q) => (m[q.origin_subject] = (m[q.origin_subject] || 0) + 1, m), {});
check('四科归属计数', originCount, { ds: 46, co: 46, os: 41, cn: 33 });
const CHAPTERS = {
  ds: ['第1章 绪论','第2章 线性表','第3章 栈、队列和数组','第4章 串','第5章 树与二叉树','第6章 图','第7章 查找','第8章 排序'],
  co: ['第1章 计算机系统概述','第2章 数据的表示和运算','第3章 存储系统','第4章 指令系统','第5章 中央处理器','第6章 总线','第7章 输入/输出系统'],
  os: ['第1章 计算机系统概述','第2章 进程与线程','第3章 内存管理','第4章 文件管理','第5章 输入/输出管理'],
  cn: ['第1章 计算机网络体系结构','第2章 物理层','第3章 数据链路层','第4章 网络层','第5章 传输层','第6章 应用层']
};
check('章节归属合法', data.questions.every(q => CHAPTERS[q.origin_subject]?.includes(q.chapter)), true);
check('小节非空', data.questions.every(q => !!q.section), true);
check('上标保真', data.questions.find(q => q.number === 137).options.B.includes('<sup>24</sup>'), true);
check('跨页题 Q29 题干完整', /函数 F 如下所示/.test(data.questions.find(q => q.number === 29).content), true);
check('JSON indent2+LF+尾换行', raw.includes(Buffer.from('\r\n')) === false && raw.slice(-1).toString() === '\n', true);

// ---------- 后端隔离 ----------
const be = read('pwa/js/backend.js');
check('EXTRA_BANKS 只挂 cc', /const EXTRA_BANKS = \{\s*cc: \{ name: '王道冲刺166题', json: 'chongci\.json' \}\s*\};/.test(be), true);
check('bankOf 合并查找', /function bankOf\(key\) \{ return SUBJECTS\[key\] \|\| EXTRA_BANKS\[key\] \|\| null; \}/.test(be), true);
check('四科 SUBJECTS 未加 cc', !/const SUBJECTS = \{[\s\S]*?\n\};/.exec(be)[0].includes('cc:'), true);
check('loadQuestions 走 bankOf', /fetch\(`data\/\$\{bankOf\(key\)\.json\}`\)/.test(be), true);
check('questions 路由放行 cc', /if \(!isAll && !bankOf\(subject\)\)/.test(be), true);
check('ccsubject 二次收窄', /qs\.filter\(q => q\.origin_subject === ccOrigin\)/.test(be), true);
check('统计循环仍仅四科', (be.match(/for \(const key of Object\.keys\(SUBJECTS\)\)/g) || []).length >= 1, true);

// ---------- 刷题页 ----------
const quiz = read('pwa/quiz.html');
check('IS_CC 定义', /const IS_CC = SUBJECT === 'cc';/.test(quiz), true);
check('独立章节树入口', /\} else if \(IS_CC\) \{\s*await loadChongciChapterTree\(\);/.test(quiz), true);
check('章节树直接读 chongci.json', /fetch\('data\/chongci\.json'\)/.test(quiz), true);
check('四科分组顺序', /const ORDER = \{ ds: 0, co: 1, os: 2, cn: 3 \};/.test(quiz), true);
check('分组 key 映射回 cc', /groups\[origin\] = \{ key: 'cc', origin,/.test(quiz), true);
check('章节链接 origin 用裸科目码', /data-origin="\$\{linkOrigin\}"/.test(quiz), true);
check('章节链接带 ccsubject', /if \(origin\) url \+= `&ccsubject=\$\{encodeURIComponent\(origin\)\}`;/.test(quiz), true);
check('页内定位按 origin 匹配', /q\.origin_subject === CHAPTER_ORIGIN/.test(quiz), true);
check('树高亮限定科目组', /tree-subject\[data-origin=/.test(quiz), true);
check('标题为冲刺题', /IS_CC \? '王道冲刺166题'/.test(quiz), true);

// ---------- 首页 / SW ----------
const index = read('pwa/index.html');
check('首页冲刺卡片', /🚀 冲刺题刷题/.test(index), true);
check('入口 subject=cc', /quiz\.html\?subject=cc&mode=sequential/.test(index), true);
const sw = read('pwa/sw.js');
check('SW 预缓存 chongci.json', /'data\/chongci\.json'/.test(sw), true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
