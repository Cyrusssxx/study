/* 知识对比表页：专题表（compare_extra.json）+ 四科记忆卡表格卡（cards.json）。
 * 只读两个数据文件，不改任何本地学习数据；表格 HTML 是项目内已有真源，原样渲染。 */
(function () {
    'use strict';

    var SUBJECTS = [
        { key: 'os', name: '操作系统' },
        { key: 'co', name: '计算机组成原理' },
        { key: 'ds', name: '数据结构' },
        { key: 'cn', name: '计算机网络' }
    ];
    var $ = function (id) { return document.getElementById(id); };
    var escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return escMap[c]; }); };
    var plain = function (html) { return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); };

    var params = new URLSearchParams(location.search);
    var subject = (params.get('subject') || 'os').toLowerCase();
    if (!SUBJECTS.some(function (s) { return s.key === subject; })) subject = 'os';

    var ALL = { cards: null, extra: null };
    var query = '';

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
            return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody>';
        var hay = searchText([t.chapter, t.title, t.subtitle, t.tag, t.note].concat(t.headers, [].concat.apply([], t.rows)));
        return '<details class="cmp-item cmp-featured" open data-search="' + hay + '">'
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
        return '<details class="cmp-item" data-search="' + hay + '">'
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
        var cards = ALL.cards.cards[subject] || [];
        var extras = ALL.extra.tables.filter(function (t) { return t.subject === subject; });
        var tableCount = extras.length + cards.reduce(function (n, c) { return n + (c.tables || []).length; }, 0);
        var name = SUBJECTS.filter(function (s) { return s.key === subject; })[0].name;
        document.title = name + ' · 知识对比表 - 408刷题';
        $('cmpTitle').textContent = name + ' · 知识对比表';
        var html = groupHtml('专题对比表', extras.map(extraHtml), extras.length + ' 张');
        cards.forEach(function (c) {
            html += groupHtml(c.chapter || '其它章节', [cardHtml(c)], (c.tables || []).length + ' 张表');
        });
        $('cmpBody').innerHTML = html || '<div class="cmp-empty">本科目暂无对比表</div>';
        $('cmpStat').textContent = '共 ' + cards.length + ' 组表格卡 · ' + tableCount + ' 张表（含 ' + extras.length + ' 张专题表）';
        applyFilter();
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

    function init() {
        renderTabs();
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
