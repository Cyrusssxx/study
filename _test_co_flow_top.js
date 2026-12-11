// _test_co_flow_top.js —— 计组流程图专页回归（2026-12-05）
// 覆盖：ISA 说明卡置顶、讲义全部图解收录、map.html 双科流程图改造、首页入口与 SW 预缓存。
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = p => JSON.parse(read(p));

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok ? '' : ` (got ${JSON.stringify(got)} want ${JSON.stringify(want)})`));
  ok ? pass++ : fail++;
}

const flow = json('pwa/data/co_flow.json');
const groups = flow.groups;
const all = groups.flatMap(g => g.items);

check('标题为计组流程图速查', flow.title, '计算机组成原理 · 流程图速查');
check('首位是 ISA 专项分组', /^0 · ISA/.test(groups[0].name), true);
check('ISA 分组 4 张说明卡（均为 body 文本，无图）',
  [groups[0].items.length, groups[0].items.every(i => i.body && !i.src && !i.inline)], [4, true]);

const isaText = groups[0].items.map(i => i.body).join(' ');
check('ISA 说明覆盖作用 / 边界 / 六类约定 / 完整执行流程',
  ['软件与硬件的分界线', '不规定时钟周期', '指令格式', '寻址方式', '编译', '汇编',
    '链接 / 装载', '取指', '译码', '执行', '中断检测', '取指周期', '间址周期', '中断周期']
    .every(k => isaText.includes(k)), true);

const figs = all.filter(i => i.src || i.inline);
const imgs = figs.filter(i => i.src);
const inline = figs.filter(i => i.inline);
check('收录全部 62 张独立配图', imgs.length, 62);
check('收录 2 张讲义内联 figure', inline.length, 2);
check('图解总数 64', figs.length, 64);
check('副标题张数与实际图解数一致', flow.subtitle.includes(`全部 ${figs.length} 张讲义图解`), true);
check('所有独立图文件存在', imgs.every(i => fs.existsSync(path.join(ROOT, 'pwa', i.src))), true);
check('内联图都是 struct-fig', inline.every(i => /<figure class="struct-fig/.test(i.inline)), true);
check('每条都有 sec 且按 8 组归类',
  [all.every(i => /^\d+(\.\d+)*$/.test(i.sec || '')), groups.length], [true, 8]);
check('章组名覆盖第 1~7 章',
  groups.slice(1).map(g => g.name.slice(0, 1)), ['1', '2', '3', '4', '5', '6', '7']);
check('无重复 id 语义（同 sec 同标题不重复）',
  new Set(all.map(i => i.sec + '|' + i.n)).size, all.length);
check('JSON 格式 indent1 + LF + 尾换行', (() => {
  const raw = read('pwa/data/co_flow.json');
  return raw === JSON.stringify(flow, null, 1) + '\n' && !raw.includes('\r\n');
})(), true);

const mapHtml = read('pwa/map.html');
check('map.html 的流程图模式同时覆盖 os/co',
  /const IS_FLOW = \(\) => SUBJECT === 'os' \|\| SUBJECT === 'co'/.test(mapHtml), true);
check('按科目选择 flow 数据文件',
  /const FLOW_FILE = \(\) => SUBJECT === 'co' \? 'data\/co_flow\.json' : SUBJECT === 'cn' \? 'data\/cn_flow\.json' : 'data\/os_flow\.json'/.test(mapHtml), true);
check('说明卡走 body 分支', /it\.body\s*\n?\s*\? `<div class="fl-body">\$\{it\.body\}<\/div>`/.test(mapHtml), true);
check('跳回讲义链接用当前科目', /notes\.html\?subject=\$\{SUBJECT\}&goto=/.test(mapHtml), true);
check('map.html 无硬编码 os_flow.json 请求', !/fetch\('data\/os_flow\.json'\)/.test(mapHtml), true);

const indexHtml = read('pwa/index.html');
check('首页 CO 入口改为流程图',
  indexHtml.includes('<a href="map.html?subject=co" class="btn btn-map"')
    && /map\.html\?subject=co[\s\S]{0,120}🔀 流程图/.test(indexHtml), true);
check('首页 CO 数据通路图按钮已删除', !/🔗 数据通路图/.test(indexHtml), true);
check('首页考研冲刺计划板块已删除',
  !/🗓 考研冲刺计划/.test(indexHtml) && !/href="plan\.html"/.test(indexHtml), true);
check('首页卡片模板只剩 1 个科目循环模板 + 1 个大题模板',
  (indexHtml.match(/<div class="subject-card">/g) || []).length, 2);
check('co_flow.json 进 SW 数据预缓存',
  /DATA_PRECACHE = \[[\s\S]*?'data\/co_flow\.json'/.test(read('pwa/sw.js')), true);

console.log(`\n结果: ${pass} / ${pass + fail}${fail ? '，失败 ' + fail : '，全部通过'}`);
process.exit(fail ? 1 : 0);
