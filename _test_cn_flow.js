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

const flow = json('pwa/data/cn_flow.json');
const allItems = flow.groups.flatMap(g => g.items);

check('cn_flow 标题', flow.title, '计算机网络 · 流程图速查');
check('置顶组是握手/挥手/DNS/DHCP/ARP/路由协议', /^0 · 必考流程置顶/.test(flow.groups[0].name), true);
check('置顶组 11 项', flow.groups[0].items.length, 11);
check('总项数 67（54 图 + 13 内联讲义图）', allItems.length, 67);
check('副标题张数一致', flow.subtitle.includes(`共 ${allItems.length} 张`), true);
const inlineItems = allItems.filter(i => i.inline);
check('13 张讲义内联图全收录', inlineItems.length, 13);
check('内联图均含 figure+svg', inlineItems.every(i => /<figure/.test(i.inline) && /<svg/.test(i.inline)), true);
check('讲义 13 个内联标题全在 flow',
  ['三种交换方式','OSI 七层 vs','五种基带编码','零比特填充','停等协议','IPv6 基本首部',
   '距离向量算法','UDP 数据报','UDP 检验和计算：伪首部','UDP 检验和具体计算流程',
   'TCP 三次握手','TCP 拥塞控制','层次域名空间']
    .every(k => inlineItems.some(i => i.n.includes(k))), true);

const srcs = allItems.filter(i => i.src).map(i => i.src);
const allImg = fs.readdirSync(path.join(ROOT, 'pwa/img')).filter(f => f.startsWith('cn_fig_'));
check('54 张 cn_fig 全收录', srcs.length, 54);
check('无遗漏 cn_fig', allImg.filter(f => !srcs.includes('img/' + f)), []);
check('无重复引用', srcs.length - new Set(srcs).size, 0);
check('所有 src 文件存在', srcs.every(s => fs.existsSync(path.join(ROOT, 'pwa', s))), true);

const top = flow.groups[0].items;
check('置顶含三次握手（内联 figure）', /TCP 三次握手/.test(top[0].n) && /<figure/.test(top[0].inline || ''), true);
check('三次握手 SVG inline 非 HTML 标签污染', /<svg/.test(top[0].inline) && /三次握手/.test(top[0].inline), true);
check('三次握手含序号消耗重点',
  ['x → x+1', 'y → y+1', '纯 ACK 不消耗', '序号 +1', '原地踏步'].every(k => top[0].inline.includes(k)), true);
check('三次握手箭头已改斜线', /d="M180 128 L536 158"/.test(top[0].inline), true);
check('置顶含四次挥手', [top[1].n, top[1].src], ['TCP 四次挥手 · 为什么多等 2MSL', 'img/cn_fig_tcp_wave.svg']);
check('置顶含 DNS 解析', top[2].src, 'img/cn_fig_dns_query.svg');
check('置顶含 RTS/CTS 预约信道', top[3].src, 'img/cn_fig_rts_cts_nav.svg');
check('置顶含 DHCP DORA', top[4].src, 'img/cn_fig_dhcp_dora.svg');
check('置顶含 ARP 解析', top[5].src, 'img/cn_fig_arp_resolve.svg');
check('置顶含 RIP / OSPF / BGP（AS 层级 + 报文选路）', top.slice(6, 10).map(i => i.src), [
  'img/cn_fig_rip_count2inf.svg', 'img/cn_fig_ospf.svg', 'img/cn_fig_as_route.svg',
  'img/cn_fig_bgp_packet.svg']);
const rtsSvg = read('pwa/img/cn_fig_rts_cts_nav.svg');
check('RTS/CTS 图含隐藏站/NAV/IFS/真题',
  ['隐藏站', 'NAV', 'SIFS', 'PIFS', 'DIFS', 'Q215', 'Q220'].every(k => rtsSvg.includes(k)), true);
check('RTS/CTS 置顶 order 含 NAV 公式', top[3].order.includes('SIFS+DATA+SIFS+ACK'), true);
check('BGP AS 层级节号修正为 4.4.5',
  top.find(i => i.src === 'img/cn_fig_as_route.svg').sec, '4.4.5');
check('BGP 报文图四报文+路径向量齐全',
  ['OPEN','UPDATE','KEEPALIVE','NOTIFICATION','AS-PATH','TCP 179']
    .every(k => top.find(i => i.src === 'img/cn_fig_bgp_packet.svg').order.includes(k)), true);
const bgpSvg = read('pwa/img/cn_fig_bgp_packet.svg');
check('BGP 图 680 画布 + 四报文 + 易错红框',
  /viewBox="0 0 680 512"/.test(bgpSvg)
  && ['OPEN','UPDATE','KEEPALIVE','NOTIFICATION','易错','#fef2f2'].every(k => bgpSvg.includes(k)), true);
check('BGP 图无 HTML 标签污染', !/<(div|style|script|p|span)\b/i.test(bgpSvg), true);

check('链路层六算法/介质访问收录',
  ['csma_cd', 'csma_ca', 'gbn_sr', 'crc', 'channel_util', 'switch_learn']
    .every(k => srcs.some(s => s.includes(k))), true);
check('传输层拥塞/快重传/零窗口收录',
  ['tcp_cwnd', 'tcp_fastretx', 'tcp_zerowin']
    .every(k => srcs.some(s => s.includes(k))), true);
check('每项都有 sec 节号', allItems.every(i => !!i.sec), true);
check('每项都有 order 说明', allItems.every(i => !!i.order), true);
check('内联握手不含 <style>（JSON 禁内嵌样式）', !/<style/i.test(read('pwa/data/cn_flow.json')), true);

const mapHtml = read('pwa/map.html');
check('map.html IS_FLOW 含 cn', /SUBJECT === 'os' \|\| SUBJECT === 'co' \|\| SUBJECT === 'cn'/.test(mapHtml), true);
check('map.html FLOW_FILE 含 cn_flow.json', mapHtml.includes("SUBJECT === 'cn' ? 'data/cn_flow.json'"), true);
check('map.html FLOW_TITLE 含计网', mapHtml.includes("'计算机网络 · 流程图速查'"), true);
check('map.html 搜索占位含 cn 关键词', mapHtml.includes('握手、挥手、DNS、DHCP、ARP'), true);

const indexHtml = read('pwa/index.html');
check('首页 cn 图谱入口保留', indexHtml.includes('href="cn_graph.html"'), true);
check('首页 cn 新增流程图入口', indexHtml.includes('href="map.html?subject=cn"'), true);
const sw = read('pwa/sw.js');
check('sw.js DATA_PRECACHE 收 cn_flow.json', sw.includes("'data/cn_flow.json',"), true);
check('两入口相邻（一格切两格）',
  /href="cn_graph.html"[^>]*>🧭 分层考点图谱<\/a><a href="map.html\?subject=cn"/.test(indexHtml), true);

console.log(`\n结果: ${pass} / ${pass + fail}${fail ? `，失败 ${fail}` : '，全部通过'}`);
process.exit(fail ? 1 : 0);
