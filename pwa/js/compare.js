/* 知识对比表页：专题表（compare_extra.json）+ 四科记忆卡表格卡（cards.json）。
 * 只读两个数据文件，不改任何本地学习数据；高亮照搬笔记页四色（黄/绿/蓝/粉）：
 * span.note-hl + 文本偏移 + 原文自愈，按表 ID 存 localStorage，不存行号。 */
(function () {
    'use strict';

    var SUBJECTS = [
        { key: 'os', name: '操作系统' },
        { key: 'co', name: '计算机组成原理' },
        { key: 'ds', name: '数据结构' },
        { key: 'cn', name: '计算机网络' }
    ];
    /* 章名兜底：cards.json 里 CO 全是裸「第N章」，其余科有章名但 chapterKey() 会剥掉。
       渲染时优先用数据里带名字的章，缺的再查这张表。 */
    var CHAPTER_NAMES = {
        co: { 1: '计算机系统概述', 2: '数据的表示和运算', 3: '存储系统', 4: '指令系统',
              5: '中央处理器', 6: '总线', 7: '输入/输出系统' },
        os: { 1: '计算机系统概述', 2: '进程与线程', 3: '内存管理', 4: '文件管理', 5: '输入/输出管理' },
        ds: { 1: '绪论', 2: '线性表', 3: '栈、队列和数组', 4: '串', 5: '树与二叉树',
              6: '图', 7: '查找', 8: '排序' },
        cn: { 1: '计算机网络体系结构', 2: '物理层', 3: '数据链路层', 4: '网络层', 5: '传输层', 6: '应用层' }
    };
    var HL_KEY = 'quiz408_compare_hl_v1';
    var $ = function (id) { return document.getElementById(id); };
    var escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return escMap[c]; }); };
    var plain = function (html) { return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); };
    var reEsc = function (s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };

    var params = new URLSearchParams(location.search);
    var subject = (params.get('subject') || 'os').toLowerCase();
    if (!SUBJECTS.some(function (s) { return s.key === subject; })) subject = 'os';

    var ALL = { cards: null, extra: null };
    var query = '';
    var highlights = [];
    /* 目录标签去重：section 与 title 常重复（如「4.4 CISC和RISC的基本概念 · 4.4 …」），
       只保留更长/更具体的那个，避免截图里那种叠字。 */
    function tocLabel(section, title) {
        var s = String(section || '').trim(), t = String(title || '').trim();
        if (!s) return t;
        if (!t) return s;
        if (s === t || s.indexOf(t) === 0 || t.indexOf(s) === 0) return s.length >= t.length ? s : t;
        return s + ' · ' + t;
    }

    /* 双色重点：蓝色 = 重点词，红色 = 易错 / 陷阱词。先转义再匹配，避免 HTML 注入。
     * 用占位符一次性标注，避免红蓝词相互嵌套；长词优先，防止短词切断长词。 */
    function cellHtml(text, keys, warns) {
        var out = esc(text);
        var marks = [];
        (warns || []).filter(function (k) { return k && String(k).length >= 1; })
            .map(function (k) { return { k: esc(k), cls: 'cmp-warn' }; })
            .concat((keys || []).filter(function (k) { return k && String(k).length >= 2; })
                .map(function (k) { return { k: esc(k), cls: 'cmp-key' }; }))
            .sort(function (a, b) { return b.k.length - a.k.length; })
            .forEach(function (m) {
                var ph = '\u0001' + marks.length + '\u0002';
                var re = new RegExp(reEsc(m.k), 'g');
                if (re.test(out)) {
                    marks.push('<b class="' + m.cls + '">' + m.k + '</b>');
                    out = out.replace(re, ph);
                }
            });
        marks.forEach(function (html, i) {
            out = out.split('\u0001' + i + '\u0002').join(html);
        });
        return out;
    }

    function setSubject(key) {
        subject = key;
        var u = new URL(location.href);
        u.searchParams.set('subject', key);
        history.replaceState(null, '', u.pathname + u.search);
        render();
    }

    function renderTabs() {
        $('cmpTabs').innerHTML = SUBJECTS.map(function (s) {
            return '<button type="button" data-subj="' + s.key + '"' + (s.key === subject ? ' class="active" aria-current="page"' : '')
                + '>' + esc(s.name) + '</button>';
        }).join('');
        $('cmpTabs').querySelectorAll('button').forEach(function (b) {
            b.addEventListener('click', function () { setSubject(b.dataset.subj); });
        });
    }

    function searchText(parts) {
        return esc(parts.filter(Boolean).join(' ').toLowerCase());
    }

    /* 结构小表：表下补充「字段 → 含义」，用键值两列，不套大色块。 */
    function structHtml(list) {
        if (!list || !list.length) return '';
        return list.map(function (st) {
            return '<div class="cmp-struct"><div class="cmp-struct-title">' + esc(st.title) + '</div>'
                + (st.rows || []).map(function (r) {
                    return '<div class="cmp-struct-row"><span>' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></div>';
                }).join('') + '</div>';
        }).join('');
    }

    function extraHtml(t, domId) {
        var head = '<thead><tr>' + t.headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead>';
        var body = '<tbody>' + t.rows.map(function (r) {
            return '<tr>' + r.map(function (c) { return '<td>' + cellHtml(c, t.emphasis || [], t.warn || []) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody>';
        var searchParts = [t.chapter, t.title, t.subtitle, t.tag, t.note].concat(t.headers, [].concat.apply([], t.rows));
        (t.structs || []).forEach(function (st) {
            searchParts.push(st.title);
            (st.rows || []).forEach(function (r) { searchParts.push(r[0], r[1]); });
        });
        var hay = searchText(searchParts);
        return '<details class="cmp-item cmp-featured" open id="' + esc(domId) + '" data-cmp-id="' + esc(t.id) + '" data-search="' + hay + '">'
            + '<summary><span class="cmp-tag">' + esc(t.tag || '专题') + '</span>'
            + '<span class="cmp-item-title">' + esc(t.title) + '</span>'
            + '<span class="cmp-item-sub">' + esc(t.chapter) + '</span></summary>'
            + '<div class="cmp-item-body">'
            + (t.subtitle ? '<p class="cmp-subtitle">' + esc(t.subtitle) + '</p>' : '')
            + '<div class="cmp-table"><table><colgroup>' + t.headers.map(function () { return '<col>'; }).join('') + '</colgroup>'
            + head + body + '</table></div>'
            + structHtml(t.structs)
            + (t.note ? '<div class="cmp-note">' + esc(t.note) + '</div>' : '')
            + '</div></details>';
    }

    function cardHtml(c, domId) {
        var tables = c.tables || [];
        var sub = tables.map(function (t) {
            return '<div class="cmp-sub">' + esc(t.sub || '重点表格') + '</div>'
                + '<div class="cmp-table">' + (t.html || '') + '</div>';
        }).join('');
        var hay = searchText([c.chapter, c.section, c.title].concat(tables.map(function (t) { return t.sub + ' ' + plain(t.html); })));
        return '<details class="cmp-item" open id="' + esc(domId) + '" data-cmp-id="' + esc(c.id) + '" data-search="' + hay + '">'
            + '<summary><span class="cmp-item-title">' + esc(tocLabel(c.section || c.chapter || '', c.title.replace(/^表格\s*·\s*/, ''))) + '</span>'
            + '<span class="cmp-count">' + tables.length + ' 张表</span></summary>'
            + '<div class="cmp-item-body">' + sub + '</div></details>';
    }

    function groupHtml(title, items, hint, id) {
        if (!items.length) return '';
        return '<section class="cmp-group"' + (id ? ' id="' + esc(id) + '"' : '') + '><h2 class="cmp-group-title">' + esc(title)
            + '<span>' + esc(hint || (items.length + ' 组')) + '</span></h2>'
            + items.join('') + '</section>';
    }

    /* 两级目录：大章（可折叠）+ 该章下每张表的小节。滚动时自动展开当前章并高亮小节。 */
    var tocPauseUntil = 0, tocTicking = false;
    function renderToc(entries) {
        var list = $('cmpTocList');
        if (!list) return;
        list.innerHTML = entries.map(function (e, i) {
            return '<div class="cmp-toc-group">'
                + '<button type="button" class="cmp-toc-ch' + (i > 0 ? ' collapsed' : '') + '" data-goto="' + esc(e.id) + '" title="' + esc(e.title) + '">'
                + '<span class="cmp-toc-arrow" title="展开/收起本节小节">▾</span>'
                + esc(e.title) + '<span class="toc-count">' + e.children.length + '</span></button>'
                + '<div class="cmp-toc-subs">' + e.children.map(function (c) {
                    return '<button type="button" class="cmp-toc-sub" data-goto="' + esc(c.id)
                        + '" title="' + esc(c.title) + '">'
                        + (c.tag ? '<span class="cmp-toc-tag">' + esc(c.tag) + '</span>' : '')
                        + esc(c.title) + '</button>';
                }).join('') + '</div></div>';
        }).join('');
    }
    function gotoId(id) {
        var target = $(id);
        if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    function setActiveToc(ch, sub) {
        var list = $('cmpTocList');
        if (!list) return;
        list.querySelectorAll('button').forEach(function (b) { b.classList.remove('active'); });
        if (ch) ch.classList.add('active');
        if (sub) sub.classList.add('active');
    }
    /* 目录跟随正文滚动：当前表所在大章自动展开，小节高亮并带进目录可视区。
     * 用户手动滚/拖目录时暂停 2.5s，避免抢滚动条（与笔记页同口径）。 */
    function syncTocFollow() {
        var list = $('cmpTocList'), body = $('cmpBody');
        if (!list || !body) return;
        var items = [].slice.call(body.querySelectorAll('.cmp-item:not([hidden])'));
        if (!items.length) return;
        var current = null;
        items.forEach(function (el) { if (el.getBoundingClientRect().top <= 90) current = el; });
        if (!current) current = items[0];
        var sub = list.querySelector('.cmp-toc-sub[data-goto="' + current.id + '"]');
        if (!sub) return;
        var ch = sub.closest('.cmp-toc-group') && sub.closest('.cmp-toc-group').querySelector('.cmp-toc-ch');
        /* 同一时刻只展开当前章，滚一圈也不会全展开 */
        list.querySelectorAll('.cmp-toc-ch').forEach(function (b) {
            b.classList.toggle('collapsed', b !== ch);
        });
        setActiveToc(ch, sub);
        if (Date.now() < tocPauseUntil) return;
        var tr = list.getBoundingClientRect(), lr = sub.getBoundingClientRect();
        if (!tr.height || !lr.height) return;
        var pad = 18;
        if (lr.top < tr.top + pad || lr.bottom > tr.bottom - pad) {
            list.scrollTop += lr.top - tr.top - (tr.height - lr.height) / 2;
        }
    }
    function initToc() {
        var toc = $('cmpToc'), list = $('cmpTocList'), toggle = $('cmpTocToggle'), openBtn = $('cmpTocOpen');
        if (!toc || !list || !toggle) return;
        /* 文档流侧栏：目录内 « 收起，正文顶栏「📑 目录」展开。宽度过渡，按钮不跳动。 */
        function setOpen(open) {
            toc.classList.toggle('open', open);
            toggle.textContent = open ? '«' : '»';
            toggle.title = open ? '收起目录' : '展开目录';
            if (openBtn) openBtn.hidden = open;
        }
        setOpen(true);
        toggle.addEventListener('click', function () { setOpen(!toc.classList.contains('open')); });
        if (openBtn) openBtn.addEventListener('click', function () { setOpen(true); });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && toc.classList.contains('open')) setOpen(false);
        });
        /* 事件委托：render 重绘目录后无需重复绑定。 */
        list.addEventListener('click', function (e) {
            var arrow = e.target.closest && e.target.closest('.cmp-toc-arrow');
            if (arrow) {
                e.stopPropagation();
                var ch0 = arrow.closest('.cmp-toc-ch');
                if (ch0) ch0.classList.toggle('collapsed');
                return;
            }
            var ch = e.target.closest && e.target.closest('.cmp-toc-ch');
            if (ch) {
                list.querySelectorAll('.cmp-toc-ch').forEach(function (b) {
                    b.classList.toggle('collapsed', b !== ch);
                });
                gotoId(ch.dataset.goto);
                setActiveToc(ch, null);
                return;
            }
            var sub = e.target.closest && e.target.closest('.cmp-toc-sub');
            if (sub) {
                var group = sub.closest('.cmp-toc-group');
                var ch2 = group && group.querySelector('.cmp-toc-ch');
                if (ch2) {
                    list.querySelectorAll('.cmp-toc-ch').forEach(function (b) {
                        b.classList.toggle('collapsed', b !== ch2);
                    });
                }
                gotoId(sub.dataset.goto);
                setActiveToc(ch2, sub);
                /* 点击小节后不自动收起：目录悬浮覆盖、不占宽，收起状态交给箭头按钮 */
            }
        });
        ['wheel', 'touchmove', 'pointerdown'].forEach(function (ev) {
            list.addEventListener(ev, function () { tocPauseUntil = Date.now() + 2500; }, { passive: true });
        });
        window.addEventListener('scroll', function () {
            if (tocTicking) return;
            tocTicking = true;
            requestAnimationFrame(function () { tocTicking = false; syncTocFollow(); });
        }, { passive: true });
    }

    function render() {
        /* 没有表格的卡片/章节整个隐藏，不产生空标题。 */
        var cards = (ALL.cards.cards[subject] || []).filter(function (c) { return (c.tables || []).length; });
        /* 易错表置顶：tag=易错 排在最前，组内维持数据原顺序；高亮按业务 id 存，不受影响。 */
        var extras = ALL.extra.tables.filter(function (t) { return t.subject === subject; }).sort(function (a, b) {
            return (a.tag === '易错' ? 0 : 1) - (b.tag === '易错' ? 0 : 1);
        });
        var tableCount = extras.length + cards.reduce(function (n, c) { return n + (c.tables || []).length; }, 0);
        var name = SUBJECTS.filter(function (s) { return s.key === subject; })[0].name;
        document.title = name + ' · 知识对比表 - 408刷题';
        $('cmpTitle').textContent = name + ' · 知识对比表';
        var toc = [], html = '', seq = 0;
        /* 专题表按章节归入各章，与表格卡同章合并；章内专题表在前、易错优先。 */
        var groups = {}, gcount = {}, chapterNames = {};
        function chapterKey(ch) {
            var m = /第\s*(\d+)\s*章/.exec(ch || '');
            return m ? '第' + Number(m[1]) + '章' : (ch || '其它章节');
        }
        /* 从原始 chapter 里捞章名；「第3章 · 3.5 虚拟存储器」这种是节，不当章名。 */
        function learnChapterName(ch) {
            var m = /第\s*(\d+)\s*章/.exec(ch || '');
            if (!m) return;
            var rest = String(ch).slice(m[0].length).replace(/^[\s·:：-]+/, '').trim();
            if (!rest || /^\d+(\.\d+)*\s/.test(rest) || /^\d+(\.\d+)*$/.test(rest)) return;
            var n = Number(m[1]);
            if (!chapterNames[n]) chapterNames[n] = rest.split(/\s*\/\s*/)[0].trim();
        }
        function chapterLabel(key) {
            var m = /第(\d+)章/.exec(key || '');
            if (!m) return key || '其它章节';
            var n = Number(m[1]);
            /* 王道章名表优先：CO 的专题表 chapter 里混着「溢出判断」这种主题词，不能当章名 */
            var nm = (CHAPTER_NAMES[subject] && CHAPTER_NAMES[subject][n]) || chapterNames[n] || '';
            return '第' + n + '章' + (nm ? ' ' + nm : '');
        }
        cards.forEach(function (c) { learnChapterName(c.chapter); });
        extras.forEach(function (t) { learnChapterName(t.chapter); });
        function addGroup(ch, entry, tableCount) {
            var k = chapterKey(ch);
            if (!groups[k]) { groups[k] = []; gcount[k] = 0; }
            groups[k].push(entry);
            gcount[k] += tableCount;
        }
        extras.forEach(function (t) {
            var did = 'cmp-it-' + (seq++);
            addGroup(t.chapter, { id: did, html: extraHtml(t, did), title: t.title, tag: t.tag || '' }, 1);
        });
        cards.forEach(function (c) {
            var did = 'cmp-it-' + (seq++);
            addGroup(c.chapter, { id: did, html: cardHtml(c, did),
                                  title: tocLabel(c.section, c.title.replace(/^表格\s*·\s*/, '')), tag: '' },
                     (c.tables || []).length);
        });
        /* 章节排序：第1章 → 第7章 → 其它 */
        var order = Object.keys(groups).sort(function (a, b) {
            var na = /第(\d+)章/.exec(a), nb = /第(\d+)章/.exec(b);
            if (na && nb) return Number(na[1]) - Number(nb[1]);
            if (na) return -1;
            if (nb) return 1;
            return a.localeCompare(b);
        });
        order.forEach(function (ch, i) {
            var gid = 'cmp-g-ch' + i, label = chapterLabel(ch);
            toc.push({ id: gid, title: label,
                       children: groups[ch].map(function (e) {
                           return { id: e.id, title: e.title, tag: e.tag };
                       }) });
            html += groupHtml(label, groups[ch].map(function (e) { return e.html; }),
                              groups[ch].length + ' 组 · ' + gcount[ch] + ' 张表', gid);
        });
        $('cmpBody').innerHTML = html || '<div class="cmp-empty">本科目暂无对比表</div>';
        renderToc(toc);
        syncTocFollow();
        $('cmpStat').textContent = '共 ' + order.length + ' 个章节 · ' + cards.length + ' 组表格卡 · '
            + tableCount + ' 张表（含 ' + extras.length + ' 张专题表）';
        if ($('cmpTocHint')) $('cmpTocHint').textContent = toc.length + ' 章 · ' +
            toc.reduce(function (a, g) { return a + g.children.length; }, 0) + ' 表';
        applyFilter();
        reapplyHighlights();
    }

    function applyFilter() {
        var items = $('cmpBody').querySelectorAll('.cmp-item');
        var shown = 0;
        items.forEach(function (el) {
            var hit = !query || el.dataset.search.indexOf(query) !== -1;
            el.hidden = !hit;
            if (hit) shown += 1;
            if (hit && query) el.open = true;
        });
        $('cmpBody').querySelectorAll('.cmp-group').forEach(function (g) {
            g.hidden = !!query && !g.querySelector('.cmp-item:not([hidden])');
        });
        $('cmpFilterStat').textContent = query ? ('匹配 ' + shown + ' 组') : '';
    }

    /* ---------- 四色划词高亮：照搬笔记页（span.note-hl + 文本偏移 + 原文自愈） ----------
     * 条目 {id, start, end, color, text}，按表 ID 存 localStorage，不存行号。
     * 偏移漂了用 text 在附近找回来；兼容旧版 {id, quote, nth}，还原时升级。 */
    var HL_COLORS = ['yellow', 'green', 'blue', 'pink'];
    function loadHl() {
        try {
            var raw = JSON.parse(localStorage.getItem(HL_KEY) || '[]') || [];
            highlights = raw.map(function (it) {
                if (it && it.quote && typeof it.nth === 'number') {
                    return { id: it.id, text: it.quote, start: -1, end: -1, color: 'yellow' };
                }
                return it;
            });
        } catch (e) { highlights = []; }
    }
    function saveHl() {
        try { localStorage.setItem(HL_KEY, JSON.stringify(highlights)); } catch (e) { /* 隐私模式忽略 */ }
    }
    function cleanTextOf(root) {
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
        var str = '';
        while (walker.nextNode()) str += walker.currentNode.nodeValue;
        return str;
    }
    /* 选区端点相对 root 的纯文本字符偏移，口径与 cleanTextOf / wrapRange 一致。 */
    function offsetInRoot(root, container, offset) {
        var target = container.nodeType === 3 ? container : (container.childNodes[offset] || null);
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
        var pos = 0, node;
        while ((node = walker.nextNode())) {
            if (container.nodeType === 3) {
                if (node === container) return pos + offset;
            } else if (target && (target === node || (target.contains && target.contains(node)))) {
                return pos;
            }
            pos += node.nodeValue.length;
        }
        return pos;
    }
    /* 把 [start,end) 的每段文本逐片包进 span，支持跨内联标签（如 .cmp-key 加粗）。 */
    function wrapRange(root, start, end, cls, ds) {
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
        var pos = 0, node, pieces = [];
        while ((node = walker.nextNode())) {
            var len = node.nodeValue.length, ns = pos, ne = pos + len;
            pos = ne;
            if (ne <= start || ns >= end) continue;
            pieces.push({ node: node, s: Math.max(start, ns) - ns, e: Math.min(end, ne) - ns });
        }
        for (var i = pieces.length - 1; i >= 0; i -= 1) {
            var p = pieces[i], range = document.createRange();
            range.setStart(p.node, p.s);
            range.setEnd(p.node, p.e);
            var span = document.createElement('span');
            span.className = cls;
            if (ds) { span.dataset.start = ds.start; span.dataset.color = ds.color; }
            range.surroundContents(span);
        }
    }
    function bodyOf(n) {
        var el = n && (n.nodeType === 1 ? n : n.parentElement);
        return el ? el.closest('.cmp-item-body') : null;
    }
    function reapplyHighlights() {
        if (!highlights.length) return;
        var byId = {}, changed = false;
        highlights.forEach(function (it) { (byId[it.id] = byId[it.id] || []).push(it); });
        $('cmpBody').querySelectorAll('.cmp-item').forEach(function (item) {
            var list = byId[item.dataset.cmpId];
            var body = list && item.querySelector('.cmp-item-body');
            if (!body) return;
            var full = cleanTextOf(body);
            list.sort(function (a, b) { return a.start - b.start; });
            list.forEach(function (it) {
                var start = it.start, end = it.end;
                if (start < 0 || end <= start || full.slice(start, end) !== it.text) {
                    if (!it.text) return;
                    var near = full.indexOf(it.text, Math.max(0, start - 500));
                    var idx = (near >= 0 && near <= start + 5000) ? near : full.indexOf(it.text);
                    if (idx < 0) return;
                    start = idx; end = idx + it.text.length;
                    it.start = start; it.end = end; changed = true;
                }
                wrapRange(body, start, end, 'note-hl note-hl-' + it.color, { start: start, color: it.color });
            });
        });
        if (changed) saveHl();
    }

    var hlToolbar = null, hlMouseupTimer = null;
    function hideHlToolbar() { if (hlToolbar) { hlToolbar.remove(); hlToolbar = null; } }
    function colorDots(cur) {
        return HL_COLORS.map(function (c) {
            return '<span class="hl-dot hl-dot-' + c + (c === cur ? ' hl-dot-cur' : '')
                + '" data-color="' + c + '" title="' + (cur ? '换成' : '') + c + '高亮"></span>';
        }).join('');
    }
    function placeHlToolbar(rect, only) {
        hlToolbar.className = 'hl-toolbar' + (only ? ' hl-cancel-only' : '');
        document.body.appendChild(hlToolbar);
        hlToolbar.style.top = (window.scrollY + rect.top - hlToolbar.offsetHeight - 8) + 'px';
        hlToolbar.style.left = (window.scrollX + rect.left) + 'px';
    }
    function showHlToolbar() {
        if (hlToolbar && hlToolbar.classList.contains('hl-cancel-only')) return;
        var sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) { hideHlToolbar(); return; }
        var range = sel.getRangeAt(0), body = bodyOf(range.startContainer);
        if (!body || bodyOf(range.endContainer) !== body) { hideHlToolbar(); return; }
        var text = sel.toString();
        if (text.trim().length < 2 || text.length > 300) { hideHlToolbar(); return; }
        hideHlToolbar();
        hlToolbar = document.createElement('div');
        hlToolbar.innerHTML = colorDots('') + '<span class="hl-cancel" title="取消高亮">✕</span>';
        placeHlToolbar(range.getBoundingClientRect(), false);
        hlToolbar.querySelectorAll('.hl-dot').forEach(function (dot) {
            dot.addEventListener('click', function () { applyHighlight(body, range, dot.dataset.color); });
        });
        hlToolbar.querySelector('.hl-cancel').addEventListener('click', function () {
            window.getSelection().removeAllRanges();
            hideHlToolbar();
        });
    }
    function showHlCancelFor(span) {
        clearTimeout(hlMouseupTimer);
        hideHlToolbar();
        var cur = span.dataset.color || '';
        hlToolbar = document.createElement('div');
        hlToolbar.innerHTML = colorDots(cur) + '<span class="hl-cancel" title="取消高亮">✕ 取消高亮</span>';
        placeHlToolbar(span.getBoundingClientRect(), true);
        hlToolbar.querySelectorAll('.hl-dot').forEach(function (dot) {
            dot.addEventListener('click', function () {
                if (dot.dataset.color === cur) { hideHlToolbar(); return; }
                changeHlColor(span, dot.dataset.color);
                hideHlToolbar();
            });
        });
        hlToolbar.querySelector('.hl-cancel').addEventListener('click', function () {
            removeHighlight(span);
            hideHlToolbar();
        });
    }
    function applyHighlight(body, range, color) {
        var start = offsetInRoot(body, range.startContainer, range.startOffset);
        var end = offsetInRoot(body, range.endContainer, range.endOffset);
        if (end <= start) { hideHlToolbar(); return; }
        var item = body.closest('.cmp-item');
        highlights.push({ id: item.dataset.cmpId, start: start, end: end, color: color, text: range.toString() });
        wrapRange(body, start, end, 'note-hl note-hl-' + color, { start: start, color: color });
        window.getSelection().removeAllRanges();
        hideHlToolbar();
        saveHl();
    }
    /* 同一条高亮跨单元格会拆成多个 span，按 id + start + 旧色一起改，避免残留。 */
    function changeHlColor(span, newColor) {
        var id = span.closest('.cmp-item').dataset.cmpId;
        var start = +span.dataset.start, oldColor = span.dataset.color;
        highlights.forEach(function (it) {
            if (it.id === id && it.start === start && it.color === oldColor) it.color = newColor;
        });
        span.closest('.cmp-item').querySelectorAll('.note-hl').forEach(function (s) {
            if (+s.dataset.start === start && s.dataset.color === oldColor) {
                s.dataset.color = newColor;
                s.classList.remove('note-hl-' + oldColor);
                s.classList.add('note-hl-' + newColor);
            }
        });
        saveHl();
    }
    function removeHighlight(span) {
        var item = span.closest('.cmp-item'), id = item.dataset.cmpId;
        var start = +span.dataset.start, color = span.dataset.color;
        highlights = highlights.filter(function (it) {
            return !(it.id === id && it.start === start && it.color === color);
        });
        item.querySelectorAll('.note-hl').forEach(function (s) {
            if (+s.dataset.start !== start || s.dataset.color !== color) return;
            var p = s.parentNode;
            while (s.firstChild) p.insertBefore(s.firstChild, s);
            p.removeChild(s);
            p.normalize();
        });
        saveHl();
    }
    function initHighlight() {
        loadHl();
        $('cmpBody').addEventListener('click', function (e) {
            var span = e.target.closest && e.target.closest('.note-hl');
            if (span) { e.stopPropagation(); showHlCancelFor(span); }
        });
        $('cmpBody').addEventListener('mouseup', function () {
            clearTimeout(hlMouseupTimer);
            hlMouseupTimer = setTimeout(showHlToolbar, 0);
        });
        document.addEventListener('mousedown', function (e) {
            if (hlToolbar && !hlToolbar.contains(e.target)) hideHlToolbar();
        });
    }

    function init() {
        renderTabs();
        initToc();
        initHighlight();
        $('cmpSearch').addEventListener('input', function (e) {
            query = e.target.value.trim().toLowerCase();
            applyFilter();
        });
        Promise.all([
            fetch('data/cards.json').then(function (r) { if (!r.ok) throw new Error('cards.json'); return r.json(); }),
            fetch('data/compare_extra.json').then(function (r) { if (!r.ok) throw new Error('compare_extra.json'); return r.json(); })
        ]).then(function (res) {
            ALL.cards = res[0];
            ALL.extra = res[1];
            render();
        }).catch(function (e) {
            $('cmpBody').innerHTML = '<div class="cmp-empty">对比表加载失败：' + esc(e.message)
                + '。检查 data/cards.json 与 data/compare_extra.json 是否存在后刷新。</div>';
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
