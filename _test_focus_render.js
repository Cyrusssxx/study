/* 集合考点页运行时渲染契约：
 * jsdom 下加载 focus.html + 共享排版脚本，校验目录层级、正文容器、薄弱点空值处理。
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = __dirname;
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const data = JSON.parse(read('pwa/data/focus_points.json'));
const html = read('pwa/focus.html');
const fmt = read('pwa/js/note_format.js');

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log('FAIL ' + name + ' => ' + JSON.stringify(got)); }
}

(async () => {
  const dom = new JSDOM(html, { url: 'http://localhost/focus.html', runScripts: 'outside-only' });
  const w = dom.window;
  w.Element.prototype.scrollIntoView = function () { };
  w.fetch = async () => ({ ok: true, status: 200, json: async () => data });
  w.eval(fmt);

  const inlineStart = html.lastIndexOf('<script>') + '<script>'.length;
  const inlineEnd = html.lastIndexOf('</script>');
  w.eval(html.slice(inlineStart, inlineEnd));
  await new Promise(r => setTimeout(r, 100));

  const d = w.document;
  check('科目顶层目录 = 4', d.querySelectorAll('#focusToc .focus-toc-subj').length, 4);
  check('章级目录数量一致', d.querySelectorAll('#focusToc .focus-toc-ch[data-chapter]').length,
    data.subjects.reduce((a, s) => a + s.groups.length, 0));
  check('考点目录 = 数据条数', d.querySelectorAll('#focusToc .focus-toc-link').length, data.meta.count);
  check('正文卡片 = 数据条数', d.querySelectorAll('.focus-card').length, data.meta.count);
  check('默认不渲染讲义原文', d.querySelectorAll('.focus-card > .notes-body').length, 0);
  check('每张卡片有展开按钮', d.querySelectorAll('.focus-more[data-id]').length, data.meta.count);
  check('正文卡片复用 notes-section', d.querySelectorAll('.focus-card.notes-section').length, data.meta.count);
  check('薄弱提示块 = 99（删除 1 条）', d.querySelectorAll('.focus-weak').length, data.meta.count - 1);
  check('被删裸句不在 DOM', d.getElementById('os-00-01').textContent.includes('内核模式（管态，可执行特权指令）与用户模式（目态）。'), false);
  check('搜索仍能命中讲义原文', d.getElementById('os-00-06').dataset.search.includes('引导'), true);

  // 展开后按需注入讲义正文，长表套 notes 同款横滚壳
  const card = d.getElementById('os-00-06');
  w.toggleFocusNote(card.querySelector('.focus-more'));
  check('展开后有 notes-body', card.querySelectorAll('.notes-body.focus-note').length, 1);
  check('展开后正文非空', card.querySelector('.notes-body').textContent.length > 100, true);
  check('展开后长表横滚壳', card.querySelectorAll('.notes-table-wrap').length > 0, true);
  check('展开按钮变收起', card.querySelector('.focus-more').textContent.includes('收起'), true);
  w.toggleFocusNote(card.querySelector('.focus-more'));
  check('收起后隐藏正文', card.querySelector('.notes-body').hidden, true);

  // 被删裸句的考点展开后仍能取到讲义正文（数据未丢）
  const deleted = d.getElementById('os-00-01');
  w.toggleFocusNote(deleted.querySelector('.focus-more'));
  check('被删条目仍有讲义正文', deleted.querySelector('.notes-body').textContent.length > 100, true);
  check('滚动跟随已激活目录', d.querySelectorAll('#focusToc .focus-toc-link.active').length >= 1, true);

  console.log(`\n结果: ${pass} / ${pass + fail}${fail ? '，' + fail + ' 失败' : '，全部通过'}`);
  process.exit(fail ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
