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
check('置顶分组含 6 张卡（3 说明 + 3 图）', flow.groups[0].items.length, 6);

const top = flow.groups[0].items;
const open8 = top[0], readCard = top[1], closeCard = top[2], perm6 = top[3];
check('置顶顺序 open → read → close 挨在一起',
  [open8.n.startsWith('open'), readCard.n.startsWith('read'), closeCard.n.startsWith('close')].every(Boolean), true);
check('第一张：open 八步说明卡', [open8.n, open8.sec, !!open8.body],
  ['open() 八步完整流程（权限版 · 王道口径）', '4.2.7', true]);
check('open 八步含关键节点',
  ['trap 指令陷入内核', '逐级查目录', 'inode 号', '定位磁盘 inode', '内存 inode',
   'i_count', '权限 / 文件类型', '打开计数', '进程表项', '文件描述符 fd']
    .every(k => open8.body.includes(k)), true);
check('open 八步按王道口径把读写指针放进程表项',
  open8.body.includes('当前读/写指针、打开方式属于进程表项'), true);
check('open 八步区分 i_count 与打开计数',
  open8.body.includes('两个计数'), true);
check('第二张：read/write 全链路', [readCard.n, readCard.src],
  ['read()/write() 全链路：系统调用 → inode 块指针 → 页缓存 → 驱动 → 落盘', 'img/os_fig_read_write_chain.svg']);
check('第三张：close 十步说明卡', [closeCard.n, closeCard.sec, !!closeCard.body],
  ['close() 十步完整流程（含 unlink 特例）', '4.2.7', true]);
check('close 十步关键锚点',
  ['trap 入核', 'fd 被释放', '引用计数 −1', 'fsync()', 'unlink 仍打开', '最后一个进程 close 后才真正回收']
    .every(k => closeCard.body.includes(k)), true);
check('close 区分三种计数',
  ['系统表项引用计数', '链接计数 count', '内存 inode i_count']
    .every(k => closeCard.body.includes(k)), true);
check('第四张：文件权限六问', [perm6.n, perm6.sec, !!perm6.body],
  ['文件权限六问：纯内核软件机制，硬件不参与', '4.2.7', true]);
check('权限六问六项齐全',
  ['inode 的权限位', '谁设置权限', '谁检查权限', '内核态', '必须', '不参与']
    .every(k => perm6.body.includes(k)), true);
check('权限六问区分 MMU 硬件与内核软件',
  perm6.body.includes('MMU 硬件') && perm6.body.includes('内核软件检查'), true);
check('第五张：全链路总览', [top[4].n, top[4].src],
  ['从 open 到落盘：三层贯通全链路总览', 'img/os_fig_open_mmap_chain.svg']);
check('第六张：缺页三层时序', [top[5].n, top[5].src],
  ['首次访问缺页：虚拟内存 + 文件系统 + 磁盘三层时序', 'img/os_fig_mmap_fault_seq.svg']);

const allItems = flow.groups.flatMap(g => g.items);
check('副标题张数与图数一致', flow.subtitle.includes(`共 ${allItems.length} 张`), true);
check('所有 src 文件存在', allItems.filter(i => i.src).every(i => fs.existsSync(path.join(ROOT, 'pwa', i.src))), true);

const gen = read('tools/gen_os_flow.py');
check('生成器含两张新说明卡且保留手工分组',
  gen.includes('open() 八步完整流程') && gen.includes('文件权限六问')
    && gen.includes('保留历史上手工追加的分组'), true);

for (const it of top.filter(i => i.src)) {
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
const rw = read('pwa/img/os_fig_read_write_chain.svg');
check('read/write 图含七步关键词',
  ['系统调用', '参数检查', 'fd', '进程表项', '系统表项', 'inode', '逻辑块号', '磁盘块号',
   '页缓存', '设备独立性软件', '驱动', '控制器', '中断', '唤醒', '用户 buf', '标脏']
    .every(k => rw.includes(k)), true);

const disk = flow.groups.find(g => g.name.startsWith('6 · 磁盘调度'));
check('磁盘调度组独立存在', !!disk, true);
check('磁盘调度组恰 6 张', disk && disk.items.length, 6);
check('磁盘调度六张 src 齐全', disk && disk.items.map(i => i.src), [
  'img/os_fig_5_22_fcfs.png', 'img/os_fig_5_23_sstf.png', 'img/os_fig_5_24_scan.png',
  'img/os_fig_5_25_cscan.png', 'img/os_fig_5_26_look.png', 'img/os_fig_5_27_clook.png']);
check('磁盘调度组节号统一 5.3.3', disk && disk.items.every(i => i.sec === '5.3.3'), true);
check('磁盘调度数值锚点正确', disk && ['498', '55.3', '282', '31.33', '250', '27.8', '390', '43.33', '322', '35.8']
  .every(k => disk.items.some(i => i.order.includes(k))), true);
check('SSTF 不误写 SCAN 数值', disk && !disk.items.find(i => i.n.includes('SSTF')).order.includes('282'), true);

const fileGroup = flow.groups.find(g => g.name.startsWith('7 · 文件与 I/O'));
check('文件与 I/O 组含 17 张（close 已移至置顶组）', fileGroup && fileGroup.items.length, 17);
check('文件与 I/O 组不再重复 close 卡', fileGroup && fileGroup.items.some(i => i.n.startsWith('close()')), false);
const shareCard = fileGroup && fileGroup.items.find(i => i.n.startsWith('文件共享'));
check('共享卡节号与正文', [shareCard && shareCard.sec, !!shareCard && !!shareCard.body], ['4.2.8', true]);
check('共享卡区分硬链接与符号链接',
  ['同一个 inode 号', '链接计数 count 由 1 变 2', '独立 inode', 'count 不变', '悬空']
    .every(k => shareCard.body.includes(k)), true);
check('open 卡明确另一套口径以王道为准',
  open8.body.includes('王道教材把读/写指针与访问模式放进程表项'), true);
check('生成器含 close / 共享说明卡',
  gen.includes('close() 十步完整流程') && gen.includes('文件共享：硬链接 vs 符号链接'), true);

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
