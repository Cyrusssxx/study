/* 知识对比表页回归：专题表数据 / 四科入口 / SW 清单 / jsdom 实际渲染 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok ? '' : `  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`}`);
  ok ? pass++ : fail++;
}
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

const extra = JSON.parse(read('pwa/data/compare_extra.json'));
const cards = JSON.parse(read('pwa/data/cards.json'));
const index = read('pwa/index.html');
const style = read('pwa/css/style.css');
const sw = read('pwa/sw.js');
const html = read('pwa/compare.html');
const js = read('pwa/js/compare.js');

console.log('--- 一、专题表数据 ---');
check('专题表 109 张', extra.tables.length, 109);
check('四科都有专题或表格卡', ['os', 'co', 'ds', 'cn'].every(s =>
  extra.tables.some(t => t.subject === s) || (cards.cards[s] || []).some(c => c.tables && c.tables.length)), true);
const ids = extra.tables.map(t => t.id);
check('表 id 唯一', new Set(ids).size, ids.length);
check('四科专题表数 CO30/OS29/DS20/CN30',
  ['co', 'os', 'ds', 'cn'].map(s => extra.tables.filter(t => t.subject === s).length), [30, 29, 20, 30]);
check('ISA 界面表存在', ids.includes('co_isa_boundary'), true);
check('虚拟存储分工表存在', ids.includes('os_vmem_responsibility'), true);
check('微程序四问表存在', ids.includes('co_microprogram_4q'), true);
check('inode 对比记忆表存在', ids.includes('os_inode_vs_pagetable'), true);
check('DS 易错表齐全', ['ds_list_bounds', 'ds_stack_queue', 'ds_tree_traps', 'ds_graph_traps', 'ds_shortest_path_algorithms', 'ds_sort_traps'].every(id => ids.includes(id)), true);
const spTbl = extra.tables.find(t => t.id === 'ds_shortest_path_algorithms');
check('最短路分工表 6 行且不超纲', spTbl.rows.length === 6
  && !/Bellman|SPFA|负权回路/.test(JSON.stringify(spTbl)), true);
check('最短路表覆盖 BFS / Dijkstra / Floyd / DFS / MST / 拓扑排序',
  ['BFS', 'Dijkstra', 'Floyd', 'DFS', 'Prim / Kruskal', '拓扑排序']
    .every(k => spTbl.rows.some(r => r[0] === k)), true);
check('CN 易错表齐全', ['cn_layer_device', 'cn_gbn_sr', 'cn_tcp_cc', 'cn_ipv4_traps', 'cn_calc_traps'].every(id => ids.includes(id)), true);
check('每张表头/行列数一致', extra.tables.every(t => t.rows.every(r =>
  Array.isArray(r) && r.length === t.headers.length)), true);
const inodeTbl = extra.tables.find(t => t.id === 'os_inode_vs_pagetable');
check('OS inode 表 8 行四字格', inodeTbl.rows.length, 8);
check('inode 对比表英文缩写转中文（无 VPN/PFN/PTE 裸缩写）',
  !/VPN|PFN|PTE/.test(JSON.stringify({ rows: inodeTbl.rows, note: inodeTbl.note })), true);
check('inode 对比表有「页表项（4B）」与 inode 解释',
  inodeTbl.rows.some(r => r[0] === '页表项（4B）') && inodeTbl.note.includes('inode（索引节点）'), true);
check('inode 对比表带三组结构（页表项 / inode / TLB）', inodeTbl.structs.length, 3);
check('TLB 结构写明页号 → tag + 组号', JSON.stringify(inodeTbl.structs).includes('tag + 组号'), true);
check('compare_extra.json 保持 indent2 + LF + 尾换行', (() => {
  const b = fs.readFileSync(path.join(ROOT, 'pwa/data/compare_extra.json'));
  return b.includes(Buffer.from('\r\n')) === false && b[b.length - 1] === 0x0a
    && read('pwa/data/compare_extra.json').includes('  "tables": [');
})(), true);
const cnText = JSON.stringify(extra.tables.filter(t => t.subject === 'cn'));
check('CN 缩写大写（GBN/SR/ACK/TCP/UDP/MAC/IP）', /GBN|SR|ACK|TCP|UDP|MAC|IP/.test(cnText), true);
check('CN 无小写 tcp/udp/ack/mac', /\b(tcp|udp|ack|mac)\b/.test(cnText), false);

const micro = JSON.stringify(extra.tables.find(t => t.id === 'co_microprogram_4q'));
check('缩写该大写的全大写（无小写 mm/rom/ram/pc/mdr/ir/cmdr）',
  /\b(mm|rom|ram|pc|mdr|ir|cmdr)\b/.test(micro), false);
check('Q 编号大写', /Q421|Q405|Q423/.test(micro), true);
check('μPC / μIR 保留小写 μ 且大写 PC/IR', micro.includes('μPC') && micro.includes('μIR'), true);
check('JSON 不内嵌 style 标签', /<style\b/i.test(read('pwa/data/compare_extra.json')), false);
check('FAT 三张表已加入', ['fat_layout', 'fat_entry', 'fat_calc'].every(id => ids.includes(id)), true);
check('CB vs DB 对照表已加入', ids.includes('co_bus_cb_vs_db'), true);
check('I/O 三方式对照表已加入', ids.includes('co_io_three_modes'), true);
const allText = JSON.stringify(extra.tables);
check('CO 数据通路 / I/O 缺口已补齐', ['co_datapath_types', 'co_micro_vs_hardwire',
  'co_io_interface_func', 'co_io_addr_modes', 'co_int_vector', 'co_dma_bus_modes',
  'co_dma_disk_stages', 'co_imm_traps'].every(id => ids.includes(id)), true);
check('DMA 三种总线占用方式齐全', ['停止 CPU 访存', '周期挪用', '交替访存']
  .every(k => JSON.stringify(extra.tables.find(t => t.id === 'co_dma_bus_modes').rows).includes(k)), true);
check('imm 两个常错已落表', ['imm 没有乘指令长度', '没有符号扩展']
  .every(k => allText.includes(k)), true);
check('imm 常错口径已落表', allText.includes('先把 imm 按字长 / 编址单位换算成实际字节偏移')
  && allText.includes('先符号扩展到位宽再运算'), true);
check('OS 文件系统 / 磁盘缺口已补齐', ['os_find_vs_read_dentry', 'os_inode_num_limit',
  'os_unix_access_path', 'os_pte_addr_calc', 'os_disk_boot_format', 'os_spooling',
  'os_cache_vs_buffer', 'os_file_alloc_compare'].every(id => ids.includes(id)), true);
check('用户关键等式已落表', ['地址项 = 盘块号 = 磁盘地址位数', '索引块类比多级页表',
  '查找文件 = 查找目录项 = 查找 FCB', '页表起始地址 + 页号 × 页表项大小']
  .every(k => allText.includes(k)), true);
check('CSMA 时间计算已补', ids.includes('cn_csma_timing') && allText.includes('2τ'), true);
check('CO 指令/存储/总线缺口已补齐', ['co_instr_cycle', 'co_addr_modes',
  'co_cache_mapping', 'co_virtual_mem', 'co_bus_arbitration', 'co_bus_timing',
  'co_cisc_risc', 'co_num_encoding', 'co_pipeline_hazard'].every(id => ids.includes(id)), true);
check('OS 调度/同步/内存缺口已补齐', ['os_sched_algo', 'os_sync_mutex', 'os_deadlock',
  'os_page_replace', 'os_mem_alloc', 'os_disk_schedule', 'os_proc_state']
  .every(id => ids.includes(id)), true);
check('CN/DS 剩余缺口已补齐', ['cn_tcp_handshake', 'cn_route_proto', 'cn_ethernet_wlan',
  'ds_linked_list', 'ds_hash', 'ds_heap', 'ds_kmp', 'ds_huffman', 'ds_topo_aoe']
  .every(id => ids.includes(id)), true);
check('全部表行列一致', extra.tables.every(t => t.rows.every(r =>
  Array.isArray(r) && r.length === t.headers.length)), true);
check('全部 emphasis 命中正文', extra.tables.every(t => {
  const text = JSON.stringify(t.headers) + JSON.stringify(t.rows);
  return (t.emphasis || []).every(k => text.includes(k));
}), true);
check('四科最后空白点已补齐', ['co_overflow', 'co_ieee754', 'co_check_codes', 'co_mem_expand',
  'os_page_table_types', 'os_thrashing', 'cn_cidr_nat', 'cn_flow_vs_congestion',
  'ds_traversal', 'ds_sort_stability', 'ds_btree_vs_bplus'].every(id => ids.includes(id)), true);
check('OS 进程线程 / 作业进程关系表已补',
  ['os_process_vs_thread', 'os_job_vs_process'].every(id => ids.includes(id)), true);
check('关系表关键口径落表', ['资源分配的基本单位', 'CPU 调度的基本单位', 'TCB',
  '后备队列', '作业调度', '进程调度', 'PCB'].every(k => allText.includes(k)), true);

check('DS 五大疑问点已补', ['ds_adjacency_compare', 'ds_loser_tree', 'ds_union_find',
  'ds_bplus_role', 'ds_redblack_tree'].every(id => ids.includes(id)), true);

check('I/O 表三列齐全', ['程序查询 / 定时轮询', '程序中断 I/O', 'DMA']
  .every(k => extra.tables.find(t => t.id === 'co_io_three_modes').headers.includes(k)), true);
check('无用屏蔽字矩阵表卡已删', !cards.cards.co.some(c => c.id === 'co_tbl_7_3'), true);
check('讲义里的屏蔽字例题仍保留', /表7.1 中断源对应的中断屏蔽字/.test(read('pwa/data/notes/co_notes.json')), true);
check('CB vs DB 表四说法齐全', ['I. 存储器和 I/O 设备的地址信息', 'II. 时序信号', 'III. 响应信号', 'IV. 存储器中存放的数据']
  .every(k => JSON.stringify(extra.tables.find(t => t.id === 'co_bus_cb_vs_db').rows).includes(k)), true);
check('图谱表已加入且无重复 RIP/OSPF/BGP',
  extra.tables.filter(t => t.id.startsWith('cn_graph_')).length === 19
  && !extra.tables.some(t => t.id === 'cn_graph_09'), true);
check('TCP/UDP 表首行是常见封装协议且按载体分列',
  (() => {
    const t = extra.tables.find(x => x.id === 'cn_graph_06');
    const r = t && t.rows[0];
    return !!r && r[0] === '常见封装协议'
      && ['HTTP', 'FTP', 'SMTP', 'BGP'].every(k => r[1].includes(k))
      && ['DNS', 'DHCP', 'TFTP', 'SNMP', 'RIP'].every(k => r[2].includes(k))
      && r[1].includes('区域传送');
  })(), true);
check('新表都有重点词字段', extra.tables.filter(t => t.id.startsWith('cn_graph_') || t.id.startsWith('fat_'))
  .every(t => Array.isArray(t.emphasis) && t.emphasis.length > 0), true);
check('高亮照搬笔记页四色 + 文本偏移自愈，不存行号',
  js.includes("'quiz408_compare_hl_v1'")
  && js.includes("['yellow', 'green', 'blue', 'pink']")
  && js.includes("'note-hl note-hl-'") && js.includes('offsetInRoot')
  && !/hl_\w*line|lineNo|startLine/.test(js), true);
check('页面提供四色工具条样式；无「清除本科目高亮」按钮',
  !html.includes('id="cmpHlClear"') && !html.includes('清除本科目高亮')
  && !html.includes('id="cmpHlBtn"') && !js.includes('cmpHlClear')
  && /\.hl-toolbar\s*\{/.test(style) && /\.note-hl-yellow\s*\{/.test(style), true);

console.log('--- 二、表格卡家底 ---');
const tableCards = ['os', 'co', 'ds', 'cn'].map(s =>
  ({ s, n: (cards.cards[s] || []).filter(c => c.tables && c.tables.length).length }));
check('四科表格卡数量', tableCards.map(x => x.s + ':' + x.n), ['os:20', 'co:22', 'ds:25', 'cn:29']);
check('表格卡合计 96 组', tableCards.reduce((n, x) => n + x.n, 0), 96);
check('冒险表 6 张绿底重点格已保留（每张 2 处，共 12）',
  ['co_tbl_5_6_1', 'co_tbl_5_6_2'].reduce((n, id) => {
    const c = cards.cards.co.find(x => x.id === id);
    return n + (c ? c.tables.reduce((m, t) => m + ((t.html || '').match(/tcell-hl/g) || []).length, 0) : 0);
  }, 0), 12);
check('对比表页定义绿底重点格样式（含深色态）',
  /\.cmp-table td\.tcell-hl\s*\{/.test(html) && /\.dark \.cmp-table td\.tcell-hl\s*\{/.test(html), true);
const vmem = extra.tables.find(x => x.id === 'os_vmem_responsibility');
check('虚实分工表扩充为 8 行 4 列', vmem.rows.length === 8
  && vmem.headers.length === 4 && vmem.rows.every(r => r.length === 4), true);
check('分工表含页表管理 / 权限检查 / TLB 三行',
  ['页表管理', '权限检查', 'TLB 查询'].every(k => vmem.rows.some(r => r[0] === k)), true);
check('专题表按「易错优先」排序（JS 含排序逻辑）',
  /(a|b)\.tag === '易错'/.test(js) && /\.sort\(function \(a, b\)/.test(js), true);
check('专题表已支持红蓝双色重点', /cmp-warn/.test(js) && /\.cmp-warn\s*\{/.test(html)
  && extra.tables.some(t => (t.warn || []).length > 0), true);
check('全部 warn 词命中正文', extra.tables.every(t => {
  const text = (t.headers || []).concat([].concat.apply([], t.rows || [])).join(' ');
  return (t.warn || []).every(k => text.includes(k));
}), true);
check('专题表按章节分组（不再单列「专题对比表」大组）',
  js.includes('function chapterKey') && !js.includes("'cmp-g-featured'"), true);

console.log('--- 三、首页入口 / 样式 / SW ---');
check('首页每科动态生成 compare 链接', index.includes('href="compare.html?subject=${key}"'), true);
check('链接文案为知识对比表', index.includes('📊 知识对比表'), true);
check('首页按钮样式存在', /\.btn-compare\s*\{/.test(style) && /\.btn-compare:hover\s*\{/.test(style), true);
const app = sw.match(/const APP_PRECACHE = \[([\s\S]*?)\];/)[1];
const data = sw.match(/const DATA_PRECACHE = \[([\s\S]*?)\];/)[1];
check('SW 预缓存 compare.html', app.includes("'compare.html'"), true);
check('SW 预缓存 js/compare.js', app.includes("'js/compare.js'"), true);
check('SW 预缓存 data/compare_extra.json', data.includes("'data/compare_extra.json'"), true);
check('页面加载 compare.js', html.includes('src="js/compare.js"'), true);
check('脚本读取两个真源', js.includes("data/cards.json") && js.includes("data/compare_extra.json"), true);
check('对比表有复用顶栏（navbar + 夜间开关 + common.js）',
  /<nav class="navbar">/.test(html) && html.includes('id="darkSwitch"')
  && html.includes('src="js/common.js"'), true);
check('目录为文档流内固定侧栏、不悬浮不半透明', /\.cmp-layout\s*\{[^}]*display: flex/.test(html)
  && /\.cmp-toc\s*\{[^}]*position: sticky/.test(html)
  && !/backdrop-filter: blur/.test(html), true);
check('目录随滚动自动展开并高亮小节', js.includes('syncTocFollow')
  && js.includes('cmp-toc-ch') && js.includes('cmp-toc-sub')
  && html.includes('cmp-toc-arrow'), true);
check('收起按钮在目录头内、正文侧另有展开入口，不用细轨+×',
  html.includes('id="cmpTocToggle"') && html.includes('id="cmpTocOpen"')
  && !html.includes('cmp-toc-rail') && !html.includes('cmp-toc-close'), true);
check('目录标签去重函数存在', /function tocLabel\s*\(/.test(js), true);
check('目录在正文左侧', html.indexOf('id="cmpToc"') < html.indexOf('class="cmp-wrap"'), true);
check('收起后保留细轨、展开箭头不消失', /\.cmp-toc:not\(\.open\)\s*\{[^}]*flex-basis:\s*30px/.test(html), true);
check('目录标签蓝色样式存在', /\.cmp-toc-tag\s*\{[^}]*color:\s*var\(--primary\)/.test(html), true);

console.log('--- 四、jsdom 渲染 ---');
(async () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(html, { url: 'https://example.test/compare.html?subject=co', runScripts: 'outside-only' });
  const w = dom.window;
  /* 预置旧格式高亮（表 ID + 原文 + 出现序号），验证还原时自动升级为四色偏移格式 */
  w.localStorage.setItem('quiz408_compare_hl_v1', JSON.stringify([
    { id: 'co_microprogram_4q', quote: '控制存储器', nth: 0 }
  ]));
  w.fetch = url => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(url.includes('cards.json') ? cards : extra)
  });
  /* jsdom 的 Range 没有布局，补一个只供工具条定位用 */
  w.Range.prototype.getBoundingClientRect = () => ({ top: 100, left: 100, width: 50, height: 20 });
  w.eval(js);
  await new Promise(r => setTimeout(r, 80));
  const d = w.document;
  check('页签 4 个', d.querySelectorAll('#cmpTabs button').length, 4);
  check('默认按 URL 打开 CO', d.getElementById('cmpTitle').textContent, '计算机组成原理 · 知识对比表');
  check('专题表 30 张（CO）', d.querySelectorAll('.cmp-featured').length, 30);
  check('四问表已渲染并默认展开', d.querySelector('.cmp-featured details, .cmp-featured')?.open, true);
  check('四问表 4 行', d.querySelector('[data-cmp-id="co_microprogram_4q"] tbody').children.length, 4);
  check('表格卡组已渲染', d.querySelectorAll('.cmp-item').length > 20, true);
  check('所有表默认展开', Array.from(d.querySelectorAll('.cmp-item')).every(x => x.hasAttribute('open')), true);
  check('每张表都有目录锚点 id', Array.from(d.querySelectorAll('.cmp-item')).every(x => /^cmp-it-\d+$/.test(x.id)), true);
  check('目录含所有表的小节入口', d.querySelectorAll('.cmp-toc-sub').length,
    d.querySelectorAll('.cmp-item').length);
  check('目录大章数 = 分组数', d.querySelectorAll('.cmp-toc-ch').length, d.querySelectorAll('.cmp-group').length);
  check('目录默认只展开第一个大章', d.querySelectorAll('.cmp-toc-ch:not(.collapsed)').length, 1);
  check('专题表分到各章（无「专题对比表」独立组）',
    Array.from(d.querySelectorAll('.cmp-group-title')).every(x => !x.textContent.includes('专题对比表')), true);
  check('红蓝双色重点都渲染出来', d.querySelectorAll('.cmp-featured .cmp-key').length > 20
    && d.querySelectorAll('.cmp-featured .cmp-warn').length > 0, true);
  check('目录小节指向存在的表', Array.from(d.querySelectorAll('.cmp-toc-sub'))
    .every(b => !!d.getElementById(b.dataset.goto)), true);
  check('目录标签不重复叠字', Array.from(d.querySelectorAll('.cmp-toc-sub, .cmp-toc-ch'))
    .every(b => { const t = b.textContent.trim(); return !/(.+?)\s*·\s*\1/.test(t); }), true);
  check('正文表格卡标题不重复叠字', Array.from(d.querySelectorAll('.cmp-item-title'))
    .every(b => { const t = b.textContent.trim(); return !/(.+?)\s*·\s*\1/.test(t); }), true);
  check('章名显示在分组标题里', Array.from(d.querySelectorAll('.cmp-toc-ch'))
    .some(b => b.textContent.includes('第1章 计算机系统概述')), true);
  check('目录里易错标签为蓝色标签', d.querySelectorAll('.cmp-toc-sub .cmp-toc-tag').length > 0
    && Array.from(d.querySelectorAll('.cmp-toc-sub .cmp-toc-tag'))
      .some(x => x.textContent.includes('易错')), true);
  check('大章标题不重复显示数量', Array.from(d.querySelectorAll('.cmp-toc-ch'))
    .every(b => !/\(\d+\)\s*\d+$/.test(b.textContent.trim())), true);
  check('收起按钮初始为展开态 «', d.getElementById('cmpTocToggle').textContent, '«');
  d.getElementById('cmpTocToggle').click();
  check('点收起按钮后目录关闭、箭头变 »',
    !d.getElementById('cmpToc').classList.contains('open')
    && d.getElementById('cmpTocToggle').textContent === '»', true);
  d.getElementById('cmpTocToggle').click();
  check('再点展开回 «', d.getElementById('cmpToc').classList.contains('open')
    && d.getElementById('cmpTocToggle').textContent === '«', true);
  check('无表格章节不生成空分组', Array.from(d.querySelectorAll('.cmp-group')).every(g => g.querySelectorAll('.cmp-item').length > 0), true);
  check('不渲染 0 张表的卡片', !/组 · 0 张表/.test(d.getElementById('cmpBody').textContent), true);
  check('重点词已加粗', d.querySelectorAll('.cmp-featured .cmp-key').length > 0, true);
  check('旧格式高亮按原文还原为 note-hl', d.querySelectorAll('.note-hl-yellow').length >= 1
    && d.querySelector('.note-hl-yellow').textContent.includes('控制存储器'), true);
  check('高亮不含行号属性', !Array.from(d.querySelectorAll('.note-hl')).some(m => m.hasAttribute('data-line')), true);
  check('高亮已升级为偏移+原文+颜色格式', (() => {
    const a = JSON.parse(w.localStorage.getItem('quiz408_compare_hl_v1'));
    return a.length > 0 && a.every(x => 'start' in x && 'text' in x && 'color' in x && !('quote' in x));
  })(), true);
  check('统计文案含张数', /张表/.test(d.getElementById('cmpStat').textContent), true);

  /* 模拟划词 → 四色工具条 → 换色 → 取消 */
  const hlBody = d.querySelector('.cmp-featured .cmp-item-body');
  /* 双色重点加粗后 td 首子节点可能是 <b>，取可划词的文本节点 */
  let tn = null;
  const walker = d.createTreeWalker(hlBody, w.NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (n.textContent.trim().length >= 4) { tn = n; break; }
  }
  const rg = d.createRange();
  rg.setStart(tn, 0); rg.setEnd(tn, 2);
  const sel = w.getSelection();
  sel.removeAllRanges(); sel.addRange(rg);
  hlBody.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  check('划词浮出四色工具条', d.querySelectorAll('.hl-toolbar .hl-dot').length, 4);
  d.querySelector('.hl-toolbar .hl-dot-blue').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('点蓝色圆点应用高亮', d.querySelectorAll('.note-hl-blue').length >= 1, true);
  const blueSpan = d.querySelector('.note-hl-blue');
  blueSpan.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('点已有高亮弹换色条', d.querySelector('.hl-toolbar').classList.contains('hl-cancel-only'), true);
  d.querySelector('.hl-toolbar .hl-dot-pink').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('换成粉色且无蓝色残留',
    d.querySelectorAll('.note-hl-pink').length >= 1 && d.querySelectorAll('.note-hl-blue').length === 0, true);
  d.querySelector('.note-hl-pink').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  d.querySelector('.hl-toolbar .hl-cancel').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('取消后粉色高亮消失', d.querySelectorAll('.note-hl-pink').length, 0);
  const search = d.getElementById('cmpSearch');
  search.value = '控制存储器';
  search.dispatchEvent(new w.Event('input', { bubbles: true }));
  check('搜索能过滤', d.querySelectorAll('.cmp-item:not([hidden])').length > 0
    && d.querySelectorAll('.cmp-item:not([hidden])').length < d.querySelectorAll('.cmp-item').length, true);
  search.value = '';
  search.dispatchEvent(new w.Event('input', { bubbles: true }));
  d.querySelector('#cmpTabs button[data-subj="os"]').click();
  await new Promise(r => setTimeout(r, 20));
  check('切到 OS 后专题表 29 张', d.querySelectorAll('.cmp-featured').length, 29);
  check('inode 表结构块渲染为三组', d.querySelectorAll('[data-cmp-id="os_inode_vs_pagetable"] .cmp-struct').length, 3);
  check('TLB 映射结构含 tag/组号两行',
    Array.from(d.querySelectorAll('[data-cmp-id="os_inode_vs_pagetable"] .cmp-struct'))
      .some(s => s.textContent.includes('tag + 组号') && s.textContent.includes('组号选组')), true);
  check('切科后 URL 同步', w.location.search, '?subject=os');
  d.querySelector('#cmpTabs button[data-subj="ds"]').click();
  await new Promise(r => setTimeout(r, 20));
  check('切到 DS 后专题表 20 张', d.querySelectorAll('.cmp-featured').length, 20);
  check('DS 最短路分工表已渲染且红蓝重点生效',
    !!d.querySelector('[data-cmp-id="ds_shortest_path_algorithms"]')
    && d.querySelectorAll('[data-cmp-id="ds_shortest_path_algorithms"] .cmp-warn').length > 0
    && d.querySelectorAll('[data-cmp-id="ds_shortest_path_algorithms"] .cmp-key').length > 0, true);
  check('DS 易错表有内容', d.querySelectorAll('.cmp-featured tbody tr').length >= 25, true);
  d.querySelector('#cmpTabs button[data-subj="cn"]').click();
  await new Promise(r => setTimeout(r, 20));
  check('切到 CN 后专题表 30 张', d.querySelectorAll('.cmp-featured').length, 30);
  check('CN 易错表有内容', d.querySelectorAll('.cmp-featured tbody tr').length >= 25, true);
  check('CN 图谱表重点词加粗', d.querySelectorAll('.cmp-featured .cmp-key').length > 20, true);

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
