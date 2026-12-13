/* 教材补充题 167-171：来源真源、章节落位、答案图、重建幂等 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const D = JSON.parse(read('pwa/data/chongci.json'));
const EXTRA = JSON.parse(read('tools/chongci_extra.json'));
const MAP_SRC = read('tools/chongci_section_map.py');
const BY_NUMBER = {};
let curSubj = '';
for (const line of MAP_SRC.split('\n')) {
  const subj = /^\s*'(ds|co|os|cn)':\s*\{/.exec(line);
  if (subj) { curSubj = subj[1]; continue; }
  if (/^\s*\}/.test(line)) curSubj = '';
  if (!curSubj) continue;
  for (const m of line.matchAll(/(\d+):\s*'([\d.]+)'/g)) BY_NUMBER[m[1]] = [curSubj, m[2]];
}
let pass = 0, fail = 0;
function check(name, got, want = true) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; } else { fail++; console.log('FAIL', name, '| got', JSON.stringify(got), 'want', JSON.stringify(want)); }
}

check('补充题真源 5 题', EXTRA.length, 5);
check('题号 167-171', EXTRA.map(q => q.number), [167, 168, 169, 170, 171]);
check('id 连续', EXTRA.map(q => q.id), ['cc_0167', 'cc_0168', 'cc_0169', 'cc_0170', 'cc_0171']);
check('题库含补充题与两批必刷题共 268 题', D.questions.length, 268);
check('真源与题库内容一致', EXTRA.every(e => {
  const q = D.questions.find(x => x.number === e.number);
  return q && Object.keys(e).every(k => JSON.stringify(q[k]) === JSON.stringify(e[k]));
}), true);

const want = {
  167: { a: 'C', sub: '6.2.2 域名服务器', code: '6.2.2' },
  168: { a: 'A', sub: '6.4.3 SMTP和POP3', code: '6.4.3' },
  169: { a: 'C', sub: '6.4.3 SMTP和POP3', code: '6.4.3' },
  170: { a: 'A', sub: '6.5.2 HTTP协议', code: '6.5.2' },
  171: { a: 'B', sub: '6.5.2 HTTP协议', code: '6.5.2' },
};
for (const n of Object.keys(want).map(Number)) {
  const q = D.questions.find(x => x.number === n);
  check(`Q${n} 答案`, q.answer, want[n].a);
  check(`Q${n} 小节`, q.subsection, want[n].sub);
  check(`Q${n} 映射表`, BY_NUMBER[n], ['cn', want[n].code]);
  check(`Q${n} 四选项`, ['A', 'B', 'C', 'D'].every(k => (q.options[k] || '').trim()), true);
  check(`Q${n} 解析含【解析】`, /【解析】/.test(q.explanation), true);
  check(`Q${n} 考点三段`, (q.kp_analysis.match(/<div class="kp-sec">/g) || []).length, 3);
  check(`Q${n} 要点带答案`, new RegExp(`<b>要点</b>[^<]*（答案 ${q.answer}）`).test(q.kp_analysis), true);
}

// 仅 Q171 挂原书时序图
check('Q171 答案图', D.questions.find(q => q.number === 171).explanation.includes('<img class="fig-img" src="img/cc_extra_http_rtt.png"'), true);
check('其余 4 题无图', [167, 168, 169, 170].every(n => !D.questions.find(q => q.number === n).explanation.includes('<img')), true);
check('答案图文件存在', fs.existsSync(path.join(ROOT, 'pwa/img/cc_extra_http_rtt.png')), true);
check('答案图进 SW 预缓存', /'img\/cc_extra_http_rtt\.png'/.test(read('pwa/sw.js')), true);
check('答案图非空白（>10KB）', fs.statSync(path.join(ROOT, 'pwa/img/cc_extra_http_rtt.png')).size > 10000, true);

// 构建脚本保留已入库题目，并追加真源
const BUILD = read('tools/build_chongci.py');
check('构建器按 id 保留存量', /if qid in old_by_id:\s*\n\s*questions\.append\(old_by_id\[qid\]\)/.test(BUILD), true);
check('构建器读取补充真源', /EXTRA = ROOT \/ 'tools' \/ 'chongci_extra\.json'/.test(BUILD), true);
check('构建器校验小节一致', /章节与笔记不一致/.test(BUILD), true);

console.log(`passed ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
