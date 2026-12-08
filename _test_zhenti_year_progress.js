// 真题页左侧套卷 xx/40 进度回归：必须从 index 的 iid 清单算，
// 不受切卷瞬间 state.flat 滞后 / 模拟卷未加载影响。
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let failed = 0;
function check(name, ok, extra) {
  if (!ok) failed++;
  console.log(`  ${ok ? '✅' : '❌'} ${name}${extra ? '  ' + extra : ''}`);
}

const src = fs.readFileSync(path.join(ROOT, 'pwa/js/zhenti.js'), 'utf8');
const m = src.match(/function doneCount\(year\) \{[\s\S]*?\n    \}/);
check('doneCount 函数可抽取', !!m);
if (!m) process.exit(1);
const makeDone = state => new Function('state', m[0] + '\nreturn doneCount;')(state);

const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/index.json'), 'utf8'));

console.log('▸ index.json 数据完整性');
check('真题 iids 覆盖全部年份', idx.years.every(y => (idx.iids[String(y)] || []).length === 40));
check('每套模拟卷都有 40 个 iid',
  idx.mocks.every(x => (x.iids || []).length === 40),
  idx.mocks.map(x => x.y + ':' + (x.iids || []).length).join(' '));
// 与卷文件 t==1 的 iid 集合逐卷核对
for (const x of idx.mocks) {
  const paper = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt', x.file), 'utf8'));
  const real = paper.items.filter(it => it.t === 1)
    .map(it => it.qid || `${it.sid}_zt${x.y}_${it.i}`);
  check(`${x.y} iids 与卷面一致`,
    real.length === x.iids.length && real.every((id, i) => id === x.iids[i]));
}

console.log('▸ 进度统计口径');
const p2009 = idx.iids['2009'];
const p9 = idx.mocks.find(x => x.y === 'mock9').iids;
const state = {
  year: 2026,
  flat: [{ iid: 'WRONG_YEAR_1', group: 'choice' }, { iid: 'WRONG_YEAR_2', group: 'choice' }],
  papers: {},
  index: idx,
  progress: {
    [p2009[0]]: { is_correct: 1 }, [p2009[1]]: { is_correct: 0 },
    [p2009[39]]: { is_correct: 1 },
    [p9[0]]: { is_correct: 1 }, [p9[2]]: { is_correct: 0 },
  },
};
const done = makeDone(state);
check('真题非当前卷：从 index.iids 数（忽略滞后的 flat）', done('2009'), 3);
check('模拟卷未加载：从 mocks[].iids 数（旧实现返回 0）', done('mock9'), 2);
check('无作答记录返回 0', done('2026') === 0);
check('flat 里的错误 id 不串进统计', done(2026) === 0);

state.year = 2009;
state.papers['2009'] = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_2009.json'), 'utf8'));
check('切到当前卷后仍从 index 数（旧实现用上一卷 flat → 错）', done('2009'), 3);
state.year = 'mock9';
state.papers['mock9'] = JSON.parse(fs.readFileSync(path.join(ROOT, 'pwa/data/zt/zt_mock9.json'), 'utf8'));
check('切到模拟卷后仍从 index 数', done('mock9'), 2);

console.log('▸ 源码守卫');
const body = m[0].replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
check('doneCount 不再读 state.flat', !/state\.flat/.test(body));
check('doneCount 不再读 state.papers', !/state\.papers/.test(body));

console.log(failed ? `\nFAILED=${failed}` : '\nALL PASS');
process.exit(failed ? 1 : 0);
