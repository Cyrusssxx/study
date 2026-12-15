// 提取 algo.html 主 <script>，用 stub DOM 跑真实渲染逻辑并断言。
// 校验：章节卡、标题层级、表格规则（左补 / 干净 / 原文降级）、真题·例题卡片、目录。
const fs = require('fs');
const os = require('os');
const path = require('path');
const NODE_ROOT = __dirname;

const html = fs.readFileSync(path.join(NODE_ROOT, 'pwa/algo.html'), 'utf8');
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const main = scripts[scripts.length - 1];

const store = {};
const localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
};
function mk(id) {
  return {
    id, _html: '', _text: '',
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, f) { f ? this._s.add(c) : this._s.delete(c); },
      contains(c) { return this._s.has(c); },
    },
    style: {}, offsetTop: 0, offsetHeight: 20, clientHeight: 400, scrollTop: 0,
    scrollTo() {},
    get innerHTML() { return this._html; }, set innerHTML(v) { this._html = v; },
    get textContent() { return this._text; }, set textContent(v) { this._text = String(v); },
    hidden: false, getAttribute() { return null; },
  };
}
const els = {};
const document = {
  getElementById: id => (els[id] || (els[id] = mk(id))),
  querySelectorAll: () => [], querySelector: () => null,
  documentElement: { classList: { add() {}, contains() { return false; } } },
};
const window = { addEventListener() {}, scrollTo() {}, scrollY: 0 };
const location = { hash: '', search: '', pathname: '/algo.html', href: 'https://x.test/algo.html' };
const dataUrl = path.join(NODE_ROOT, 'pwa/data/algo_notes.json');
const fetch = async () => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(dataUrl, 'utf8')) });
const IntersectionObserver = function () { this.observe = () => {}; };

// 播放器已抽到共享脚本：先把引擎注入同一作用域，再跑主脚本
eval(fs.readFileSync(path.join(NODE_ROOT, 'pwa/js/sort_demo.js'), 'utf8'));
eval(main.replace(/initAlgoAnnoIfReady\(\);\s*$/, 'globalThis.__p = loadAlgo();'));
globalThis.__p.catch(e => console.log('loadAlgo 抛错:', e.stack));
globalThis.__p.then(() => run());

let failed = 0;
function check(name, ok, extra) {
  if (!ok) failed++;
  console.log(`  ${ok ? '✅' : '❌'} ${name}${extra ? '  ' + extra : ''}`);
}
const cnt = (s, re) => (s.match(re) || []).length;

