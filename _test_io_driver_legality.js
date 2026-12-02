/* 回归：设备驱动程序的「检查合法性」≠ 检查进程访问权限。
 * 第 32 题（模考 1019-32）答案 B 不变；图和笔记里的歧义措辞必须保留区分。 */
const fs = require('fs');
const path = require('path');
const DIR = __dirname;
const read = p => fs.readFileSync(path.join(DIR, p), 'utf8');
let fail = 0, pass = 0;
function check(name, got, want) {
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log('FAIL ' + name + ' => ' + JSON.stringify(got)); }
}
const flat = s => s.replace(/\s+/g, '');
const svg = flat(read('pwa/img/os_fig_driver_if.svg'));
const notesRaw = read('pwa/data/notes/os_notes.json');
const notes = JSON.parse(notesRaw);
function secHtml(num) {
  for (const ch of notes.chapters) for (const s of ch.sections || [])
    for (const x of [s].concat(s.subsections || []))
      if ((x.section || '').split(' ')[0] === num) return flat(x.html || '');
  return '';
}
const s513 = secHtml('5.1.3');
const s525 = secHtml('5.2.5');
const mock8 = JSON.parse(read('pwa/data/zt/zt_mock8.json')).items.find(i => i.i === 30);
const q32 = JSON.parse(read('pwa/data/zt/zt_mock1019.json')).items.find(i => i.i === 32);

check('驱动图把合法性限定为请求可执行性，且注明非访问权限',
  svg.includes('请求可执行性+设备状态（非访问权限）') && !svg.includes('检查请求合法性'), true);
check('5.1.3 驱动流程点明“合法性”不是进程访问权限',
  s513.includes('校验请求本身是否可执行') && s513.includes('不是进程的访问权限'), true);
check('5.2.5 驱动功能点明“合法性”不是检查进程访问权限',
  s525.includes('检查I/O请求本身是否可执行') && s525.includes('不是检查进程访问权限'), true);
check('本次措辞修改不增删行级标签（p/li 计数不变）',
  [notesRaw.match(/<p/g).length, notesRaw.match(/<li/g).length], [2347, 1310]);
check('模考八第 30 题考点不再裸写“检查合法性”',
  mock8.kp.includes('检查请求本身能否执行（非进程访问权限）') && !mock8.kp.includes('检查合法性'), true);
check('模考 1019 第 32 题答案仍是 B', q32.a, 'B');
check('模考 1019 第 32 题解析仍把 I、IV 归设备独立性软件',
  q32.an.includes('逻辑设备名到物理设备名的映射、设备访问权限检查，是设备独立性软件的职责'), true);
check('模考 1019 第 32 题考点补明两种“合法性”的区别',
  q32.kp.includes('驱动说的“检查合法性”是请求能否被执行，不等于进程访问权限'), true);
check('模考 1019 第 32 题易错点「权限检查不在驱动」保持原样',
  q32.kp.includes('③权限检查不在驱动。'), true);

console.log((fail ? 'RED' : 'GREEN') + ' _test_io_driver_legality: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
