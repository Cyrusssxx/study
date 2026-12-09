// OS「什么时候必须系统调用」辨析：笔记 1.3.4 / 2.1.6 + 对比表专题页
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let failed = 0;
function check(name, ok, extra) {
  if (!ok) failed++;
  console.log(`  ${ok ? '✅' : '❌'} ${name}${extra ? '  ' + extra : ''}`);
}

const notes = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/notes/os_notes.json'), 'utf8'));
const sc = notes.chapters[0].sections[2].subsections[3].html;
const ipc = notes.chapters[1].sections[0].subsections[5].html;
const cmp = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/compare_extra.json'), 'utf8'));

console.log('▸ 笔记 1.3.4 系统调用');
check('新增「什么时候必须系统调用」小节', sc.includes('什么时候必须系统调用（高频陷阱）'));
check('口诀齐全', /申请要陷内核，用已到手的不用；建映射要陷内核，映射后读写不用；消息发送要陷内核，共享区写数据不用/.test(sc));
check('旧绝对化表述已删', !sc.includes('凡涉及共享资源的操作（存储分配、I/O传输、文件管理等）都必须通过系统调用'));
check('六种操作对照齐全',
  ['新建共享存储区并建立映射', '用户堆空闲空间内分配内存块', '已合法建立且可写的共享存储区写数据', '消息传递机制发送消息', 'read()/write()', '扩堆']
    .every(k => sc.includes(k)));
check('表格列数一致', (() => {
  const t = (sc.match(/<table><tr><th>操作<\/th><th>必须系统调用？<\/th><th>关键理由<\/th><\/tr>[\s\S]*?<\/table>/) || [''])[0];
  const rows = (t.match(/<tr>/g) || []).length;
  const th = (t.match(/<th>/g) || []).length;
  const td = (t.match(/<td>/g) || []).length;
  return rows === 7 && th === 3 && td === 18;
})());

console.log('▸ 笔记 2.1.6 进程通信');
check('共享区建立后读写不陷入内核', /映射完成后各进程用普通存储指令直接读写该区，不再陷入内核/.test(ipc));
check('消息 send/receive 必须陷入内核', /每次 send\/receive 都由内核把消息复制进内核缓冲（或信箱），必须陷入内核/.test(ipc));
check('不计同步互斥时不算系统调用', /不计同步互斥/.test(ipc));

console.log('▸ 对比表');
const t = cmp.tables.find(x => x.id === 'os_syscall_needed');
check('专题表存在', !!t);
if (t) {
  check('归属 1.3.4', t.subject === 'os' && t.chapter.includes('1.3.4'));
  check('表头三列', t.headers.length === 3);
  check('二十三行且每行三列', t.rows.length === 23 && t.rows.every(r => r.length === 3));
  check('重点词非空且命中正文', (() => {
    const text = t.headers.concat([].concat.apply([], t.rows)).join(' ');
    return Array.isArray(t.emphasis) && t.emphasis.length >= 3
      && t.emphasis.every(k => text.includes(k));
  })());
  check('易错提醒非空且命中正文', (() => {
    const text = t.headers.concat([].concat.apply([], t.rows)).join(' ');
    return Array.isArray(t.warn) && t.warn.length >= 2
      && t.warn.every(k => text.includes(k));
  })());
  check('四类场景齐全', (() => {
    const text = [].concat.apply([], t.rows).join(' ');
    return ['纯计算','用户栈','缺页异常','用户级线程','内核级线程','malloc','fork','read / write','pipe','kill','printf']
      .every(k => text.includes(k));
  })());
  check('双胞胎辨析四行齐全', t.rows.filter(r => r[0].startsWith('易混对')).length === 4);
  check('id 唯一', cmp.tables.filter(x => x.id === t.id).length === 1);
}

console.log(failed ? `\nFAILED=${failed}` : '\nALL PASS');
process.exit(failed ? 1 : 0);
