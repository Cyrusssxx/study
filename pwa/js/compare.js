/* 知识对比表页：专题表（compare_extra.json）+ 四科记忆卡表格卡（cards.json）。
 * 只读两个数据文件，不改任何本地学习数据；高亮存 localStorage，按「表 ID + 原文 + 第几次出现」锚定，
 * 不依赖行号，内容增删或行号漂移都不会错位。 */
(function () {
    'use strict';

    var SUBJECTS = [
        { key: 'os', name: '操作系统' },
        { key: 'co', name: '计算机组成原理' },
        { key: 'ds', name: '数据结构' },
        { key: 'cn', name: '计算机网络' }
    ];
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

    /* 重点词加粗：只包住纯文本片段，先转义再匹配，避免 HTML 注入。 */
    function cellHtml(text, keys) {
        var out = esc(text);
        (keys || []).filter(function (k) { return k && String(k).length >= 2; }).forEach(function (k) {
            var ek = esc(k);
            out = out.replace(new RegExp(reEsc(ek), 'g'), '<b class="cmp-key">' + ek + '</b>');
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

    function extraHtml(t) {
        var head = '<thead><tr>' + t.headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead>';
        var body = '<tbody>' + t.rows.map(function (r) {
            return '<tr>' + r.map(function (c) { return '<td>' + cellHtml(c, t.emphasis || []) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody>';
        var hay = searchText([t.chapter, t.title, t.subtitle, t.tag, t.note].concat(t.headers, [].concat.apply([], t.rows)));
        return '<details class="cmp-item cmp-featured" open data-cmp-id="' + esc(t.id) + '" data-search="' + hay + '">'
            + '<summary><span class="cmp-tag">' + esc(t.tag || '专题') + '</span>'
            + '<span class="cmp-item-title">' + esc(t.title) + '</span>'
            + '<span class="cmp-item-sub">' + esc(t.chapter) + '</span></summary>'
            + '<div class="cmp-item-body">'
            + (t.subtitle ? '<p class="cmp-subtitle">' + esc(t.subtitle) + '</p>' : '')
            + '<div class="cmp-table"><table><colgroup>' + t.headers.map(function () { return '<col>'; }).join('') + '</colgroup>'
            + head + body + '</table></div>'
            + (t.note ? '<div class="cmp-note">' + esc(t.note) + '</div>' : '')
            + '</div></details>';
    }

    function cardHtml(c) {
        var tables = c.tables || [];
        var sub = tables.map(function (t) {
            return '<div class="cmp-sub">' + esc(t.sub || '重点表格') + '</div>'
                + '<div class="cmp-table">' + (t.html || '') + '</div>';
        }).join('');
        var hay = searchText([c.chapter, c.section, c.title].concat(tables.map(function (t) { return t.sub + ' ' + plain(t.html); })));
        return '<details class="cmp-item" data-cmp-id="' + esc(c.id) + '" data-search="' + hay + '">'
            + '<summary><span class="cmp-item-title">' + esc(c.section || c.chapter || '') + ' · ' + esc(c.title.replace(/^表格\s*·\s*/, '')) + '</span>'
            + '<span class="cmp-count">' + tables.length + ' 张表</span></summary>'
            + '<div class="cmp-item-body">' + sub + '</div></details>';
    }

    function groupHtml(title, items, hint) {
        if (!items.length) return '';
        return '<section class="cmp-group"><h2 class="cmp-group-title">' + esc(title)
            + '<span>' + esc(hint || (items.length + ' 组')) + '</span></h2>'
            + items.join('') + '</section>';
    }

    function render() {
        /* 没有表格的卡片/章节整个隐藏，不产生空标题。 */
        var cards = (ALL.cards.cards[subject] || []).filter(function (c) { return (c.tables || []).length; });
        var extras = ALL.extra.tables.filter(function (t) { return t.subject === subject; });
        var tableCount = extras.length + cards.reduce(function (n, c) { return n + (c.tables || []).length; }, 0);
        var name = SUBJECTS.filter(function (s) { return s.key === subject; })[0].name;
        document.title = name + ' · 知识对比表 - 408刷题';
        $('cmpTitle').textContent = name + ' · 知识对比表';
        var html = groupHtml('专题对比表', extras.map(extraHtml), extras.length + ' 张');
        /* 同章节卡片合并到一个章节分组，不再重复标题。 */
        var groups = {}, order = [];
        cards.forEach(function (c) {
            var ch = c.chapter || '其它章节';
            if (!groups[ch]) { groups[ch] = []; order.push(ch); }
            groups[ch].push(cardHtml(c));
        });
        order.forEach(function (ch) {
            var n = groups[ch].length;
            html += groupHtml(ch, groups[ch], n + ' 组 · '
                + cards.filter(function (c) { return (c.chapter || '其它章节') === ch; })
                    .reduce(function (a, c) { return a + c.tables.length; }, 0) + ' 张表');
        });
        $('cmpBody').innerHTML = html || '<div class="cmp-empty">本科目暂无对比表</div>';
        $('cmpStat').textContent = '共 ' + order.length + ' 个章节 · ' + cards.length + ' 组表格卡 · '
            + tableCount + ' 张表（含 ' + extras.length + ' 张专题表）';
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

    /* ---------- 文本锚点高亮：不存行号，只存表 ID + 原文 + 第几次出现 ---------- */
    function loadHl() {
        try { highlights = JSON.parse(localStorage.getItem(HL_KEY) || '[]') || []; }
        catch (e) { highlights = []; }
    }
    function saveHl() {
        try { localStorage.setItem(HL_KEY, JSON.stringify(highlights)); } catch (e) { /* 隐私模式忽略 */ }
    }
    function textIndex(root) {
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode: function (n) {
                if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
                if (n.parentElement && n.parentElement.closest('.cmp-hl')) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        var nodes = [], str = '', parts = [];
        while (walker.nextNode()) {
            var n = walker.currentNode;
            nodes.push(n);
            parts.push({ node: n, start: str.length, end: str.length + n.nodeValue.length });
            str += n.nodeValue;
        }
        return { str: str, parts: parts };
    }
    function wrapQuote(root, quote, nth) {
        var idx = textIndex(root), from = -1, hit = -1;
        while ((from = idx.str.indexOf(quote, from + 1)) !== -1) {
            if (hit === nth) break;
            hit += 1;
        }
        if (from < 0 || hit !== nth) return false;
        var end = from + quote.length;
        idx.parts.forEach(function (p) {
            var a = Math.max(from, p.start), b = Math.min(end, p.end);
            if (b <= a) return;
            var t = p.node.nodeValue;
            var before = t.slice(0, a - p.start), mid = t.slice(a - p.start, b - p.start), after = t.slice(b - p.start);
            var parent = p.node.parentNode;
            if (!parent) return;
            if (before) parent.insertBefore(document.createTextNode(before), p.node);
            var mark = document.createElement('mark');
            mark.className = 'cmp-hl';
            mark.dataset.cmpId = root.closest('.cmp-item').dataset.cmpId;
            mark.dataset.cmpQuote = quote;
            mark.dataset.cmpNth = String(nth);
            mark.textContent = mid;
            parent.insertBefore(mark, p.node);
            if (after) parent.insertBefore(document.createTextNode(after), p.node);
            parent.removeChild(p.node);
        });
        return true;
    }
    function reapplyHighlights() {
        if (!highlights.length) return;
        $('cmpBody').querySelectorAll('.cmp-item').forEach(function (item) {
            var id = item.dataset.cmpId;
            highlights.filter(function (h) { return h.id === id; }).forEach(function (h) {
                var root = item.querySelector('.cmp-item-body');
                if (root) wrapQuote(root, h.quote, h.nth);
            });
        });
    }
    function selectedInfo() {
        var sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
        var quote = sel.toString().trim(); /* 保留原始空白，按原文锚定；不做行号映射 */
        if (quote.length < 2 || quote.length > 300) return null;
        var node = sel.anchorNode;
        var el = node && (node.nodeType === 1 ? node : node.parentElement);
        var item = el && el.closest('.cmp-item');
        var body = item && item.querySelector('.cmp-item-body');
        if (!body || !body.contains(sel.focusNode)) return null;
        var range = sel.getRangeAt(0);
        /* 选区起点之前同文串出现几次，就是本次的 nth；不用行号。 */
        var pre = range.cloneRange();
        pre.selectNodeContents(body);
        pre.setEnd(range.startContainer, range.startOffset);
        var prefix = pre.toString(), before = 0, p = -1;
        while ((p = prefix.indexOf(quote, p + 1)) !== -1) before += 1;
        return { id: item.dataset.cmpId, quote: quote, nth: before, rect: range.getBoundingClientRect() };
    }
    function findItem(id) {
        var list = $('cmpBody').querySelectorAll('.cmp-item');
        for (var i = 0; i < list.length; i += 1) if (list[i].dataset.cmpId === id) return list[i];
        return null;
    }
    function initHighlight() {
        loadHl();
        var btn = $('cmpHlBtn'), pending = null;
        document.addEventListener('mouseup', function (e) {
            if (e.target.closest && e.target.closest('#cmpHlBtn')) return;
            var info = selectedInfo();
            if (!info) { btn.classList.remove('show'); pending = null; return; }
            pending = info;
            btn.style.left = Math.max(8, Math.min(window.innerWidth - 100, info.rect.left + info.rect.width / 2 - 42)) + 'px';
            btn.style.top = Math.max(8, info.rect.top - 40) + 'px';
            btn.classList.add('show');
        });
        btn.addEventListener('mousedown', function (e) { e.preventDefault(); });
        btn.addEventListener('click', function () {
            if (!pending) return;
            var h = { id: pending.id, quote: pending.quote, nth: pending.nth };
            var exists = highlights.some(function (x) { return x.id === h.id && x.quote === h.quote && x.nth === h.nth; });
            var item = findItem(h.id);
            var ok = item && wrapQuote(item.querySelector('.cmp-item-body'), h.quote, h.nth);
            if (ok && !exists) { highlights.push(h); saveHl(); }
            window.getSelection().removeAllRanges();
            btn.classList.remove('show');
            pending = null;
        });
        $('cmpBody').addEventListener('click', function (e) {
            var mark = e.target.closest && e.target.closest('mark.cmp-hl');
            if (!mark) return;
            var id = mark.dataset.cmpId, quote = mark.dataset.cmpQuote, nth = Number(mark.dataset.cmpNth || 0);
            var i = -1;
            highlights.forEach(function (h, k) { if (i < 0 && h.id === id && h.quote === quote && h.nth === nth) i = k; });
            if (i >= 0) { highlights.splice(i, 1); saveHl(); }
            /* 跨单元格的同一条高亮会拆成多个 mark，点击一次全撤。 */
            $('cmpBody').querySelectorAll('mark.cmp-hl').forEach(function (m) {
                if (m.dataset.cmpId !== id || m.dataset.cmpQuote !== quote || Number(m.dataset.cmpNth || 0) !== nth) return;
                var parent = m.parentNode;
                parent.insertBefore(document.createTextNode(m.textContent), m);
                parent.removeChild(m);
            });
        });
        $('cmpHlClear').addEventListener('click', function () {
            highlights = highlights.filter(function (h) { return !findItem(h.id); });
            saveHl();
            $('cmpBody').querySelectorAll('mark.cmp-hl').forEach(function (m) {
                var p = m.parentNode;
                p.insertBefore(document.createTextNode(m.textContent), m);
                p.removeChild(m);
            });
        });
    }

    function init() {
        renderTabs();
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