function run() {
  const algoBody = els.algoBody._html;
  const algoToc = els.algoToc._html;
  const algoMeta = els.algoMeta._text;
  // 调试用：把渲染结果落到系统临时目录，不污染仓库根
  fs.writeFileSync(path.join(os.tmpdir(), 'quiz408_algo_out.html'), algoBody);

  console.log('meta:', algoMeta.slice(0, 70), '\n');

  console.log('--- 结构 ---');
  check('章节卡片 = 6', cnt(algoBody, /class="algo-card"/g) === 6, String(cnt(algoBody, /class="algo-card"/g)));
  check('章标题 = 6', cnt(algoBody, /class="algo-ch-title"/g) === 6);
  /* 按标题层级标签计数（不变量）：与 strong/optional 分类无关，
     之前的「class="algo-h"」精确匹配会因重点标题加 algo-h-strong 而漏计 */
  check('h3/h4/h5 层级总数',
    [cnt(algoBody, /<h3 /g), cnt(algoBody, /<h4 /g), cnt(algoBody, /<h5 /g)]
      .join('/') === '27/87/31',
    [cnt(algoBody, /<h3 /g), cnt(algoBody, /<h4 /g), cnt(algoBody, /<h5 /g)].join('/'));
  /* 111 → 103：修复抽取损坏时删除了 8 个被误标成 code 的碎片 item
     （折半查找模板表 3 个 + 5 处被切开的散文续句）
     103 → 116：长代码块(≥28非空行,共13个)拆两块并排,每个产生2个 pre */
  /* 224 → 230：课堂练习 4.3.6 的 6 道例题补了代码实现（伪代码） */
  check('代码块 = 230', cnt(algoBody, /class="code-block algo-code"/g) === 230, String(cnt(algoBody, /class="code-block algo-code"/g)));
  check('拆块容器 = 23', cnt(algoBody, /class="algo-code-pair"/g) === 23, String(cnt(algoBody, /class="algo-code-pair"/g)));
  check('拆块 = 双pre且并排', cnt(algoBody, /class="algo-code-pair"><pre class="code-block algo-code">/g) === 23);
  check('目录链接 ≥ 104', (algoToc.match(/<a /g) || []).length >= 104, String((algoToc.match(/<a /g) || []).length));
  check('目录三级缩进 = 31', cnt(algoToc, /algo-toc-l5/g) === 31, String(cnt(algoToc, /algo-toc-l5/g)));

  console.log('--- 表格规则 ---');
  const nTbl = cnt(algoBody, /class="algo-tbl"/g);
  const nRaw = cnt(algoBody, /class="algo-raw/g);
  /* 10 → 11：新增折半查找「两种经典模板」表（原碎片化在 7 个 item 上，已重建） */
  check('表格渲染成功 = 11', nTbl === 11, String(nTbl));
  /* 讲义 PDF（E:/夸克/.../【一休】算法课程讲义.pdf）到手后，
     原 3 段列序错乱已按 PDF 文字层+视觉双重核对修复 → 降级段归零。 */
  check('原文降级段 = 0 (全部表格已可正常渲染)', nRaw === 0, String(nRaw));
  check('多行 pipe 段全覆盖 (表+降级 = 11)', nTbl + nRaw === 11, nTbl + '+' + nRaw);
  /* 左补恢复的关键表：首行必须有 1 个空 th（408题型/得分表/子序列表x2/图存储表） */
  const padHead = [...algoBody.matchAll(/<table class="algo-tbl"><tr><th>\s*<\/th>/g)].length;
  check('左补空表头表 = 5', padHead === 5, String(padHead));

  const tables = [...algoBody.matchAll(/<table class="algo-tbl">([\s\S]*?)<\/table>/g)].map(m => m[1]);
  const findTbl = kw => tables.find(s => s.includes(kw));
  const cols = s => (s.split('</tr>')[0].match(/<(?:th|td)>/g) || []).length;

  const tScore = findTbl('暴力解法');
  check('得分表: 3列 + 空表头 + 所花时间/得分', !!tScore && cols(tScore) === 3
    && /<th>\s*<\/th><th>所花时间<\/th><th>得分<\/th>/.test(tScore)
    && /优化解法/.test(tScore));
  const tType = findTbl('选择题 40 题');
  check('408题型表: 4列 + 空表头 + 分值/推荐时间行', !!tType && cols(tType) === 4
    && /<th>\s*<\/th><th>选择题 40 题<\/th>/.test(tType)
    && /分值/.test(tType) && /推荐时间/.test(tType));
  const tGraph = findTbl('邻接多重表');
  check('图存储表: 5列 + 空表头 + 有向图/无向图行', !!tGraph && cols(tGraph) === 5
    && /<th>\s*<\/th><th>邻接矩阵<\/th>/.test(tGraph)
    && /有向图/.test(tGraph) && /无向图/.test(tGraph));
  const tSub = findTbl('元素和最大值');
  check('子序列表: 3列 + 空表头 + i=0~i=3', !!tSub && cols(tSub) === 3
    && /<th>\s*<\/th><th>连续子序列<\/th><th>元素和最大值<\/th>/.test(tSub));

  /* 以下 2 张表由讲义 PDF 原文核实修复（原为列序错乱的降级段） */
  const tCmpl = findTbl('空间复杂度要求');
  check('复杂度要求表: 4列 + 题目描述/时间/空间/备注', !!tCmpl && cols(tCmpl) === 4
    && /<th>题目描述<\/th><th>时间复杂度要求<\/th><th>空间复杂度要求<\/th><th>备注<\/th>/.test(tCmpl)
    && /"时间上尽可能高效" |/.test(tCmpl.replace(/<\/td>/g, ' |')));
  check('复杂度要求表: 5 行数据完整（含 O(1) 与"无明确描述"行）', !!tCmpl
    && (tCmpl.match(/<tr>/g) || []).length === 6
    && /"空间复杂度为O\(1\)且时间上尽可能高效"/.test(tCmpl)
    && /严格限制空间，通常要求原地修改/.test(tCmpl)
    && /能实现即可/.test(tCmpl) && /重点考察逻辑实现/.test(tCmpl));
  /* 2026-10-11 用户重订表格：4 列改为「核心问题与依赖关系 / 最佳遍历方式（及原因）/ 信息传递方式（变量选择）」，
     并用 **重点**（alg-cell-key）标决策点、<br> 分行；表格内不出现星星 */
  const tVisit = findTbl('核心问题与依赖关系');
  check('例题遍历表: 4列 + 新表头（依赖关系/及原因/变量选择）', !!tVisit && cols(tVisit) === 4
    && /<th>例题<\/th><th>核心问题与依赖关系<\/th><th>最佳遍历方式（及原因）<\/th><th>信息传递方式（变量选择）<\/th>/.test(tVisit));
  check('例题遍历表: 4-1~4-6 六题齐全且遍历方式正确', !!tVisit
    && (tVisit.match(/<tr>/g) || []).length === 7
    && /4-1 求叶子数/.test(tVisit) && /4-6 平衡二叉树/.test(tVisit)
    && /任意遍历/.test(tVisit)
    && /必须后序遍历/.test(tVisit)
    && /层次结构 \/ 无间隙/.test(tVisit)
    && /结点值的有序性/.test(tVisit)
    && /先根\/后根，逐棵树处理/.test(tVisit));
  check('例题遍历表: 重点标记 = 主色加粗（不用星星）', !!tVisit
    && (tVisit.match(/class="algo-cell-key"/g) || []).length === 10
    && !/[★☆]/.test(tVisit)
    && (tVisit.match(/<br>/g) || []).length === 18);
  const tTpl = findTbl('模板二');
  check('模板对比表: 3列 + 对比项/模板一/模板二', !!tTpl && cols(tTpl) === 3
    && /<th>对比项<\/th><th>模板一：『等值判断』模板（优先使用）<\/th><th>模板二：『区间收敛』模板<\/th>/.test(tTpl));
  check('模板对比表: 6 行(表头+5 数据行) 标签齐全且各单元格归位（原碎片化已合并）', !!tTpl
    && (tTpl.match(/<tr>/g) || []).length === 6
    && ['适用场景', '查找成功', '查找失败', '循环条件', '边界更新']
      .every(k => new RegExp('<td>' + k + '<\\/td>').test(tTpl))
    && /查找一个确切的值，通常适合元素不重复。<\/td><td>查找满足条件的第一个或最后一个元素，元素可以重复。/.test(tTpl)
    && /while \(L &lt;= R\) \(区间没有元素时退出循环\)/.test(tTpl)
    && /while \(L &lt; R\) \(区间收敛为一个元素时退出循环\)/.test(tTpl)
    && /R = mid - 1 或 L = mid \+ 1 \(直接排除 mid \)/.test(tTpl)
    && /R = mid 或 L = mid \+ 1 \(可能不能排除 mid \)/.test(tTpl));
  /* 碎片拼回后不应再出现孤立的半句代码块 */
  check('无「j 向左）」孤立代码块', !/class="code-block algo-code">[^<]*j 向左/.test(algoBody));
  check('无「path 用于记录前驱结点」孤立代码块', !/class="code-block algo-code">[^<]*path 用于记录前驱结点/.test(algoBody));
  check('「i 向右或 j 向左」两句完整', (algoBody.match(/i 向右或/g) || []).length >= 2
    && (algoBody.match(/j 向左）/g) || []).length >= 2);
  check('「初始化路径数组 path 用于记录前驱结点」完整', (algoBody.match(/初始化路径数组 path 用于记录前驱结点。/g) || []).length === 2);

  console.log('--- 真题 / 例题卡片 ---');
  const nReal = cnt(algoBody, /class="algo-qa algo-qa-real"/g);
  const nEx = cnt(algoBody, /class="algo-qa algo-qa-eg"/g);
  check('真题卡 > 0', nReal > 0, String(nReal));
  check('例题卡 > 0', nEx > 0, String(nEx));
  check('「例：【2011年真题】」被识别', /algo-qa-real"><span class="algo-qa-badge">【2011年真题】/.test(algoBody));
  check('例题 2-1 被识别', /algo-qa-eg"><span class="algo-qa-badge">例题 2-1<\/span>/.test(algoBody));
  check('例题 2-6 被识别', /algo-qa-eg"><span class="algo-qa-badge">例题 2-6<\/span>/.test(algoBody));
  check('「例题 2-1」在 6 分钟内段落里被单独成卡',
    /<div class="algo-para">练习：请在 6 分钟内想出以下例题的直观做法（不考虑复杂度）<\/div>/.test(algoBody)
    && /例题 2-1/.test(algoBody));

  console.log('--- 题卡分区：题干醒目 / 解析沉底 ---');
  check('题干分区存在', cnt(algoBody, /class="algo-qa-stem"/g) > 0, String(cnt(algoBody, /class="algo-qa-stem"/g)));
  check('解析分区存在', cnt(algoBody, /class="algo-qa-ans"/g) > 0, String(cnt(algoBody, /class="algo-qa-ans"/g)));
  check('例子分区存在', cnt(algoBody, /class="algo-qa-ex"/g) > 0, String(cnt(algoBody, /class="algo-qa-ex"/g)));
  check('题干不残留标记后的冒号', !/class="algo-qa-stem">[：:]/.test(algoBody));
  check('题干排在解析之前', algoBody.indexOf('class="algo-qa-stem"') < algoBody.indexOf('class="algo-qa-ans"'));
  check('例题 2-1 题干独立可读', (() => {
    const i = algoBody.indexOf('<span class="algo-qa-badge">例题 2-1</span>');
    const seg = algoBody.slice(i, i + 600).replace(/<[^>]+>/g, '');
    return i >= 0 && /求是否存在值为 x 的元素/.test(seg) && !/^：/.test(seg.split('\n')[1] || '');
  })());
  const cssText = fs.readFileSync(path.join(NODE_ROOT, 'pwa/css/style.css'), 'utf8');
  check('题干样式定义（不加粗整段）', /\.algo-qa-stem \{[^}]*font-weight: 400;/s.test(cssText));
  check('解析弱化样式已定义', /\.algo-qa-ans \{[^}]*color: var\(--text-light\);[^}]*border-top: 1px dashed/s.test(cssText));

  console.log('--- 正文画重点（关键词 / 关键句高亮） ---');
  const nKeySent = cnt(algoBody, /class="algo-key-sentence"/g);
  const nKw = cnt(algoBody, /class="algo-kw"/g);
  check('关键句高亮 > 0', nKeySent > 0, String(nKeySent));
  check('关键词行内高亮 > 0', nKw > 0, String(nKw));
  /* 精确段落（练习：请在 6 分钟内…）不得被关键词包裹破坏（复杂度/做法已排除在词表外） */
  check('精确段落「练习：请在 6 分钟内…」保持原样',
    /<div class="algo-para">练习：请在 6 分钟内想出以下例题的直观做法（不考虑复杂度）<\/div>/.test(algoBody));

  console.log('--- 裸露 | 泄漏 ---');
  const paraTexts = [...algoBody.matchAll(/<div class="algo-para">([\s\S]*?)<\/div>/g)].map(m => m[1]);
  /* 不变量：多行 | 段绝不能漏进普通段落（会被当表格/原文块处理） */
  const multiRowLeak = paraTexts.filter(t => t.split('\n').filter(l => /\|/.test(l)).length > 1);
  check('无多行 | 段漏进段落', multiRowLeak.length === 0, String(multiRowLeak.length));
  /* 单行 | 行：多为 |A[i]| 绝对值记号 / data|link 结构体 / 残缺表行，保留原文是正确降级 */
  const singleLeak = paraTexts.filter(t => /\|/.test(t));
  console.log(`     ℹ️ 单行 | 段落 ${singleLeak.length} 处（绝对值记号、结构体字段、残缺表行，按原文保留）`);

  console.log('--- 章节习题卡（h4 习题 X-Y） ---');
  check('习题卡 = 37', cnt(algoBody, /class="algo-ex-card"/g) === 37, String(cnt(algoBody, /class="algo-ex-card"/g)));
  check('习题标题 badge = 37', cnt(algoBody, /class="[^"]*algo-ex-title/g) === 37, String(cnt(algoBody, /class="[^"]*algo-ex-title/g)));
  const ex410 = algoBody.indexOf('<h4 class="algo-h algo-ex-title" id="sec-101"');
  check('习题 4-1 的 sec-101 锚点保留', ex410 >= 0);
  const exSeg = algoBody.slice(ex410, ex410 + 5000).replace(/<[^>]+>/g, '');
  check('习题 4-1 题干在卡片里', /有 n 个结点的完全二叉树/.test(exSeg));
  check('习题 4-1 解析分区存在',
    /<h4 class="algo-h algo-ex-title" id="sec-101"[\s\S]*?<div class="algo-ex-ans">/.test(algoBody));
  check('习题 4-1 解析沉底非题干',
    (() => {
      const card = algoBody.slice(ex410, algoBody.indexOf('</div></div>', ex410) + 12);
      const stem = card.indexOf('class="algo-ex-stem"');
      const ans = card.indexOf('class="algo-ex-ans"');
      return stem >= 0 && ans > stem && /【解析】/.test(card.slice(ans));
    })());
  check('习题卡样式已定义', /\.algo-ex-card \{[^}]*border-left: 4px solid var\(--primary\)/s.test(cssText)
    && /\.algo-ex-ans \{[^}]*border-top: 1px dashed/s.test(cssText));
  check('习题卡不新增 data-blk 锚点', !/class="algo-ex-card"[^>]*data-blk/.test(algoBody));

  console.log('--- 课堂练习代码实现 + 目录三星 ---');
  check('课堂练习代码卡 = 6', cnt(algoBody, /class="algo-qa-code"/g) === 6, String(cnt(algoBody, /class="algo-qa-code"/g)));
  check('代码标签 = 6', cnt(algoBody, />代码实现（伪代码）<\/div>/g) === 6);
  check('叶子结点代码在 4-1 卡内',
    (() => {
      const i = algoBody.indexOf('class="algo-qa-badge">例题 4-1<');
      return i >= 0 && /leaf_count\+\+/.test(algoBody.slice(i, i + 4000));
    })());
  check('平衡二叉树代码在代码卡内',
    /class="algo-qa-code"[\s\S]{0,900}bool isBalanced\(BTNode \*p, int \*height\)/.test(algoBody));
  check('分析文字进弱化区（不再混在题干）',
    /class="algo-qa-ex">[\s\S]{0,120}遍历方式选择/.test(algoBody));
  const nStar = cnt(algoToc, /class="algo-toc-ex">★★★</g);
  check('目录三星 > 0', nStar > 0, String(nStar));
  check('课堂练习目录项带三星',
    /4\.3\.6 课堂练习[\s\S]{0,80}algo-toc-ex/.test(algoToc));
  check('三星样式已定义', /\.algo-toc-ex \{[^}]*color: #faad14/s.test(cssText));

  console.log('--- 课堂练习决策总表位置 ---');
  const guide = algoBody.indexOf('逐一分析每个例题');
  const decisionTbl = algoBody.indexOf('决策总表', guide);
  const firstExCard = algoBody.indexOf('class="algo-qa-badge">例题 4-1<', guide);
  check('决策总表在引导句之后', guide >= 0 && decisionTbl > guide);
  check('决策总表在例题 4-1 之前', firstExCard > decisionTbl);
  check('决策总表渲染成 algo-tbl',
    /决策总表[\s\S]{0,200}<table class="algo-tbl">/.test(algoBody));
  check('决策总表只出现一次', cnt(algoBody, /决策总表/g) === 1);

  console.log(`\n=== 汇总：表格 ${nTbl} / 原文降级 ${nRaw} / 真题卡 ${nReal} / 例题卡 ${nEx} / 习题卡 ${cnt(algoBody, /class="algo-ex-card"/g)} / 段落 ${cnt(algoBody, /class="algo-para"/g)} ===`);
  console.log(failed ? `\n❌ ${failed} 项失败` : '\n✅ 全部通过');
  process.exit(failed ? 1 : 0);
}
