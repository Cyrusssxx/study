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
check('冲刺题总数 268（166 PDF + 5 教材补充 + 30 木子OS + 67 里昂预测）', data.questions.length, 268);
check('total 字段一致', data.total, 268);
check('id 唯一', new Set(data.questions.map(q => q.id)).size, 268);
check('题号连续 1..268', data.questions.every((q, i) => q.number === i + 1), true);
check('答案为 ABCD', data.questions.every(q => /^[ABCD]$/.test(q.answer)), true);
check('四选项非空', data.questions.every(q => ['A','B','C','D'].every(k => (q.options[k] || '').trim())), true);
check('题干非空', data.questions.every(q => (q.content || '').length > 8), true);
check('解析含正文', data.questions.every(q => /【解析】/.test(q.explanation || '')), true);
check('id 前缀 cc', data.questions.every(q => q.id.startsWith('cc_')), true);
const originCount = data.questions.reduce((m, q) => (m[q.origin_subject] = (m[q.origin_subject] || 0) + 1, m), {});
check('四科归属计数', originCount, { ds: 63, co: 63, os: 82, cn: 60 });
// 章名真源＝笔记 JSON（小节映射重建后章名按讲义口径，不再用旧 PDF 粗略章名）
const NOTE_CHAPTERS = {};
for (const subj of ['ds', 'co', 'os', 'cn']) {
  const N = JSON.parse(read(`pwa/data/notes/${subj}_notes.json`));
  NOTE_CHAPTERS[subj] = new Set(N.chapters.map(c => c.chapter));
}
check('章节归属合法', data.questions.every(q => NOTE_CHAPTERS[q.origin_subject]?.has(q.chapter)), true);
check('小节非空', data.questions.every(q => !!q.section), true);
check('上标保真', data.questions.find(q => q.number === 137).options.B.includes('<sup>24</sup>'), true);
check('跨页题 Q29 题干完整', /函数 F 如下所示/.test(data.questions.find(q => q.number === 29).content), true);
check('JSON indent2+LF+尾换行', raw.includes(Buffer.from('\r\n')) === false && raw.slice(-1).toString() === '\n', true);

// ---------- 木子 OS 选择题必刷 30 题 ----------
const BISHUA = data.questions.filter(q => q.source === '木子老师·OS选择题必刷');
check('必刷题 30 道', BISHUA.length, 30);
check('必刷题编号 172-201', BISHUA.map(q => q.number), Array.from({ length: 30 }, (_, i) => 172 + i));
check('必刷题 id 连续', BISHUA.map(q => q.id), Array.from({ length: 30 }, (_, i) => `cc_${String(172 + i).padStart(4, '0')}`));
check('必刷题均属 OS', BISHUA.every(q => q.origin_subject === 'os'), true);
check('必刷题来源统一', [...new Set(BISHUA.map(q => q.source))], ['木子老师·OS选择题必刷']);
check('必刷题答案表', BISHUA.map(q => q.answer).join(''), 'BABABDBDCDBABDCABBBACDBCBBAABD');
check('必刷题题干/选项/解析/考点非空', BISHUA.every(q => q.content.length > 8
  && ['A', 'B', 'C', 'D'].every(k => (q.options[k] || '').trim())
  && /【解析】/.test(q.explanation) && (q.kp_analysis || '').length > 40), true);
check('Q179 题表+答案甘特图', (() => {
  const q = data.questions.find(x => x.number === 179);
  return q.content.includes('data/dati_figs/bishua/muzi_os_choice_q8_table.png')
    && q.explanation.includes('data/dati_figs/bishua/muzi_os_choice_a8_gantt.png');
})(), true);
check('Q179 配图文件存在', ['muzi_os_choice_q8_table.png', 'muzi_os_choice_a8_gantt.png']
  .every(n => fs.existsSync(path.join(ROOT, 'pwa/data/dati_figs/bishua', n))), true);
check('刷题页显示来源徽章', /q\.source \? `<span class="quiz-src"/.test(read('pwa/quiz.html')), true);
check('错题本/搜索页同步来源徽章', ['pwa/wrong.html', 'pwa/search.html']
  .every(f => /q\.source \? `<span class="quiz-src"/.test(read(f))), true);

// ---------- 里昂408 冲刺预测 67 题 ----------
const LIANG = data.questions.filter(q => q.source === '里昂408·冲刺预测');
check('里昂预测题 67 道', LIANG.length, 67);
check('里昂题编号 202-268', LIANG.map(q => q.number), Array.from({ length: 67 }, (_, i) => 202 + i));
check('里昂题 id 连续', LIANG.map(q => q.id), Array.from({ length: 67 }, (_, i) => `cc_${String(202 + i).padStart(4, '0')}`));
check('里昂题四科分布', LIANG.reduce((m, q) => (m[q.origin_subject] = (m[q.origin_subject] || 0) + 1, m), {}), { ds: 17, co: 17, os: 11, cn: 22 });
check('里昂题答案表', LIANG.map(q => q.answer).join(''), 'BCCCBBAAADCBDCAABDBDCDDCDBBDDACDBDCBCCBCCCBBBBCADDCDACBACADDBBCBBCA');
check('里昂题题干/选项/解析/考点非空', LIANG.every(q => q.content.length > 8
  && ['A', 'B', 'C', 'D'].every(k => (q.options[k] || '').trim())
  && /【解析】/.test(q.explanation) && (q.kp_analysis || '').length > 40), true);
check('里昂题图表裁图存在', ['lian_ds_q4_tree.png','lian_ds_q11_union.png','lian_co_q27_tables.png',
  'lian_co_q29_pipeline.png','lian_co_q33_ioport.png','lian_co_q34_burst.png',
  'lian_cn_q62_dns_tree.png','lian_ds_bq2_btree.png','lian_cn_bq1_topo.png']
  .every(n => fs.existsSync(path.join(ROOT, 'pwa/data/dati_figs/liang408', n))), true);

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
