/* 冲刺题表格与编号排版护栏 */
const fs = require('fs');
const path = require('path');
const D = JSON.parse(fs.readFileSync(path.join(__dirname, 'pwa/data/chongci.json'), 'utf8'));
const qs = D.questions;
let pass = 0, fail = 0;
function check(name, got, want) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) pass++;
    else { fail++; console.log('FAIL', name, '| got', JSON.stringify(got), 'want', JSON.stringify(want)); }
}
const byNum = n => qs.find(q => q.number === n);
const stripTables = s => s.replace(/<table[\s\S]*?<\/table>/g, '');

// 17 张表格必须存在、行列完整（212/228/234 为里昂冲刺题 OCR 表格碎片重组）
const tableNums = [5, 10, 12, 36, 45, 83, 89, 90, 101, 114, 116, 122, 147, 161, 212, 228, 234];
check('表格题数量', qs.filter(q => /<table class="q-table">/.test(q.content)).length, 17);
check('表格题题号', qs.filter(q => /<table class="q-table">/.test(q.content)).map(q => q.number).sort((a, b) => a - b), tableNums);
check('表格结构完整', qs.every(q => {
    const s = q.content;
    const n = (s.match(/<table class="q-table">/g) || []).length;
    const h = (s.match(/<thead>/g) || []).length;
    const b = (s.match(/<tbody>/g) || []).length;
    return n === (s.match(/<\/table>/g) || []).length && n === h && n === b;
}), true);
check('表格每行单元格数一致', qs.every(q => {
    const t = /<table class="q-table">([\s\S]*?)<\/table>/.exec(q.content);
    if (!t) return true;
    const rows = [...t[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)];
    const counts = rows.map(r => (r[1].match(/<t[hd]>/g) || []).length);
    return counts.length > 1 && counts.every(c => c === counts[0]);
}), true);

// 表格文本不得残留压平串
check('无压平表格残留', qs.every(q => !/(地址0123456789内容|表项首地址表项内容|主存地址单元内容|进程到达时刻所需CPU时间|外网IP地址外网端口号)/.test(stripTables(q.content))), true);

// 关键表格数据
const rows5 = [.../<tbody>([\s\S]*?)<\/tbody>/.exec(byNum(5).content)[1].matchAll(/<td>(.*?)<\/td>/g)].map(m => m[1]);
check('Q5 散列表整行', rows5, ['内容', '18', 'DEL', '22', '11', 'DEL', '14', 'DEL', '空', 'DEL', '19']);
check('Q36 中断向量表末行', /<td>104CH<\/td><td>80003000H<\/td>/.test(byNum(36).content), true);
check('Q101 NAT 表第二行', /<td>6100<\/td><td>10\.0\.0\.7<\/td><td>4000<\/td>/.test(byNum(101).content), true);
check('Q147 资源表带下标', /<td>P<sub>3<\/sub><\/td><td>0<\/td><td>1<\/td><td>0<\/td><td>0<\/td>/.test(byNum(147).content), true);

// 解析内表格：Q66 模式切换表（曾压平成一行）
const exp66 = byNum(66).explanation;
check('Q66 解析有表格', /<table class="q-table">/.test(exp66), true);
check('Q66 表格四行', [.../<tbody>([\s\S]*?)<\/tbody>/.exec(exp66)[1].matchAll(/<tr>/g)].length, 4);
check('Q66 表头', /<th>时机<\/th><th>模式变化<\/th>/.test(exp66), true);
check('Q66 无压平串', /时机模式变化P执行陷入指令/.test(exp66), false);

// 罗马编号分行：每条编号独占一行，表格内不插换行
const ROMAN_Q = [3, 4, 14, 15, 20, 31, 35, 37, 64, 68, 74, 76, 79, 80, 87, 88, 95, 99, 104, 111, 125, 149, 157];
check('罗马编号分行题数', qs.filter(q => /\n(?:Ⅰ|Ⅱ|Ⅲ|Ⅳ|I|II|III|IV)[．\.]/.test(q.content)).length, ROMAN_Q.length);
check('编号题均无连排', qs.every(q => {
    // 里昂题用 <br> 分行、老题用 \n 分行，二者都视为换行后再检测连排
    const s = stripTables(q.content).replace(/<pre[\s\S]*?<\/pre>/g, '').replace(/<br\s*\/?>/gi, '\n');
    return !/(?<!\n)(?:Ⅰ|Ⅱ|Ⅲ|Ⅳ|III|II|IV|I)[．\.][^\n]{20,}(?:Ⅰ|Ⅱ|Ⅲ|Ⅳ|III|II|IV|I)[．\.]/.test(s);
}), true);
check('Q3 四行编号', (byNum(3).content.match(/\n(?:Ⅰ|Ⅱ|Ⅲ|Ⅳ)．/g) || []).length, 4);
check('Q79 ASCII 三行', byNum(79).content.includes('\nI．') && byNum(79).content.includes('\nII．') && byNum(79).content.includes('\nIII．'), true);

// 答案与考点分析未受影响
check('答案仍为 A-D', qs.every(q => /^[A-D]$/.test(q.answer)), true);
check('考点分析 268/268', qs.filter(q => q.kp_analysis).length, 268);
const expect = { 3: 'C', 5: 'C', 36: 'A', 45: 'C', 79: 'A', 80: 'C', 89: 'D', 101: 'B', 147: 'B' };
check('用户贴出的 9 题答案', Object.entries(expect).map(([n, a]) => byNum(+n).answer === a), Array(9).fill(true));

// JSON 字节格式
const raw = fs.readFileSync(path.join(__dirname, 'pwa/data/chongci.json'));
check('indent2+LF+尾换行', raw.includes(Buffer.from('\r\n')) === false && raw[raw.length - 1] === 0x0a, true);

console.log(`PASS ${pass} / FAIL ${fail}`);
process.exit(fail ? 1 : 0);
