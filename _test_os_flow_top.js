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

const flow = json('pwa/data/os_flow.json');

check('os_flow 首位是贯通全链路分组', /^0 · 贯通全链路/.test(flow.groups[0].name), true);
check('置顶分组含 2 张图', flow.groups[0].items.length, 2);

const top = flow.groups[0].items;
check('第一张：全链路总览', [top[0].n, top[0].src],
  ['从 open 到落盘：三层贯通全链路总览', 'img/os_fig_open_mmap_chain.svg']);
check('第二张：缺页三层时序', [top[1].n, top[1].src],
  ['首次访问缺页：虚拟内存 + 文件系统 + 磁盘三层时序', 'img/os_fig_mmap_fault_seq.svg']);

const allItems = flow.groups.flatMap(g => g.items);
check('副标题张数与图数一致', flow.subtitle.includes(`共 ${allItems.length} 张`), true);
check('所有 src 文件存在', allItems.filter(i => i.src).every(i => fs.existsSync(path.join(ROOT, 'pwa', i.src))), true);

for (const it of top) {
  const svg = read('pwa/' + it.src);
  check(`${it.src} 画布 680×470`, /viewBox="0 0 680 470"/.test(svg), true);
  check(`${it.src} 白底`, /fill="#ffffff"/.test(svg), true);
  check(`${it.src} 无 HTML 标签`, !/<(div|span|p|b|br)\b/i.test(svg), true);
}

const chain = read('pwa/img/os_fig_open_mmap_chain.svg');
check('总览含五阶段关键词',
  ['路径解析', '加载 inode', '建 fd', '建 VMA', '页表项全置空', '缺页', '页帧 #99', '写回磁盘']
    .every(k => chain.includes(k)), true);
const seq = read('pwa/img/os_fig_mmap_fault_seq.svg');
check('时序含三层关键词',
  ['虚拟内存层', '文件系统', '磁盘', '查 VMA', 'inode 块指针', '页缓存', '填页表项', '标脏']
    .every(k => seq.includes(k)), true);

const indexHtml = read('pwa/index.html');
check('主页 OS 入口为流程图', indexHtml.includes('🔀 流程图'), true);
check('主页 OS 入口指向 map.html?subject=os',
  indexHtml.includes('<a href="map.html?subject=os" class="btn btn-map"'), true);
check('主页仅 DS 仍为思维导图（CO 已按用户要求改流程图）',
  indexHtml.includes('🗺️ 思维导图') && indexHtml.includes("map.html?subject=${key}")
    && indexHtml.includes('map.html?subject=co') && indexHtml.includes('🔀 流程图'), true);

const mapHtml = read('pwa/map.html');
check('map.html 标题静态兜底不再写死思维导图', !mapHtml.includes('<h1 id="mapTitle">🗺️ 思维导图</h1>'), true);

console.log(`\n结果: ${pass} / ${pass + fail}${fail ? `，失败 ${fail}` : '，全部通过'}`);
process.exit(fail ? 1 : 0);
