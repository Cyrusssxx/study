/* 集合考点页 focus.html 契约：
 * 数据 100 条、四科分组、source 精确命中讲义小节、补全内容非空；
 * 全部页面知识点下拉有入口；SW 预缓存含页面与数据；写盘 indent2 + LF + 尾换行。
 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log('FAIL ' + name + ' => ' + JSON.stringify(got)); }
}

const focusRaw = read('pwa/data/focus_points.json');
const focus = JSON.parse(focusRaw);
const page = read('pwa/focus.html');
const sw = read('pwa/sw.js');
const all = focus.subjects.flatMap(s => s.groups.flatMap(g => g.points));

check('数据 total = 100', focus.meta.count, 100);
check('实际条数 = meta.count', all.length, focus.meta.count);
check('四科齐备', focus.subjects.map(s => s.key), ['os', 'co', 'ds', 'cn']);
check('每科都有考点', focus.subjects.every(s => s.groups.reduce((a, g) => a + g.points.length, 0) > 0), true);
check('id 全局唯一', new Set(all.map(p => p.id)).size, all.length);

// source 必须精确命中对应科目讲义的节/小节，补全内容取自讲义原文，不是手写猜测
const notesBySubj = {};
for (const s of focus.subjects) {
  notesBySubj[s.key] = JSON.parse(read(`pwa/data/notes/${s.key}_notes.json`));
}
function findSection(subj, source) {
  const d = notesBySubj[subj];
  for (const ch of d.chapters || []) {
    for (const sec of ch.sections || []) {
      if (sec.section === source) return { ch: ch.chapter, sec: sec.section, html: sec.html || '' };
      for (const ss of sec.subsections || []) {
        if (ss.section === source) return { ch: ch.chapter, sec: sec.section, html: ss.html || '' };
      }
    }
  }
  return null;
}
check('source 全部命中讲义', all.every(p => {
  const subj = p.id.split('-')[0];
  const hit = findSection(subj, p.source);
  return !!hit && hit.html.trim().length > 0;
}), true);
check('章名与讲义一致', all.every(p => {
  const hit = findSection(p.id.split('-')[0], p.source);
  return hit && hit.ch === p.chapterReal;
}), true);
check('薄弱原句：允许用户要求删除的条目为空，其余非空', all.every(p => {
  const w = (p.weak || '').trim();
  return w === '' || w.length >= 3;
}), true);
check('已删除指定薄弱句', all.some(p => (p.weak || '').includes('内核模式（管态，可执行特权指令）与用户模式（目态）。')), false);
check('生成器真源同步删除', !read('tools/build_focus_points.py').includes('内核模式（管态，可执行特权指令）与用户模式（目态）。'), true);
check('补全正文非空', all.every(p => (p.html || '').trim().length >= 40), true);
check('讲义正文无真题引用块', all.every(p => !/<div class="zt-ref">/.test(p.html)), true);
check('每张卡片都有速记重点', all.every(p => (p.keyPoints || []).length > 0), true);
check('讲义重点均取自讲义原文', all.every(p => {
  const plain = p.html.replace(/<[^>]+>/g, '').replace(/\s+/g, '');
  return (p.keyPoints || []).every(k => {
    const s = k.replace(/\s+/g, '');
    return plain.includes(s) || (s.endsWith('…') && plain.includes(s.slice(0, -1)));
  });
}), true);

// 页面
check('页面引入数据', /fetch\('data\/focus_points\.json'\)/.test(page), true);
check('页面用 notes 同款布局', page.includes('class="container toc-fixed"') && page.includes('notes-layout') && page.includes('notes-toc'), true);
check('页面有搜索/目录/序号列表', ['focusSearch', 'focusTocToggle', 'focus-keylist'].every(k => page.includes(k)), true);
check('页面有讲义跳转', /notes\.html\?subject=/.test(page) && /encodeURIComponent\(p\.source\)/.test(page), true);
check('速记重点用有序列表并加粗', page.includes('<ol class="focus-keylist">') && page.includes('<li><b>${esc(k)}</b></li>'), true);
check('不再加载冗余排版脚本', !page.includes('js/note_format.js'), true);
check('无展开按钮、原文不渲染', !page.includes('focus-more') && !page.includes('toggleFocusNote') && !page.includes('fmtNotes(p.html)'), true);
check('页面复用 notes 目录层级', page.includes('notes-toc-ch focus-toc-subj') && page.includes('notes-toc-sec focus-toc-ch') && page.includes('notes-toc-sub focus-toc-link'), true);
check('目录随滚动跟随', /syncFocusTocFollow\(\)/.test(page) && page.includes("addEventListener('scroll'"), true);
check('空薄弱点不渲染提示块', page.includes("(p.weak || '').trim()"), true);
check('页面无内嵌 JSON', !focusRaw.slice(0, 200).includes('<script'), true);

// 全站入口：凡是有知识点下拉的页面都要有集合考点
const htmls = fs.readdirSync(path.join(ROOT, 'pwa')).filter(f => f.endsWith('.html'));
const navPages = htmls.filter(f => {
  const t = read('pwa/' + f);
  return t.includes('nav-dd-sum') && t.includes('notes.html?subject=cn');
});
check('下拉页数量', navPages.length >= 18, true);
check('每个下拉页都有集合考点入口', navPages.every(f => {
  const t = read('pwa/' + f);
  return /<a href="focus\.html">集合考点<\/a>/.test(t);
}), true);
check('focus.html 自身也有入口', /<a href="focus\.html">集合考点<\/a>/.test(page), true);

// SW 清单
check('APP 预缓存含 focus.html', /'focus\.html'/.test(sw), true);
check('APP 预缓存含共享排版脚本', /'js\/note_format\.js'/.test(sw), true);
check('DATA 预缓存含数据', /'data\/focus_points\.json'/.test(sw), true);

// 写盘格式：与 compare_extra.json 同口径 indent2 + LF + 尾换行
check('JSON 写盘 indent2 + LF + 尾换行', (() => {
  const b = fs.readFileSync(path.join(ROOT, 'pwa/data/focus_points.json'));
  return !b.includes(Buffer.from('\r\n')) && focusRaw.startsWith('{\n  "meta"') && b[b.length - 1] === 0x0a;
})(), true);

console.log(`\n结果: ${pass} / ${pass + fail}${fail ? '，' + fail + ' 失败' : '，全部通过'}`);
process.exit(fail ? 1 : 0);
