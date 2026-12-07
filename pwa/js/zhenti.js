/* ================= 真题套卷（zhenti.html）=================
 * 数据源：data/zt/zt_YYYY.json —— 2009-2026 全量真题（每年 47 题 = 40 选择 + 7 大题）。
 *   item 字段：{i 题号, t 1单选/2大题/3综合, s 分值, a 答案字母, sid 科目,
 *               q 题干HTML, o 选项HTML[], an 解析HTML, qid 题库映射id|null, ans?}
 *   SVG 外置于 data/zt_svg/：题干里留 <div class="zt-svgholder" data-svg="名">，渲染后异步注入。
 * 交互 id（收藏/作答/笔记）：有题库映射用 qid（与刷题页互通），否则用 {sid}_zt{year}_{i}。
 * 判分：客户端用 a 字段，写库复用 backend 的 applyAnswer（进度 + 错题本）。 */
(function () {
    'use strict';

    const SUBJ_NAME = { ds: '数据结构', co: '计算机组成原理', os: '操作系统', cn: '计算机网络' };
    const SUBJ_ORDER = ['ds', 'co', 'os', 'cn'];
    const LETTERS = ['A', 'B', 'C', 'D'];
    // 卷标题：真题 = 年份数字，模拟卷 = 形如 mock1 的字符串（index.json 的 mocks 里登记）
    // 统一成一段文案，供目录/标题/答案速查/备注弹窗复用，避免多处 `${y} 年真题` 拼错。
    const paperTitle = y => {
        if (typeof y === 'number') return y + ' 年真题';
        const m = (state.index && state.index.mocks || []).find(x => x.y === y);
        return m ? m.label : String(y);
    };
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const state = {
        index: null,             // {years, counts, iids, choice_total, big_total}
        papers: {},              // year -> {y,n,items}
        progress: {},            // iid -> {user_answer, is_correct, ...}
        sessionAnswered: new Set(), // 本次会话作答过的题（仅这些显示反馈/展开解析）
        favSet: new Set(),
        unfamSet: new Set(),        // 不熟标记
        dontknowSet: new Set(),     // 不会标记
        // 考点分析：默认收起；用户手动展开 或 答完题后自动展开，展开集合按题记住
        kpOpen: new Set(JSON.parse(localStorage.getItem('zhentiKpOpen') || '[]')),
        kpCache: {},                // iid -> 考点分析 HTML（覆盖值，优先级高于题库/zt_kp.json）
        poolMap: {},                // iid -> { kind, mastered } 错题池成员（redo 表）
        noteMap: {},
        noteImages: {},          // iid -> 已有图片数组（本页不编辑图片，保存时原样透传）
        dakaByReal: new Map(),   // "YYYY|题号" -> 打卡表卡片（DS 真题大题替换源）
        lectureBySource: new Map(), // daka 卡 source -> ds_code/extra 讲义条目
        svgCache: {},            // name -> svg 文本
        year: 0,
        // 做题模式跨刷新保留：刷新后仍在做题态（白纸），暂选答案按年份从 localStorage 恢复。
        // 不写 IndexedDB——暂选未判分，不能污染历史作答与错题池。
        examMode: localStorage.getItem('zhentiExamMode') === '1',
        pending: {},             // 做题模式下的临时选择 iid -> 'A'（init 里按当前年份恢复）
        showAll: false,
        favOnly: false,
        ansOpen: new Set(JSON.parse(localStorage.getItem('zhentiAnsOpen2') || '[]')),
        noteOpen: new Set(JSON.parse(localStorage.getItem('zhentiNoteOpen2') || '[]')),
        navCollapsed: localStorage.getItem('zhentiNavCollapsed') === '1',
        fqOpen: true,
        ansPopOpen: false,       // 答案速查浮层
        flat: [],                // 当前卷有序题（带 iid）
        noteTimer: {},
        rendering: false,
    };

    /* ---------------- 做题模式跨刷新保留 ----------------
     * 只存本机 localStorage，不进后端：暂选未判分，写库会污染历史作答与错题池。
     * 按年份存，切卷不串；对答案 / 退出做题模式 / 重做本年时立刻清掉。 */
    const EXAM_MODE_KEY = 'zhentiExamMode';
    const pendingKey = y => 'zhentiPending_' + y;
    function saveExamMode() {
        try {
            if (state.examMode) localStorage.setItem(EXAM_MODE_KEY, '1');
            else localStorage.removeItem(EXAM_MODE_KEY);
        } catch (e) { }
    }
    function savePending() {
        try {
            const k = pendingKey(state.year);
            if (Object.keys(state.pending).length) localStorage.setItem(k, JSON.stringify(state.pending));
            else localStorage.removeItem(k);
        } catch (e) { }
    }
    function loadPending(y) {
        try {
            const v = JSON.parse(localStorage.getItem(pendingKey(y)) || 'null');
            return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
        } catch (e) { return {}; }
    }

    /* ---------------- 跨页笔记别名 ----------------
     * 同一道大题在三个页面各有各的本地 id：zhenti 用 qid / {sid}_zt{年}_{题号}，
     * 大题专项用 dati_*，打卡表用 ds_daka_*。data/note_alias.json 把它们统一映射到
     * 规范键 zt{年}_{卷面题号}，于是「在真题页写的笔记，大题专项里能看到」。
     * 策略：保存写规范键；读取规范键优先、本地键兜底；本地键有内容而规范键为空时静默迁移一次。 */
    let NOTE_ALIAS = {};
    const noteKeyOf = k => NOTE_ALIAS[k] || k;

    async function loadNoteAlias() {
        try { NOTE_ALIAS = await fetch('data/note_alias.json').then(r => r.json()); } catch (e) { NOTE_ALIAS = {}; }
    }

    function applyNoteAlias(byKey) {
        // 空记录（content 空且无图片）不算「有笔记」：如果拿它去覆盖另一边，
        // 会把本来有内容的显示成空，看起来就像笔记丢了（数据其实还在另一条 key 下）。
        const has = rec => !!(rec && ((rec.content && rec.content.trim()) || (rec.images && rec.images.length)));
        const todo = [];
        for (const local in NOTE_ALIAS) {
            const spec = NOTE_ALIAS[local];
            if (!spec || spec === local) continue;
            if (has(byKey[spec])) { if (!has(byKey[local])) byKey[local] = byKey[spec]; continue; }
            if (has(byKey[local])) todo.push([spec, byKey[local]]);
        }
        todo.forEach(([spec, rec]) => {
            api('/api/note/' + encodeURIComponent(spec), {
                method: 'POST',
                body: JSON.stringify({ content: rec.content || '', images: rec.images || [] })
            }).catch(() => { });
        });
    }

    /* ---------------- 数据加载 ---------------- */
    async function loadIndex() {
        state.index = await fetch('data/zt/index.json').then(r => r.json());
    }
    async function loadYear(y) {
        if (!state.papers[y]) {
            // 真题文件名 zt_2024.json；模拟卷登记在 index.mocks 里用独立文件名（zt_mock1.json）
            const m = (state.index.mocks || []).find(x => x.y === y);
            const file = m ? m.file : 'zt_' + y + '.json';
            state.papers[y] = await fetch('data/zt/' + file).then(r => r.json());
        }
        return state.papers[y];
    }
    async function loadStores() {
        const [prog, favs, notes, unfams, dks, redos] = await Promise.all([
            dbAll('progress'), dbAll('favorites'), dbAll('notes'), dbAll('unfamiliar'), dbAll('dontknow'), dbAll('redo')
        ]);
        for (const r of redos) state.poolMap[r.question_id] = { kind: r.kind || 'redo', mastered: !!r.mastered };
        for (const u of unfams) state.unfamSet.add(u.question_id);
        for (const d of dks) state.dontknowSet.add(d.question_id);
        for (const p of prog) state.progress[p.question_id] = p;
        for (const f of favs) state.favSet.add(f.question_id);
        const byKey = {};
        for (const n of notes) byKey[n.question_id] = { content: n.content || '', images: n.images || [] };
        applyNoteAlias(byKey);
        for (const k in byKey) {
            state.noteMap[k] = byKey[k].content || '';
            state.noteImages[k] = byKey[k].images || [];
        }
    }

    // 是否有笔记（文字或图片，与刷题页口径一致）
    function hasNoteOf(iid) {
        return !!(state.noteMap[iid] || (state.noteImages[iid] || []).length);
    }

    /* ---------------- 打卡表替换源（DS 真题大题） ----------------
     * 数据来源：ds_daka.json（卡片按 real「YYYY年408真题第N题」建索引）
     *         + ds_code.json / ds_code_extra.json（讲义按 source 逐字关联）。
     * 命中映射的 DS 大题，题目与答案在渲染时替换为打卡表版本；失败静默回落 408os 原版。 */
    async function loadDaka() {
        try {
            const [daka, code, extra] = await Promise.all([
                fetch('data/ds_daka.json').then(r => r.json()),
                fetch('data/ds_code.json').then(r => r.json()).catch(() => null),
                fetch('data/ds_code_extra.json').then(r => r.json()).catch(() => null),
            ]);
            for (const list of [code, extra]) {
                for (const q of (list && list.questions) || []) {
                    if (q.source) state.lectureBySource.set(q.source, q);
                }
            }
            for (const c of (daka && daka.questions) || []) {
                const m = /^(\d{4})年408真题第(\d+)题/.exec(c.real || '');
                if (m) state.dakaByReal.set(m[1] + '|' + m[2], c);
            }
        } catch (e) { /* 打卡表数据拉取失败：DS 大题回落 408os 原版，不打断页面 */ }
    }

    /* ---------------- 套卷结构 ---------------- */
    function buildFlat(d, year) {
        return d.items.map(it => {
            const f = {
                ...it,
                iid: it.qid || (it.sid + '_zt' + year + '_' + it.i),
                mapped: !!it.qid,     // 有题库映射才支持 不熟/不会/考点分析（合成 id 写不进这些表）
                group: it.t === 1 ? 'choice' : 'big',
            };
            // 算法题（= 打卡表真题卡且有讲义命中：2009-2012 在 42 题、2013 起在 41 题、2016 为 43）
            // 才替换为打卡表版本；非算法的应用题保持 408os 原版
            if (f.group === 'big') {
                const card = state.dakaByReal.get(year + '|' + it.i);
                const lecture = card && (state.lectureBySource.get(card.source) || null);
                if (card && lecture) f.daka = { card, lecture };
            }
            return f;
        });
    }

    function doneCount(year) {
        if (year === state.year && state.flat.length) {
            return state.flat.filter(f => f.group === 'choice' && state.progress[f.iid]).length;
        }
        // 模拟卷没有预生成的 iids 列表（未进 build_zt.py），按需从已缓存卷里数完成数；
        // 切卷瞬间 renderYearList 先于 loadYear 执行，此时卷还没拉取到，返回 0 即可。
        const cached = state.papers[year];
        if (cached && cached.items) {
            return cached.items
                .filter(it => it.t === 1)
                .filter(it => state.progress[it.qid || (it.sid + '_zt' + year + '_' + it.i)]).length;
        }
        if ((state.index.mocks || []).some(m => m.y === year)) return 0;
        const ids = (state.index.iids || {})[String(year)] || [];
        return ids.filter(id => state.progress[id]).length;
    }

    /* ---------------- 本卷备注（按年份存 localStorage） ----------------
     * 小按钮 → 悬浮窗富文本编辑 → 保存后横幅显示在试卷最上方。
     * 备份接口 /api/backup/export 会用 collectLocalStorage() 收集当前 origin 全部键，
     * 所以备注天然「跟着导出数据一起备份」，不需要新开 IndexedDB store，也不必升 DB_VER。
     * 富文本复用 note_richtext.js（工具条 / 装填 / 序列化 / 消毒），与题目笔记同一套形态。 */
    function paperNoteKey(y) { return 'zhentiPaperNote_' + y; }
    function paperNoteOf(y) {
        const raw = localStorage.getItem(paperNoteKey(y)) || '';
        if (!raw) return '';
        const probe = document.createElement('div');
        probe.innerHTML = raw;
        // 只剩空标签 / 空白不算有备注（避免清内容后仍挂一条空横幅）
        if (!(probe.textContent || '').trim() && !probe.querySelector('img')) return '';
        return raw;
    }
    function paperNoteBarHtml() {
        const raw = paperNoteOf(state.year);
        if (!raw) return '';
        const safe = typeof sanitizeNoteHtml === 'function' ? sanitizeNoteHtml(raw) : raw;
        return `<div class="zt-pn-bar" id="ztPnBar" onclick="openPaperNote()" title="点击编辑本卷备注">
            <span class="zt-pn-bar-icon">📝</span>
            <div class="zt-pn-bar-text">${safe}</div>
            <button class="zt-pn-bar-edit" onclick="event.stopPropagation(); openPaperNote()" title="编辑本卷备注">编辑</button>
        </div>`;
    }
    function openPaperNote() {
        const modal = $('ztPnModal'), mask = $('ztPnMask'), ed = $('ztPnInput');
        if (!modal || !mask || !ed) return;
        // 工具条只注入一次，避免重复 id（题目笔记面板各自也有 #noteToolbar）
        const slot = $('ztPnToolbarSlot');
        if (slot && !slot.dataset.ready) {
            slot.innerHTML = (typeof noteToolbarHtml === 'function' ? noteToolbarHtml() : '')
                .replace('id="noteToolbar"', 'id="ztPnToolbar"');
            slot.dataset.ready = '1';
        }
        $('ztPnYear').textContent = paperTitle(state.year);
        loadNoteIntoEditor(ed, paperNoteOf(state.year));
        bindNoteToolbar(ed);
        modal.hidden = false;
        mask.hidden = false;
        setTimeout(() => { try { ed.focus(); } catch (e) { } }, 30);
    }
    function closePaperNote() {
        const modal = $('ztPnModal'), mask = $('ztPnMask');
        if (modal) modal.hidden = true;
        if (mask) mask.hidden = true;
    }
    function savePaperNote() {
        const ed = $('ztPnInput');
        if (!ed) return;
        const html = typeof serializeNote === 'function' ? serializeNote(ed) : ed.innerHTML;
        const probe = document.createElement('div');
        probe.innerHTML = html;
        const empty = !(probe.textContent || '').trim() && !probe.querySelector('img');
        const key = paperNoteKey(state.year);
        if (empty) localStorage.removeItem(key); else localStorage.setItem(key, html);
        closePaperNote();
        syncPaperNoteUi();
    }
    // 局部刷新：只换横幅与按钮文案，不重绘整卷（避免丢掉已展开的笔记/答案与滚动位置）
    function syncPaperNoteUi() {
        const main = $('ztMain');
        if (!main) return;
        const old = $('ztPnBar');
        if (old) old.remove();
        const bar = paperNoteBarHtml();
        if (bar) main.insertAdjacentHTML('afterbegin', bar);
        const btn = $('ztPnBtn');
        if (btn) btn.textContent = bar ? '📝 编辑备注' : '📝 本卷备注';
    }

    /* ---------------- 渲染：年份列表 ---------------- */
    function renderYearList() {
        // 切年份会重建整份目录；先记住两个分组的折叠状态，重建后恢复，
        // 避免每次点击目录都把用户收起的「历年真题 / 模拟试卷」重新展开。
        const prevOpen = {};
        document.querySelectorAll('#yearList details.zt-year-group').forEach(d => {
            if (d.dataset.grp) prevOpen[d.dataset.grp] = d.open;
        });
        const openAttr = key => (prevOpen[key] === false ? '' : ' open');
        const years = [...state.index.years].reverse();
        const row = (y, label, title) => {
            const done = doneCount(y);
            const active = y === state.year;
            // 做题模式不显示各年完成度（属历史记录，退出做题模式后恢复）
            const doneHtml = state.examMode ? '' : `<span class="zt-year-done">${done}/${state.index.choice_total}</span>`;
            // 模拟卷 y 是字符串，onclick 参数要加引号；必须用单引号——
            // 双引号（JSON.stringify）会截断 onclick="..." 属性本身，点击变成 switchYear( 报错。
            const arg = typeof y === 'number' ? String(y) : "'" + String(y).replace(/'/g, "\\'") + "'";
            return `<a class="ol-nav-item root${active ? ' zt-year-active' : ''}" data-year="${y}"
                onclick="switchYear(${arg})" title="${title}">
                ${label}${doneHtml}</a>`;
        };
        const realHtml = years.map(y => row(y, y + ' 年真题', `${y} 年真题（选择 40 + 大题 7）`)).join('');
        const mocks = state.index.mocks || [];
        const mockHtml = mocks.map(m => row(m.y, m.label, `${m.label}（选择 40 + 大题 7）`)).join('');
        $('yearList').innerHTML =
            `<details class="zt-year-group" data-grp="real"${openAttr('real')}><summary class="ol-nav-sec">历年真题 <span class="zt-year-grp-n">${years.length}</span></summary>${realHtml}</details>`
            + (mockHtml ? `<details class="zt-year-group" data-grp="mock"${openAttr('mock')}><summary class="ol-nav-sec">模拟试卷 <span class="zt-year-grp-n">${mocks.length}</span></summary>${mockHtml}</details>` : '');
    }

    /* ---------------- 渲染：套卷 ---------------- */
    async function renderPaper() {
        flushNote();                      // 整卷重绘会清空 DOM，先把未落盘的编辑落库
        const year = state.year;
        if (!state.papers[year]) {
            $('ztMain').innerHTML = '<div class="loading">加载 ' + year + ' 年套卷…</div>';
        }
        const d = await loadYear(year);
        if (state.year !== year) return;   // 加载期间切了年份，放弃本次渲染
        state.flat = buildFlat(d, year);

        // 做题模式：进度按本次暂选数；非做题模式：按历史已做数
        const progTxt = state.examMode
            ? `已选 ${Object.keys(state.pending).length}/${state.index.choice_total}`
            : `已做 ${doneCount(year)}/${state.index.choice_total}`;
        // 本卷备注：保存后以横幅显示在整份试卷最上方（工具栏之前）
        let html = `${paperNoteBarHtml()}<div class="zt-toolbar">
            <div class="zt-title">${paperTitle(year)}套卷<span class="zt-sub">选择题 ${state.index.choice_total} · 大题 ${state.index.big_total}</span></div>
            <div class="zt-tools">
                <span class="zt-progress" id="ztProgress">${progTxt}</span>
                ${state.examMode ? '<button class="zt-btn zt-btn-primary" onclick="checkPending()">对答案</button>' : ''}
                <button class="zt-btn${state.showAll ? ' on' : ''}" onclick="toggleShowAll()">${state.showAll ? '收起全部答案' : '展开全部答案'}</button>
                <button class="zt-btn zt-btn-primary" onclick="toggleAnsPop()">答案速查</button>
                <button class="zt-btn${state.favOnly ? ' on' : ''}" onclick="toggleFavOnly()">${state.favOnly ? '显示全部' : '只看收藏'}</button>
                <button class="zt-btn" onclick="resetYear()" title="清空本年作答记录重新做（错题本保留）">重做本年 ↺</button>
                <button class="zt-btn" id="ztPnBtn" onclick="openPaperNote()" title="给本卷写备注：失分点、时间分配、下次注意什么">${paperNoteOf(year) ? '📝 编辑备注' : '📝 本卷备注'}</button>
            </div>
        </div>`;

        const choices = state.flat.filter(f => f.group === 'choice' && (!state.favOnly || state.favSet.has(f.iid)));
        const bigs = state.flat.filter(f => f.group === 'big' && (!state.favOnly || state.favSet.has(f.iid)));

        if (state.favOnly && !choices.length && !bigs.length) {
            html += '<div class="zt-empty">本年还没有收藏题目。点题目右上角的 ☆ 收藏后，可用「只看收藏」集中攻克。</div>';
        }

        if (choices.length) {
            html += `<div class="zt-sec-title">一、选择题<span class="zt-sec-sub">共 ${choices.length} 题（每题 2 分）</span></div>`;
            for (const subj of SUBJ_ORDER) {
                const items = choices.filter(f => f.sid === subj);
                if (!items.length) continue;
                html += `<div class="zt-group-title">${SUBJ_NAME[subj]}<span class="zt-group-count">${items.length} 题</span></div>`;
                for (const it of items) html += choiceCard(it);
            }
        }
        if (bigs.length) {
            html += `<div class="zt-sec-title">二、大题<span class="zt-sec-sub">共 ${bigs.length} 题</span></div>`;
            for (const it of bigs) html += bigCard(it);
        }

        $('ztMain').innerHTML = html;
        injectSvgs();
        initNoteEditors($('ztMain'));
        renderFq();
        syncExamModeBtn();   // 顶栏做题模式按钮（已从工具栏移出）
        warmKpLinks();       // 知识点入口：题库按科目按需加载后就地补渲染
    }

    // 选择题的知识点入口需要题库里的 section/subsection。按本卷出现的科目并行加载，
    // 加载完只往已有卡片里补 <a>，不整卡重绘（避免把展开的笔记/解析状态冲掉）。
    async function warmKpLinks() {
        const subs = [...new Set(state.flat.filter(f => f.group === 'choice' && f.mapped).map(f => f.sid))];
        const year = state.year;
        await Promise.all(subs.map(s => ensureBank(s)));
        if (state.year !== year || !state.flat.length) return;   // 加载期间切了年份，放弃
        subs.forEach(s => refreshKpLinks(s));
        fillKpPanels();          // 常驻考点分析：题库到位后就地回填（未映射题由 zt_kp.json 兜底）
    }

    // 顶栏「做题中 / 做题模式」按钮的状态同步（按钮常驻 navbar，不再随工具栏重绘）
    function syncExamModeBtn() {
        const b = document.getElementById('ztExamModeBtn');
        if (!b) return;
        b.classList.toggle('on', state.examMode);
        b.textContent = state.examMode ? '做题中' : '做题模式';
        b.title = state.examMode
            ? '取消做题模式：显示历史作答记录与笔记'
            : '做题模式：隐藏答案、历史记录与笔记';
    }

    /* ---------------- 卡片：选择题 ----------------
     * 做题模式：白纸状态——不显示历史作答痕迹（结果条/选项色/预选）与笔记，
     *   本次选答仅暂存（picked），退出做题模式时统一判分。
     * 取消做题模式：显示历史作答记录（预选/对错色/结果条）与笔记，解析默认仍收起。 */
    /* ---------------- 知识点跳转 ----------------
     * 每道题都给出「→ 该知识点笔记」入口，直达 notes.html?subject=&goto=（同一跳转契约，
     * 与刷题页的 📖 徽章一致：goto 支持节名/小节名/纯编号前缀/关键词）。
     *
     * 锚点来源三档：
     *   ① 选择题（题库映射题）—— section/subsection 由题库现取；
     *   ② 选择题（合成 id：真题/模拟卷未映射题）—— 走 data/zt_choice_chapter.json，
     *      按 年份 + 卷面题号 查人工定性、从题库反查得到的节/小节归属（2026-12-07 补）；
     *      该文件没有的题仍不显示入口，不猜。
     *   ③ 大题 —— 题库里根本没有这些题，走 data/zt_bigq_kp.json：
     *      DS 算法题取王道书号 → 节级锚点；其余按 sid 落科目级（跳该科笔记首页）。
     *      数据文件由 tools/build_zt_bigq_kp.py 生成。 */
    let KP_TABLE = {};       // year -> {题号: {sub, goto, mode}}
    let CHOICE_CH = {};      // year -> {题号: {goto, chapter, section, subsection}}
    let BANK_SEC = {};       // qid -> {sub, sec, sub_sec}  按需从题库补
    let BANK_KP = {};        // qid -> kp_analysis（同一次题库拉取顺手收下，供常驻考点分析）
    let ZT_KP = {};          // iid -> kp_analysis（未映射的真题选择题，data/zt_kp.json）
    const bankLoaded = new Set();

    async function loadKpTable() {
        try { KP_TABLE = await fetch('data/zt_bigq_kp.json').then(r => r.json()); } catch (e) { KP_TABLE = {}; }
    }

    // 选择题章节映射：真题/模拟卷的合成 id 题在题库里没有 qid，靠这张表给知识点入口
    async function loadChoiceChapter() {
        try { CHOICE_CH = await fetch('data/zt_choice_chapter.json').then(r => r.json()); } catch (e) { CHOICE_CH = {}; }
    }

    // 未映射的真题选择题：题库里没有条目，考点分析单独放 data/zt_kp.json
    async function loadZtKp() {
        try { ZT_KP = await fetch('data/zt_kp.json').then(r => r.json()); } catch (e) { ZT_KP = {}; }
    }

    // 选择题：取题库里的章节锚点（一个小科目只加载一次）
    async function ensureBank(sub) {
        if (bankLoaded.has(sub)) return;
        bankLoaded.add(sub);
        try {
            const d = await fetch('data/' + sub + '.json').then(r => r.json());
            for (const q of (d.questions || [])) {
                BANK_SEC[q.id] = { sub, sec: q.section || '', sub_sec: q.subsection || '', chapter: q.chapter || '' };
                if (q.kp_analysis) BANK_KP[q.id] = q.kp_analysis;   // 常驻考点分析复用同一次拉取
            }
        } catch (e) { /* 题库拉取失败：该科知识点入口静默降级为科目首页 */ }
    }

    // 解析一道题的跳转目标：{sub, goto, mode:'sec'|'kw'|'sub'}
    function kpTarget(f) {
        if (f.group === 'choice') {
            if (f.mapped) {
                const rec = BANK_SEC[f.iid];
                if (!rec) return null;                        // 题库还没加载完 → 先不显示，加载后重渲染
                const goto = rec.sub_sec || rec.sec;
                return goto ? { sub: rec.sub, goto, mode: 'sec' } : { sub: f.sid, goto: '', mode: 'sub' };
            }
            // 合成 id（真题/模拟卷）：查卷面章节映射表，按 年份 + 题号 取节/小节锚点
            const rec = (CHOICE_CH[String(state.year)] || {})[String(f.i)];
            if (!rec) return null;                            // 表里没有就不猜
            return { sub: f.sid, goto: rec.subsection || rec.section || rec.goto || '', mode: 'sec' };
        }
        const rec = (KP_TABLE[state.year] || {})[String(f.i)];   // 大题用**卷面题号**索引（非 iid）
        if (!rec) return null;
        return { sub: rec.sub, goto: rec.goto || '', mode: rec.mode };
    }

    function kpHref(t) {
        const q = t.mode === 'sec' && t.goto ? '&goto=' + encodeURIComponent(t.goto) : '';
        return `notes.html?subject=${t.sub}${q}`;
    }

    // 入口标题：节级显示 "第N章 · 节名" 不现实（题库只给节名），直接显示锚点，够用且不编造
    function kpTitle(t) {
        return t.mode === 'sub'
            ? `${SUBJ_NAME[t.sub] || ''} · 本科笔记（未收录精确考点）`
            : `查看「${esc(t.goto)}」的考点笔记`;
    }

    function kpLinkHtml(f) {
        const t = kpTarget(f);
        if (!t) return '';
        const label = t.mode === 'sub' ? '知识点笔记' : '知识点';
        return `<a class="btn-explanation zt-kp-link" href="${kpHref(t)}" target="_blank" rel="noopener noreferrer"
            title="${kpTitle(t)}">${label} 📖</a>`;
    }

    // 题库异步就绪后，把选择题的入口补渲染进去（不整卡重绘，避免丢失笔记/展开态）
    function refreshKpLinks(sub) {
        const table = state.flat;
        for (const f of table) {
            if (f.group !== 'choice' || f.sid !== sub) continue;
            if (document.querySelector(`#card-${f.iid} .zt-kp-link`)) continue;
            const tools = document.querySelector(`#card-${f.iid} .question-tools`);
            if (!tools) continue;
            const html = kpLinkHtml(f);
            if (html) tools.insertAdjacentHTML('beforeend', html);
        }
    }

    /* ---------------- 不熟 / 不会 / 考点分析（与刷题页同一套接口与样式） ---------------- */
    function markBtnsHtml(f) {
        // 2026-11-26 用户要求模拟卷（1019 等）也能标「不熟/不会」：全部取消映射门槛。
        // 「不熟/不会」写 IndexedDB 的 unfamiliar/dontknow store，键用本页 iid
        // （合成 id 形如 os_zt2015_45 / ds_ztmock1019_1，前缀是科目，后端只校验前缀）；
        // 本页 loadStores() 直接 dbAll 这两个表，所以标记能存能读，题号栏也能标黄/标红。
        // 【2026-12-04 起进抽题池】backend.getQuestionById 增加真题合成 id 反查通道
        // （从 data/zt/zt_<year>.json 读回选择题），所以这些标记的选择题能进模拟考抽题池；
        // 大题（t=2/3）没 ABCD 选项仍不进。标记后冷静 2 天（added_at 起算）再放行。
        // /api/exam/pool 设置页统计仍用 isBankQid 排除合成 id（避免数字对不上），实际组卷能抽到。
        // 真正会入池的「加入错题池」按钮（poolBtnHtml）仍要求映射，此处不动。
        const un = state.unfamSet.has(f.iid), dk = state.dontknowSet.has(f.iid);
        return `<span class="mark-btns">
            <button class="mark-btn ${un ? 'mark-unfamiliar' : ''}" onclick="toggleMarkZt('unfamiliar','${f.iid}')"
                title="${un ? '取消「不熟」标记' : '标记为不熟（右侧题号标黄）'}">不熟</button>
            <button class="mark-btn ${dk ? 'mark-dontknow' : ''}" onclick="toggleMarkZt('dontknow','${f.iid}')"
                title="${dk ? '取消「不会」标记' : '标记为不会（右侧题号标紫）'}">不会</button>
        </span>`;
    }
    /* ---------------- 考点分析：默认收起，按需展开 ----------------
     * 2026-12-07 用户要求「不默认显示考点分析」：面板默认不渲染，点按钮才展开，
     *   展开状态按题记在 localStorage('zhentiKpOpen')，换卷/刷新后保持。
     * 数据来源两档（都不再过 /api/kp，避免整本题库二次解析）：
     *   ① 映射题 —— 本页 warmKpLinks() 为了知识点入口本来就会加载 data/<sub>.json，
     *      顺手把 kp_analysis 收进 BANK_KP 复用；
     *   ② 未映射的真题选择题（2025/2026 卷居多）—— data/zt_kp.json（iid → html）。
     * 做题模式下整块隐藏：考点分析写明答案，露出来等于泄题。 */
    function kpBtnHtml(f) {
        if (state.examMode) return '';
        // 选择题一律可开（走题库/zt_kp.json，含异步回填）；大题仅在卷自带 kp 时给入口
        if (f.group !== 'choice' && !(f.kp || state.kpCache[f.iid])) return '';
        const open = state.kpOpen.has(f.iid);
        return `<button class="btn-explanation${open ? ' active' : ''}" data-toggle="kp" onclick="toggleKpZt('${f.iid}')"
            title="考点定位 + 本题判定链 + 易错点（默认收起，答完题自动展开，也可点开）">考点分析 ${open ? '▴' : '▾'}</button>`;
    }

    // 四道数据来源合成一道：本地覆盖 → 卷自带（模拟卷 item.kp）→ 题库 → zt_kp.json
    function kpTextOf(iid) {
        const c = state.kpCache[iid];
        if (typeof c === 'string') return c;
        const f = state.flat.find(x => x.iid === iid);
        if (f && f.kp) return f.kp;          // 模拟卷逐题自带的考点分析
        if (BANK_KP[iid]) return BANK_KP[iid];
        if (ZT_KP[iid]) return ZT_KP[iid];
        return null;
    }

    function kpBodyHtml(f) {
        const txt = kpTextOf(f.iid);
        return `<div class="kp-panel" data-kp="${f.iid}">${txt || '<div class="kp-loading">正在加载考点分析…</div>'}</div>`;
    }

    function kpPanelHtml(f) {
        if (state.examMode) return '';
        if (f.group !== 'choice' && !(f.kp || state.kpCache[f.iid])) return '';
        if (!state.kpOpen.has(f.iid)) return '';      // 默认收起，只有用户展开过的才渲染
        return kpBodyHtml(f);
    }

    // 数据到位后就地回填：只改 .kp-panel 的 innerHTML，不动卡片结构（零重排）
    function fillKpPanels() {
        for (const p of document.querySelectorAll('.kp-panel[data-kp]')) {
            const iid = p.dataset.kp;
            const txt = kpTextOf(iid)
                || '<div class="kp-loading">该题暂无考点分析</div>';
            if (p.innerHTML !== txt) p.innerHTML = txt;
        }
    }
    // 「加入错题池」：写 redo(kind='ztwrong')，与「7 天后重练」同一条路子，只是来源不同
    function poolBtnHtml(f) {
        if (!f.mapped) return '';
        const rec = state.poolMap[f.iid];
        const inPool = !!rec && !rec.mastered;
        const label = inPool ? (rec.kind === 'ztwrong' ? '✓ 已在错题池' : '✓ 已在池中') : '加入错题池';
        const tip = inPool
            ? (rec.kind === 'ztwrong' ? '点一下从「模拟考错题池」移出' : `该题已通过「${rec.kind === 'redo' ? '7 天后重练' : '猜对了'}」在池中`)
            : '加入「模拟考错题池」，之后可在错题本里集中刷；加入后 7 天内不参与模拟考组卷';
        return `<button class="btn-explanation pool-btn${inPool ? ' active' : ''}" onclick="togglePoolZt('${f.iid}')" title="${tip}">${label}</button>`;
    }

    /* ---------------- 一键复制（题干 + 选项 + 答案 + 解析） ----------------
     * 与刷题页 copyQuestion 同源思路，但本文件是独立脚本，这里单列一份实现。
     * 做题模式下只复制题干与选项：答案/解析里含答案，复制出去等于泄题。 */
    function ztPlain(html) {
        const box = document.createElement('div');
        box.innerHTML = html || '';
        // style/script 的文本会被 textContent 原样抄走（题面曾内嵌 <style> 导致复制带出 CSS）；
        // 样式现已全局化，这里保留防御：任何隐藏标记语言都不进复制结果。
        box.querySelectorAll('style,script').forEach(n => n.remove());
        // KaTeX 可能同时带 .katex-mathml（给屏幕阅读器的隐藏副本）与 .katex-html（可见排版），
        // 直接取文本会把同一个公式抄两遍。有 annotation 时优先还原成 $LaTeX$（贴到 AI/markdown 更好用），
        // 否则只保留可见排版、删掉隐藏副本。当前 zt 数据两者都没有，这里只是防御。
        box.querySelectorAll('.katex').forEach(k => {
            const tex = k.querySelector('annotation[encoding="application/x-tex"]');
            if (tex && tex.textContent.trim()) { k.replaceWith('$' + tex.textContent.trim() + '$'); return; }
            k.querySelectorAll('.katex-mathml').forEach(m => m.remove());
        });
        // 题干里的插图（含外置 SVG，注入后是 .zt-svgholder 内的 <svg>）统一折叠为占位符，
        // 否则 innerText 会把 SVG 里的文字标签当正文拼进来，复制结果一团乱。
        box.querySelectorAll('img, .zt-svgholder').forEach(n => n.replaceWith('【图】'));
        box.querySelectorAll('svg').forEach(n => n.replaceWith('【图】'));
        return (box.innerText || box.textContent || '')
            .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    // DS 算法大题走打卡表版本（题目/答案都已替换），复制要取它实际显示的内容
    function ztDakaAnswerText(f) {
        const { card, lecture } = f.daka;
        const parts = [];
        if (lecture && lecture.analysis) parts.push(String(lecture.analysis).trim());
        const s = (lecture && lecture.solutions) || {};
        const list = s.list || [];
        if (list.length) {
            if (s.source) parts.push('来源：' + s.source);
            list.forEach((x, i) => {
                // tag 本身常已写作「解法1」，只在缺失时才补序号，避免「解法1 · 解法1」
                const head = [x.tag || `解法${i + 1}`, x.kind, x.name].filter(Boolean).join(' · ');
                const seg = [`【${head}】`];
                if (x.analysis) seg.push('解析：' + x.analysis);
                if (x.thought) seg.push('基本设计思想：' + x.thought);
                if (x.code) seg.push('代码：\n' + x.code);
                if (x.complexity) seg.push(x.complexity);
                if (x.note) seg.push(x.note);
                parts.push(seg.join('\n'));
            });
        } else {
            const b = (lecture && lecture.brute) || s.brute;
            if (b) {
                parts.push([`【${b.method || '暴力解'}】`,
                    b.idea ? '基本设计思想：' + b.idea : '',
                    b.code ? '代码：\n' + b.code : ''].filter(Boolean).join('\n'));
            }
        }
        const ansFigs = (card.figs || {}).answer || [];
        if (ansFigs.length) parts.push(`【解答原图】共 ${ansFigs.length} 张（见页面）`);
        return parts.join('\n\n');
    }

    function ztCopyPayload(f) {
        const head = [`第 ${f.i} 题`, SUBJ_NAME[f.sid] || ''];
        if (f.group === 'big') head.push(`大题 ${f.s} 分`);
        const out = [head.filter(Boolean).join(' · '), ''];

        if (f.daka) {
            out.push(ztPlain(f.daka.card.content) || '（题目见教材原图）');
            const cf = (f.daka.card.figs || {}).content || [];
            if (cf.length) out.push('', `【题目原图】共 ${cf.length} 张（见页面）`);
        } else {
            out.push(ztPlain(f.q));
        }

        if (f.group === 'choice' && Array.isArray(f.o)) {
            LETTERS.forEach((k, idx) => {
                const raw = f.o[idx];
                if (raw == null || raw === '') return;
                out.push('', `${k}. ${ztPlain(raw)}`);
            });
        }

        if (!state.examMode) {
            if (f.group === 'choice') {
                if (f.a) out.push('', `【答案】${f.a}`);
                if (f.an) out.push('', `【解析】${ztPlain(f.an)}`);
            } else {
                const body = f.daka ? ztDakaAnswerText(f) : (f.an ? ztPlain(f.an) : '');
                if (body) out.push('', '【参考答案与解析】', '', body);
            }
        }
        return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    function copyBtnHtml(f) {
        const tip = state.examMode
            ? '复制题干与选项（做题模式下不含答案，避免泄题）'
            : (f.group === 'choice' ? '一键复制：题干 + 选项 + 答案 + 解析' : '一键复制：题干 + 参考答案与解析');
        return `<button class="btn-explanation zt-copy-btn" onclick="copyZtCard('${f.iid}', this)" title="${tip}">复制</button>`;
    }

    function copyZtCard(iid, btn) {
        const f = state.flat.find(x => x.iid === iid);
        if (!f) return;
        const text = ztCopyPayload(f);
        // ① 同步路径优先：隐藏 textarea + execCommand，在点击手势内完成并校验返回值，
        //    规避 clipboard.writeText 在文档失焦时挂起不落盘的静默失败（粘贴出旧内容）
        let done = false;
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0';
            document.body.appendChild(ta);
            ta.focus(); ta.select();
            done = document.execCommand('copy');
            ta.remove();
        } catch (e) { done = false; }
        if (done) { ztCopyFlash(btn); return; }
        // ② 剪贴板 API（同步路径不可用的浏览器）
        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(text).then(() => ztCopyFlash(btn)).catch(() => ztCopyFallback(text));
            return;
        }
        // ③ 终极兜底：浮层可全选，让用户手动复制
        ztCopyFallback(text);
    }

    function ztCopyFlash(btn) {
        if (!btn) return;
        // 连续点击时按钮可能还停在「已复制 ✓」，直接取 textContent 当原值会把它固定成提示语，
        // 所以原值只记一次（data-label），并清掉上一个 timer 防止交叉回写。
        if (!btn.dataset.label) btn.dataset.label = btn.textContent;
        clearTimeout(btn._copyTimer);
        btn.textContent = '已复制 ✓';
        btn.classList.add('active');
        btn._copyTimer = setTimeout(() => {
            btn.textContent = btn.dataset.label;
            btn.classList.remove('active');
        }, 1200);
    }

    function ztCopyFallback(text) {
        const old = document.getElementById('ztCopyFallbackBox');
        if (old) old.remove();
        const box = document.createElement('div');
        box.id = 'ztCopyFallbackBox';
        box.style.cssText = 'position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:9999;background:var(--card,#fff);color:inherit;border:1px solid #ccc;border-radius:10px;padding:12px;box-shadow:0 8px 30px rgba(0,0,0,.25);width:min(92vw,560px)';
        box.innerHTML = '<div style="font-weight:600;margin-bottom:6px">自动复制失败，请手动复制（已全选，Ctrl+C / 长按复制）</div>';
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'width:100%;height:180px;font-size:12px;line-height:1.5';
        box.appendChild(ta);
        const row = document.createElement('div');
        row.style.cssText = 'text-align:right;margin-top:8px';
        const close = document.createElement('button');
        close.className = 'btn btn-sm btn-primary';
        close.textContent = '关闭';
        close.onclick = () => box.remove();
        row.appendChild(close);
        box.appendChild(row);
        document.body.appendChild(box);
        ta.focus(); ta.select();
    }

    function choiceCard(f) {
        const st = state.progress[f.iid];
        const newly = state.sessionAnswered.has(f.iid);   // 本次会话作答过
        const showHist = !state.examMode;                 // 非做题模式：显示历史作答记录
        let sel = '';
        if (state.examMode) sel = state.pending[f.iid] || '';
        else if (st) sel = st.user_answer || '';
        const isFav = state.favSet.has(f.iid);
        const ansOpen = state.showAll || (showHist && (state.ansOpen.has(f.iid) || newly));

        let opts = '';
        for (let k = 0; k < LETTERS.length; k++) {
            const key = LETTERS[k];
            const text = f.o[k] != null ? f.o[k] : '';
            let cls = 'option-item';
            // 代码块选项（2026-2 等）在 2 列网格里会被挤成竖条，标记后整行显示。
            if (/<pre\b/i.test(text)) cls += ' opt-code';
            if (showHist && st) {
                if (key === f.a) cls += ' correct';
                else if (key === sel && !st.is_correct) cls += ' wrong';
            } else if (state.examMode && sel === key) {
                cls += ' picked';
            }
            const checked = sel === key ? 'checked' : '';
            opts += `<label class="${cls}">
                <input type="radio" name="q_${f.iid}" value="${key}" ${checked} onchange="pickOption('${f.iid}', '${key}')">
                <span class="option-letter">${key}</span>
                <span class="option-text">${text}</span>
            </label>`;
        }

        let result = '';
        if (showHist && st) {
            result = st.is_correct
                ? '<div class="result-correct">回答正确!</div>'
                : `<div class="result-wrong">回答错误! 正确答案: ${f.a || '—'}</div>`;
        }

        // 笔记：做题模式一律不显示（含「●」提示），取消做题模式后恢复
        const showNote = !state.examMode;
        const hasNote = showNote && hasNoteOf(f.iid);
        const noteOpen = showNote && state.noteOpen.has(f.iid);
        return `<div class="question-card" id="card-${f.iid}" data-iid="${f.iid}" data-i="${f.i}">
            <div class="question-header">
                <div class="question-meta">
                    <span class="question-number">第 ${f.i} 题</span>
                    <span class="zt-subj-badge">${SUBJ_NAME[f.sid] || ''}</span>
                </div>
                ${markBtnsHtml(f)}
                <button class="btn-icon ${isFav ? 'favorited' : ''}" onclick="toggleFav('${f.iid}')" title="${isFav ? '取消收藏' : '收藏'}">${isFav ? '★' : '☆'}</button>
            </div>
            <div class="question-content">${f.q}</div>
            <div class="options-list">${opts}</div>
            ${result}
            <div class="question-tools">
                ${copyBtnHtml(f)}
                <button class="btn-explanation${ansOpen ? ' active' : ''}" data-toggle="ans" onclick="toggleAns('${f.iid}')">答案与解析 ${ansOpen ? '▴' : '▾'}</button>
                <button class="btn-explanation${noteOpen ? ' active' : ''}${hasNote ? ' has-note' : ''}" data-toggle="note" onclick="toggleNotePanel('${f.iid}')">笔记${hasNote ? ' ●' : ''} ${noteOpen ? '▴' : '▾'}</button>
                ${kpLinkHtml(f)}
                ${kpBtnHtml(f)}
                ${poolBtnHtml(f)}
            </div>
            ${noteOpen ? notePanel(f.iid) : ''}
            ${ansOpen ? ansPanelHtml(f) : ''}
            ${kpPanelHtml(f)}
        </div>`;
    }

    /* ---------------- 卡片：大题 ---------------- */
    function bigCard(f) {
        if (f.daka) return dakaBigCard(f);   // DS 大题命中打卡表映射 → 替换为打卡表版本
        const isFav = state.favSet.has(f.iid);
        const ansOpen = state.showAll || (!state.examMode && state.ansOpen.has(f.iid));
        const showNote = !state.examMode;   // 做题模式不显示笔记（含「●」提示）
        const hasNote = showNote && hasNoteOf(f.iid);
        const noteOpen = showNote && state.noteOpen.has(f.iid);
        return `<div class="question-card" id="card-${f.iid}" data-iid="${f.iid}" data-i="${f.i}">
            <div class="question-header">
                <div class="question-meta">
                    <span class="question-number">第 ${f.i} 题</span>
                    <span class="zt-subj-badge">${SUBJ_NAME[f.sid] || ''} · 大题</span>
                    <span class="zt-score-badge">${f.s} 分</span>
                </div>
                ${markBtnsHtml(f)}
                <button class="btn-icon ${isFav ? 'favorited' : ''}" onclick="toggleFav('${f.iid}')" title="${isFav ? '取消收藏' : '收藏'}">${isFav ? '★' : '☆'}</button>
            </div>
            <div class="question-content">${f.q}</div>
            <div class="question-tools">
                ${copyBtnHtml(f)}
                <button class="btn-explanation${ansOpen ? ' active' : ''}" data-toggle="ans" onclick="toggleAns('${f.iid}')">参考答案与解析 ${ansOpen ? '▴' : '▾'}</button>
                <button class="btn-explanation${noteOpen ? ' active' : ''}${hasNote ? ' has-note' : ''}" data-toggle="note" onclick="toggleNotePanel('${f.iid}')">笔记${hasNote ? ' ●' : ''} ${noteOpen ? '▴' : '▾'}</button>
                ${kpLinkHtml(f)}
                ${kpBtnHtml(f)}
            </div>
            ${noteOpen ? notePanel(f.iid) : ''}
            ${ansOpen ? ansPanelHtml(f) : ''}
            ${kpPanelHtml(f)}
        </div>`;
    }

    /* ---------------- 展开面板：原地展开（不整卡重绘） ----------------
     * 2026-11-10 用户反馈「参考答案与解析 / 笔记 不能原地展开，展开位置还会变动」。
     * 根因不是滚动，而是旧实现用 refreshCard() 把整张卡片扔掉重建：
     *   · 卡片里的题图是 <div class="zt-svgholder" data-svg>，重绘后先退回
     *     「图加载中…」的 56px 占位（CSS .zt-svgholder{min-height:56px}），
     *     异步注入完 SVG 才恢复真实高度 → 点一次，按钮那一行就上下跳一次；
     *   · 一张卡里多张图各自注入完毕，跳动还分几次发生；答案面板里的图同理。
     * 现在：只把面板节点插到 .question-tools 之后 / 从 DOM 里摘掉，其余节点一个不动，
     * 按钮只改文案与 active 态 → 屏幕上位置完全不变（零滚动、零重排）。
     * 面板顺序与整卡渲染保持一致：笔记 → 答案解析 → 考点分析。 */
    const PANEL_CLS = { note: 'zt-note-panel', ans: 'explanation-panel', kp: 'kp-panel' };
    const PANEL_ORDER = ['note', 'ans', 'kp'];

    // 取卡片直属的面板节点（不用 :scope，兼容起见按 children 过滤）
    function cardPanelNode(card, kind) {
        if (!card) return null;
        const cls = PANEL_CLS[kind];
        for (const el of card.children) if (el.classList.contains(cls)) return el;
        return null;
    }

    // 原地开/关某类面板：返回新插入的节点（收起时返回 null）
    function setCardPanel(iid, kind, open) {
        const card = document.getElementById('card-' + iid);
        const f = state.flat.find(x => x.iid === iid);
        if (!card || !f) return null;
        const old = cardPanelNode(card, kind);
        if (old) old.remove();
        if (!open) return null;
        const html = kind === 'ans' ? ansPanelHtml(f)
            : kind === 'note' ? notePanel(iid)
                : kpBodyHtml(f);
        if (!html) return null;
        const holder = document.createElement('div');
        holder.innerHTML = html;
        const node = holder.firstElementChild;
        if (!node) return null;
        // 按固定顺序插到第一个「应排在自己后面」的面板之前，没有就放卡片末尾
        let placed = false;
        for (const k of PANEL_ORDER.slice(PANEL_ORDER.indexOf(kind) + 1)) {
            const next = cardPanelNode(card, k);
            if (next) { card.insertBefore(node, next); placed = true; break; }
        }
        if (!placed) card.appendChild(node);
        return node;
    }

    // 只改按钮的文案 / active 态：不碰卡片里任何其它节点，避免重排
    function syncToggleBtns(iid) {
        const card = document.getElementById('card-' + iid);
        const f = state.flat.find(x => x.iid === iid);
        if (!card || !f) return;
        const q = kind => card.querySelector(`.question-tools [data-toggle="${kind}"]`);
        const bA = q('ans');
        if (bA) {
            const open = state.showAll || (!state.examMode && state.ansOpen.has(iid));
            bA.classList.toggle('active', open);
            bA.textContent = (f.group === 'choice' ? '答案与解析 ' : '参考答案与解析 ') + (open ? '▴' : '▾');
        }
        const bN = q('note');
        if (bN) {
            const open = !state.examMode && state.noteOpen.has(iid);
            const has = hasNoteOf(iid);
            bN.classList.toggle('active', open);
            bN.classList.toggle('has-note', has);
            bN.textContent = '笔记' + (has ? ' ●' : '') + ' ' + (open ? '▴' : '▾');
        }
        const bK = q('kp');
        if (bK) {
            const open = state.kpOpen.has(iid);        // 默认收起，active 表示用户已展开
            bK.classList.toggle('active', open);
            bK.textContent = '考点分析 ' + (open ? '▴' : '▾');
        }
    }

    /* ---------------- 卡片：DS 大题（打卡表版本） ----------------
     * 41/42（按 ds_daka「real」映射命中）的题目与答案替换为打卡表内容：
     * 题图/题干（card.content）+ 讲义解法（source 关联 ds_code/extra）+ 解答原图。
     * 容器带 .zt-daka-figs 标记 → 教材原图复用 code-figs 样式 + lightbox 点击放大。 */

    // 打卡表教材原图区块（题目原图 / 解答原图共用）
    function figWrapHtml(arr, label) {
        if (!arr || !arr.length) return '';
        return `<div class="code-figs zt-daka-figs"><div class="code-figs-label">📷 ${esc(label)}</div>${arr.map(n =>
            `<img src="data/daka_figs/${esc(n)}" loading="lazy" alt="教材原图">`).join('')}</div>`;
    }

    // 打卡表大题的答案区（讲义解法 + 解答原图）：整卡渲染与就地展开共用同一份
    function dakaAnswerHtml(f) {
        const { card, lecture } = f.daka;
        const hasLecture = lecture && lecture.solutions && (lecture.solutions.list || []).length;
        let html = '';
        if (hasLecture) {
            html += `<div class="daka-analysis">${esc((lecture.analysis || '').replace('易错点：', '\n易错点：'))}</div>${solHtml(lecture)}`;
        }
        html += figWrapHtml((card.figs || {}).answer, '解答原图');
        return html || '<div class="explanation-empty">该题暂无解答内容</div>';
    }

    // 答案解析面板：选择题（带正确答案行）/ 普通大题（408os 原文）/ 打卡表大题（讲义解法）
    function ansPanelHtml(f) {
        if (f.daka) {
            return `<div class="explanation-panel">
                <div class="explanation-title">参考答案与解析</div>
                <div class="explanation-body">${dakaAnswerHtml(f)}</div>
            </div>`;
        }
        if (f.group === 'choice') {
            return `<div class="explanation-panel">
                <div class="explanation-title">答案解析</div>
                <div class="explanation-meta">
                    <span class="expl-answer">正确答案：${f.a || '暂无标准答案'}</span>
                </div>
                <div class="explanation-body">${f.an || '<div class="explanation-empty">该题暂无详细解析</div>'}</div>
            </div>`;
        }
        const body = f.an || '<div class="explanation-empty">暂无解析</div>';
        // 图解页：与大题专项页共用 explain_inline.js 的分页控件，不改真题原解析 f.an。
        // 有图的题登记在 explain_inline.js 的 FIG_HTML；用 f.iid 查表，不再逐题硬编码。
        if (window.EXPLAIN_FIGS && window.EXPLAIN_FIGS[f.iid] && typeof window.explainTabsHtml === 'function') {
            return `<div class="explanation-panel">
                <div class="explanation-title">参考答案与解析</div>
                ${window.explainTabsHtml(f.iid, body)}
            </div>`;
        }
        return `<div class="explanation-panel">
            <div class="explanation-title">参考答案与解析</div>
            <div class="explanation-body">${body}</div>
        </div>`;
    }

    function dakaBigCard(f) {
        const { card } = f.daka;
        const isFav = state.favSet.has(f.iid);
        const ansOpen = state.showAll || (!state.examMode && state.ansOpen.has(f.iid));
        const showNote = !state.examMode;   // 做题模式不显示笔记（含「●」提示）
        const hasNote = showNote && hasNoteOf(f.iid);
        const noteOpen = showNote && state.noteOpen.has(f.iid);
        const figs = card.figs || {};
        const contentHtml = [fmtContent(card.content || ''), figWrapHtml(figs.content, '题目原图')].join('');
        return `<div class="question-card zt-daka-card" id="card-${f.iid}" data-iid="${f.iid}" data-i="${f.i}">
            <div class="question-header">
                <div class="question-meta">
                    <span class="question-number">第 ${f.i} 题</span>
                    <span class="zt-subj-badge">${SUBJ_NAME[f.sid] || ''} · 大题</span>
                    <span class="zt-score-badge">${f.s} 分</span>
                </div>
                ${markBtnsHtml(f)}
                <button class="btn-icon ${isFav ? 'favorited' : ''}" onclick="toggleFav('${f.iid}')" title="${isFav ? '取消收藏' : '收藏'}">${isFav ? '★' : '☆'}</button>
            </div>
            <div class="question-content">${contentHtml || '（题目见教材原图）'}</div>
            <div class="question-tools">
                ${copyBtnHtml(f)}
                <button class="btn-explanation${ansOpen ? ' active' : ''}" data-toggle="ans" onclick="toggleAns('${f.iid}')">参考答案与解析 ${ansOpen ? '▴' : '▾'}</button>
                <button class="btn-explanation${noteOpen ? ' active' : ''}${hasNote ? ' has-note' : ''}" data-toggle="note" onclick="toggleNotePanel('${f.iid}')">笔记${hasNote ? ' ●' : ''} ${noteOpen ? '▴' : '▾'}</button>
                ${kpLinkHtml(f)}
                ${kpBtnHtml(f)}
            </div>
            ${noteOpen ? notePanel(f.iid) : ''}
            ${ansOpen ? ansPanelHtml(f) : ''}
            ${kpPanelHtml(f)}
        </div>`;
    }

    /* 讲义解法渲染（与 daka.html 的 solHtml 同源：多解法 → 思路/代码/复杂度；
     * 样式由 style.css 的 .sol-* 提供。两处若改渲染结构需同步） */
    function solHtml(q) {
        const s = q.solutions || {};
        const list = s.list || [];
        if (!list.length) {
            const b = q.brute;
            if (!b) return '';
            return `<div class="code-brute">
                <div class="code-brute-head">💪 ${esc(b.method || '暴力解')} <span class="sol-tag-fb">自生成</span></div>
                <div class="sol-sec">基本设计思想</div>
                <div class="sol-text">${b.idea || ''}</div>
                <div class="sol-sec">代码</div>
                <pre class="code-block">${esc(b.code || '')}</pre>
            </div>`;
        }
        const table = (s.score_rows || []).length ? `
            <table class="sol-score">
                <tr><th>做题思路</th><th>方法</th><th>预计得分</th></tr>
                ${s.score_rows.map(r => `<tr><td>${esc(r.approach)}</td><td>${esc(r.method)}</td><td class="sol-score-num">${esc(r.score)}</td></tr>`).join('')}
            </table>` : '';
        return `<div class="sol-wrap">
            <div class="sol-source">📘 ${esc(s.source || '')}</div>
            ${table}
            ${list.map((x, i) => `
                <details class="sol-fold"${i === 0 ? ' open' : ''}>
                    <summary class="sol-head">${esc(x.tag || ('解法' + (i + 1)))}${x.kind ? ' · ' + esc(x.kind) : ''}${x.name ? ' · ' + esc(x.name) : ''}</summary>
                    <div class="sol-item">
                    ${x.analysis ? `<div class="sol-sec">解析</div><div class="sol-text">${esc(x.analysis)}</div>` : ''}
                    ${x.thought ? `<div class="sol-sec">基本设计思想</div><div class="sol-text">${esc(x.thought)}</div>` : ''}
                    ${x.code ? `<div class="sol-sec">代码</div><pre class="code-block">${esc(x.code)}</pre>` : ''}
                    ${x.complexity ? `<div class="sol-cx">${esc(x.complexity)}</div>` : ''}
                    ${x.note ? `<div class="sol-note">${esc(x.note)}</div>` : ''}
                    </div>
                </details>`).join('')}
        </div>`;
    }

    /* ---------------- 笔记面板（富文本，停顿时自动保存） ----------------
     * 与刷题页同源：note_richtext.js 的富文本编辑器（工具条/高亮/染色/格式刷），
     * "原来的笔记形态"（加粗、颜色、段落）原样渲染；内容以 HTML 存 IndexedDB，与 quiz 互通。 */
    function notePanel(qid) {
        return `<div class="zt-note-panel note-editor" data-note="${qid}">
            <div class="zt-note-title">我的笔记</div>
            ${noteToolbarHtml()}
            <div class="note-input zt-note-input" contenteditable="true" spellcheck="false"
                data-qid="${qid}" data-placeholder="记下解题思路、易错点…（Ctrl+V 粘贴截图；停顿即自动保存）"
                oninput="onNoteInput(this)" onpaste="pasteZtNoteImage(event)"></div>
            <div class="note-images" data-zt-note-imgs="${qid}"></div>
            <div class="note-actions">
                <button class="btn btn-primary btn-sm note-save-btn" data-zt-save="${qid}" onclick="saveZtNoteNow('${qid}')">保存笔记</button>
                <span class="note-state" data-zt-state="${qid}">${(state.noteMap[qid] || (state.noteImages[qid] || []).length) ? '✓ 已保存' : ''}</span>
                <button class="btn btn-sm btn-note-addimg" onclick="document.getElementById('ztNoteFile-${qid}').click()" title="从本地选择图片（支持多选），比剪贴板更可靠">+ 图片</button>
                <input type="file" id="ztNoteFile-${qid}" accept="image/*" multiple hidden onchange="onZtNoteFilePick('${qid}', this)">
                <span class="note-hint" data-zt-hint="${qid}"></span>
            </div>
        </div>`;
    }

    // 新渲染/刷新出来的卡片：初始化富文本编辑器（装载内容 + 绑定工具条 + 回填图片区）
    function initNoteEditors(root) {
        (root || document).querySelectorAll('.note-editor .note-input[data-qid]').forEach(el => {
            if (el.dataset.noteReady) return;
            el.dataset.noteReady = '1';
            loadNoteIntoEditor(el, state.noteMap[el.dataset.qid] || '');
            renderZtNoteImages(el.dataset.qid);
            bindNoteToolbar(el);
            // 回填完成后才允许 flushNote 参与比对：否则「还没装载内容」的空 DOM
            // 会被自动保存当成用户清空，把库里的笔记删掉。
            el.dataset.noteLoaded = '1';
        });
    }

    /* ---------------- SVG 注入 ---------------- */
    async function fetchSvg(name) {
        if (state.svgCache[name] != null) return state.svgCache[name];
        try {
            const r = await fetch('data/zt_svg/' + name + '.svg');
            const t = r.ok ? await r.text() : '';
            state.svgCache[name] = t;
            return t;
        } catch (e) {
            state.svgCache[name] = '';
            return '';
        }
    }

    // 把 SVG 文本填进占位：KaTeX 可拉伸括号（\left[ \right] 等）是内联 SVG，必须留在
    // 原来的 <span style="width:.667em;height:6em"> 里参与行盒排版；题图才包 .zt-svg-wrap
    // （块级 + max-width:100% + height:auto）。给括号套上会把矩阵撑散、括号跑到正文里（2015-42）。
    function applySvg(holder, t) {
        if (!holder || !holder.isConnected) return;      // 卡片已被重绘/移除，别再往里写
        if (!t) {
            holder.innerHTML = '<span class="zt-svg-fail">[图加载失败，可刷新重试]</span>';
            return;
        }
        if (holder.classList.contains('zt-svg-inline')) { holder.innerHTML = t; return; }
        const wrap = document.createElement('div');
        wrap.className = 'zt-svg-wrap';
        wrap.innerHTML = t;
        holder.replaceWith(wrap);
    }

    function injectSvgs(root) {
        const host = root || document;
        const holders = [...host.querySelectorAll('.zt-svgholder[data-svg]')];
        for (const h of holders) {
            if (h.dataset.done) continue;
            h.dataset.done = '1';
            const name = h.dataset.svg;
            // 已缓存的图**同步**注入：整卡重绘（作答/收藏/标记）时不会先退回
            // 「图加载中…」的 56px 占位再撑回来，按钮行也就不会上下跳一次。
            if (state.svgCache[name] != null) { applySvg(h, state.svgCache[name]); continue; }
            fetchSvg(name).then(t => applySvg(h, t));
        }
    }

    /* ---------------- 交互 ---------------- */
    async function pickOption(iid, key) {
        if (state.examMode) {
            state.pending[iid] = key;
            savePending();       // 刷新后接着做：暂选先落本机
            refreshCard(iid);
            const n = Object.keys(state.pending).length;
            $('ztProgress').textContent = `已选 ${n}/${state.index.choice_total}`;
            return;
        }
        flushNote();
        const f = state.flat.find(x => x.iid === iid);
        if (!f) return;
        const ok = !!f.a && key === f.a;
        if (typeof window.applyAnswer === 'function') {
            await window.applyAnswer(iid, f.sid, key, ok, (window.now ? window.now() : Date.now()));
        }
        state.progress[iid] = { user_answer: key, is_correct: ok ? 1 : 0 };
        state.sessionAnswered.add(iid);
        openKpAfterAnswer(iid);       // 答完即展开考点分析（浏览模式：此处已判分）
        refreshCard(iid);
        $('ztProgress').textContent = `已做 ${doneCount(state.year)}/${state.index.choice_total}`;
        renderYearList();
    }

    async function checkPending() {
        if (!Object.keys(state.pending).length) { alert('还没有选择任何答案'); return; }
        await gradePending();
        state.examMode = false;   // 对答案 = 判分 + 退出做题模式（显示记录与笔记）
        saveExamMode();           // 暂选已判分，清掉做题态与本机暂选
        renderPaper();
        renderYearList();
    }

    async function toggleMarkZt(kind, iid) {
        try {
            const r = await api(`/api/mark/${kind}/${iid}`, { method: 'POST' });
            const j = await r.json();
            if (j.error) return;
            // 后端对「不熟/不会」是互斥的（标一个会清另一个），响应里两者都带，
            // 这里一并同步 —— 否则互斥清掉的那一个在界面上还亮着。
            if (j.is_unfamiliar) state.unfamSet.add(iid); else state.unfamSet.delete(iid);
            if (j.is_dontknow) state.dontknowSet.add(iid); else state.dontknowSet.delete(iid);
            syncCardChrome(iid);
        } catch (e) { /* 静默：标记失败不影响看题 */ }
    }

    async function togglePoolZt(iid) {
        try {
            const r = await api(`/api/mark/ztwrong/${iid}`, { method: 'POST' });
            const j = await r.json();
            if (j.error) return;
            if (j.changed === false) {
                // 已因其它来源在池中：不删别人的记录，只提示
                showZtTip(`该题已在池中（来源：${j.kind === 'redo' ? '7 天后重练' : '猜对了'}）`);
                return;
            }
            if (j.in_pool) state.poolMap[iid] = { kind: 'ztwrong', mastered: false };
            else delete state.poolMap[iid];
            syncCardChrome(iid);
            showZtTip(j.in_pool
                ? `已加入「模拟考错题池」，${j.days || 7} 天内不参与模拟考组卷`
                : '已从错题池移出');
        } catch (e) { showZtTip('操作失败，请重试'); }
    }

    // 轻提示：zhenti.html 里并没有 #ztTip 节点，旧实现 `if (!el) return` 直接吞掉 ——
    // 「已加入模拟考错题池」「笔记保存失败」这些提示从来没显示过。
    // 现在按需自建节点，复用全站的 .quiz-tip toast 样式。
    function showZtTip(text) {
        if (typeof window.showTip === 'function') { window.showTip(text); return; }
        let el = document.getElementById('ztTip');
        if (!el) {
            el = document.createElement('div');
            el.id = 'ztTip';
            el.className = 'quiz-tip';
            document.body.appendChild(el);
        }
        el.textContent = text;
        el.classList.add('show');
        clearTimeout(showZtTip._t);
        showZtTip._t = setTimeout(() => el.classList.remove('show'), 2200);
    }

    // 展开集合落盘：手动点开与「答完题自动展开」共用，换卷/刷新后保持
    function saveKpOpen() {
        localStorage.setItem('zhentiKpOpen', JSON.stringify([...state.kpOpen]));
    }

    // 答完题自动展开考点分析（2026-12-07 用户要求）。只记状态、不碰 DOM ——
    // 调用方紧接着会 refreshCard / renderPaper，面板由 kpPanelHtml 按 kpOpen 一并渲染。
    // 做题模式未对答案前绝不调这里：考点写明答案，提前展开等于泄题。
    function openKpAfterAnswer(iid) {
        if (state.kpOpen.has(iid)) return;
        state.kpOpen.add(iid);
        saveKpOpen();
    }

    // 考点分析默认收起：按钮负责「展开 / 再收起」，展开状态按题记住
    function toggleKpZt(iid) {
        const opening = !state.kpOpen.has(iid);
        if (opening) state.kpOpen.add(iid); else state.kpOpen.delete(iid);
        saveKpOpen();
        setCardPanel(iid, 'kp', opening);
        syncToggleBtns(iid);
    }

    async function toggleFav(iid) {
        // 经后端接口写收藏（前缀即科目，新题 id 前缀合法）
        const r = await api('/api/favorite/' + iid);
        const j = await r.json();
        if (j.is_favorited) state.favSet.add(iid); else state.favSet.delete(iid);
        syncCardChrome(iid);      // 只换星与「考点分析」按钮，不重绘整卡
    }

    function refreshCard(iid) {
        flushNote();
        const f = state.flat.find(x => x.iid === iid);
        const el = document.getElementById('card-' + iid);
        if (!f || !el) return;
        const html = f.group === 'choice' ? choiceCard(f) : bigCard(f);
        el.insertAdjacentHTML('afterend', html);
        const fresh = el.nextElementSibling;
        el.remove();
        if (fresh) { injectSvgs(fresh); initNoteEditors(fresh); }
        renderFq();
    }

    /* 只改卡片的「状态区」，完全不碰题干/题图/面板 —— 不熟、不会、收藏、错题池、
     * 考点分析按钮的开关状态都走这里。整卡 refreshCard 会让题图退回「图加载中…」
     * 的 56px 占位再撑回来，按钮行上下跳（2026-11-10 用户反馈，别再改回去）。 */
    function syncCardChrome(iid) {
        const card = document.getElementById('card-' + iid);
        const f = state.flat.find(x => x.iid === iid);
        if (!card || !f) return;
        const isFav = state.favSet.has(iid);

        // 不熟 / 不会
        const oldMark = card.querySelector('.question-header .mark-btns');
        const markHtml = markBtnsHtml(f);
        if (oldMark) { if (markHtml) oldMark.outerHTML = markHtml; else oldMark.remove(); }
        else if (markHtml) {
            const meta = card.querySelector('.question-header .question-meta');
            if (meta) meta.insertAdjacentHTML('afterend', markHtml);
        }

        // 收藏星
        const star = card.querySelector('.question-header .btn-icon');
        if (star) {
            star.classList.toggle('favorited', isFav);
            star.textContent = isFav ? '★' : '☆';
            star.title = isFav ? '取消收藏' : '收藏';
        }

        // 考点分析（常驻按钮：只切换文案/active，面板由 toggleKpZt 原地增删）
        const kpBtn = card.querySelector('.question-tools [data-toggle="kp"]');
        const kpHtml = kpBtnHtml(f);
        if (kpBtn && !kpHtml) kpBtn.remove();
        else if (kpBtn && kpHtml) kpBtn.outerHTML = kpHtml;
        else if (!kpBtn && kpHtml) {
            const tools = card.querySelector('.question-tools');
            if (tools) tools.insertAdjacentHTML('beforeend', kpHtml);
        }

        // 加入错题池（仅映射的选择题）
        const pb = card.querySelector('.question-tools .pool-btn');
        if (pb) {
            const tmp = document.createElement('div');
            tmp.innerHTML = poolBtnHtml(f);
            if (tmp.firstElementChild) pb.replaceWith(tmp.firstElementChild);
        }

        renderFq();          // 题号栏色点（不熟黄 / 不会红 / 收藏橙条 / 对错）
    }

    /* ---------------- 展开面板：原地展开，零滚动 ----------------
     * 历史三代实现都被用户否决过：
     *   ① scrollIntoView({block:'nearest'}) —— 为了塞下整块面板会向上滚，按钮被顶出屏幕；
     *   ② 按按钮位置补最小滚动量 —— 按钮贴底时仍会滚 100+px，画面「跟着动」；
     *   ③ 整卡重绘（refreshCard）—— 题图退回「图加载中…」56px 占位再撑回来，按钮行上下跳。
     * 现在既不滚也不重绘：只原地插入 / 摘掉面板节点（setCardPanel），屏幕一个像素都不动。
     * 答案 / 笔记 / 考点分析三个按钮走同一套。 */

    function toggleAns(iid) {
        if (state.examMode) {
            alert('做题模式下不显示答案。做完点「对答案」后即可查看。');
            return;
        }
        // 「展开全部答案」是整卷级的开关：此时单题按钮只做提示，避免出现
        // 「面板收起了、按钮还是 ▴」的不一致（原地展开后不再靠整卡重绘兜底）。
        if (state.showAll) {
            showZtTip('当前是「展开全部答案」，先点工具栏的「收起全部答案」再单独收起');
            return;
        }
        const opening = !state.ansOpen.has(iid);
        if (opening) state.ansOpen.add(iid); else state.ansOpen.delete(iid);
        localStorage.setItem('zhentiAnsOpen2', JSON.stringify([...state.ansOpen]));
        // 原地展开：只插/摘面板节点，不重绘整卡（重绘会让题图先退回占位、按钮跳一下）
        const panel = setCardPanel(iid, 'ans', opening);
        syncToggleBtns(iid);
        if (opening && panel) injectSvgs(panel);     // 解析里的题图/括号 SVG 按需注入
    }

    function toggleNotePanel(iid) {
        if (state.examMode) {
            alert('做题模式下不显示笔记（避免看到此前记录的内容）。点「对答案」或取消做题模式后即可查看与编辑。');
            return;
        }
        flushNote();
        const opening = !state.noteOpen.has(iid);
        if (opening) state.noteOpen.add(iid); else state.noteOpen.delete(iid);
        localStorage.setItem('zhentiNoteOpen2', JSON.stringify([...state.noteOpen]));
        const panel = setCardPanel(iid, 'note', opening);
        syncToggleBtns(iid);
        if (!opening || !panel) return;
        initNoteEditors(panel);                      // 只初始化新插入的这一个编辑器
        const ed = panel.querySelector('.note-input');
        if (ed) setTimeout(() => {
            ed.focus({ preventScroll: true });
            const r = document.createRange();
            r.selectNodeContents(ed); r.collapse(false);
            const sel = window.getSelection();
            sel.removeAllRanges(); sel.addRange(r);
        }, 160);
    }

    // 输入（含工具条/快捷键改动）：刷新占位符 + 停顿自动保存
    function onNoteInput(el) {
        // 工具条点击经 note_richtext 全局回调 onNoteInput() 无参调用 → 从当前焦点取编辑器
        if (!el || !el.dataset || !el.dataset.qid) el = document.activeElement;
        if (!el || !el.dataset || !el.dataset.qid) return;
        updateNotePlaceholder(el);
        const qid = el.dataset.qid;
        markNoteState(qid, 'dirty');
        clearTimeout(state.noteTimer[qid]);
        state.noteTimer[qid] = setTimeout(() => { saveNote(qid, serializeNote(el)).catch(() => { }); }, 700);
    }

    async function saveNote(qid, content) {
        const before = state.noteMap[qid] || '';
        state.noteMap[qid] = content;               // 先说乐观更新，保证界面即时
        let resp = null;
        try {
            resp = await api('/api/note/' + encodeURIComponent(noteKeyOf(qid)), {
                method: 'POST',
                body: JSON.stringify({ content: content, images: state.noteImages[qid] || [] }),
            });
        } catch (e) { resp = null; }
        // 必须校验保存结果：/api/note 曾因 key 首段不是科目直接回 400，
        // 而这里不看响应 → 界面显示「已保存」，刷新后笔记却没了。
        if (!resp || !resp.ok) {
            state.noteMap[qid] = before;            // 回滚，别让 UI 显示成功
            markNoteState(qid, 'dirty');
            let detail = '';
            try { const d = await resp.json(); if (d && d.error) detail = '：' + d.error; } catch (e) { }
            setZtNoteHint(qid, '保存失败' + detail + '（内容仍在编辑器里，可重试）', 5000);
            // 面板里那行小字很容易被忽略 —— 保存失败必须弹一次提示，
            // 否则用户会以为存上了，关掉页面才发现「笔记没了」。
            showZtTip('笔记保存失败' + detail + '，内容还在编辑器里，可点「保存笔记」重试');
            throw new Error('保存失败' + detail);
        }
        markNoteState(qid, 'saved');
        // 保存后同步该题的「笔记 ●」状态（删除笔记时圆点消失）
        const card = document.getElementById('card-' + qid);
        const btn = card && card.querySelector('.btn-explanation[onclick*="toggleNotePanel"]');
        if (btn) btn.classList.toggle('has-note', hasNoteOf(qid));
    }

    /* ---------------- 笔记图片（与 quiz/dati 同款：粘贴/选图 → 压缩 → 图片区 → 随笔记入库） ----------------
     * 截图直接进正文会因 sanitize 白名单在重开时被剥掉/转义（表现为 base64 源码显示），
     * 因此与 quiz 一致：图片统一走 noteImages 数组 + 独立图片区，正文仅富文本。 */
    function ztNoteEditor(qid) {
        const card = document.getElementById('card-' + qid);
        return card ? card.querySelector('.note-editor .note-input[data-qid="' + qid + '"]') : null;
    }

    // 笔记保存态：dirty（有改动未入库）/ saved（已入库）
    function markNoteState(qid, st) {
        document.querySelectorAll('[data-zt-state="' + qid + '"]').forEach(el => {
            el.classList.toggle('dirty', st === 'dirty');
            el.textContent = st === 'dirty' ? '● 未保存' : '✓ 已保存';
        });
    }

    function setZtNoteHint(qid, text, ms) {
        const hint = document.querySelector('[data-zt-hint="' + qid + '"]');
        if (!hint) return;
        hint.textContent = text || '';
        if (hint._t) clearTimeout(hint._t);
        if (ms) hint._t = setTimeout(() => { hint.textContent = ''; }, ms);
    }

    // 压缩成最长边 1200px 的 JPEG，控制入库体积（透明底先铺白）
    function compressImage(file) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                URL.revokeObjectURL(img.src);
                resolve(canvas.toDataURL('image/jpeg', 0.85));
            };
            img.onerror = () => reject(new Error('图片读取失败'));
            img.src = URL.createObjectURL(file);
        });
    }

    // 从剪贴板 HTML 片段提取内嵌 base64 图片（从网页/Word 复制图文时，图片常只出现在 HTML 里）
    function extractHtmlClipboardImages(html) {
        if (!html) return [];
        const out = [];
        const re = /<img[^>]+src=["'](data:image\/[a-z0-9.+-]+;base64,[^"']+)["']/gi;
        let m;
        while ((m = re.exec(html))) out.push(m[1]);
        return out;
    }

    // 把一批「图片文件 / dataURL」统一压缩后追加到该题图片区，并立即随笔记入库。
    // 逐张独立 try/catch：单张失败不中断整批。
    async function appendZtNoteImages(qid, sources) {
        if (!qid || !sources || !sources.length) return 0;
        const added = [];
        let failed = 0;
        for (const src of sources) {
            try {
                let file = src;
                if (typeof src === 'string') {
                    const blob = await (await fetch(src)).blob();
                    file = new File([blob], 'clipboard.png', { type: blob.type || 'image/png' });
                }
                added.push(await compressImage(file));
            } catch (e) {
                failed++;
            }
        }
        if (added.length) {
            state.noteImages[qid] = (state.noteImages[qid] || []).concat(added);
            renderZtNoteImages(qid);
            const ed = ztNoteEditor(qid);
            await saveNote(qid, ed ? serializeNote(ed) : (state.noteMap[qid] || ''));
        }
        setZtNoteHint(qid, failed ? `${failed} 张图片读取失败${added.length ? `，已保存其余 ${added.length} 张` : ''}` : '', 4000);
        return added.length;
    }

    function renderZtNoteImages(qid) {
        const box = document.querySelector('[data-zt-note-imgs="' + qid + '"]');
        if (!box) return;
        const imgs = state.noteImages[qid] || [];
        box.innerHTML = imgs.map((src, i) => `
            <div class="note-img-item">
                <img src="${src}" alt="笔记图片" onclick="viewZtNoteImage('${qid}', ${i})">
                <span class="note-img-del" onclick="delZtNoteImage('${qid}', ${i})" title="删除图片">×</span>
            </div>`).join('');
    }

    function delZtNoteImage(qid, i) {
        const imgs = state.noteImages[qid] || [];
        if (i < 0 || i >= imgs.length) return;
        imgs.splice(i, 1);
        renderZtNoteImages(qid);
        const ed = ztNoteEditor(qid);
        saveNote(qid, ed ? serializeNote(ed) : (state.noteMap[qid] || ''));
    }

    function viewZtNoteImage(qid, i) {
        const src = (state.noteImages[qid] || [])[i];
        if (!src) return;
        if (typeof window.openImageLightbox === 'function') { window.openImageLightbox(src); return; }
        const ov = document.createElement('div');
        ov.className = 'img-lightbox';
        ov.innerHTML = `<img src="${src}" alt="笔记图片">`;
        ov.onclick = () => ov.remove();
        document.body.appendChild(ov);
    }

    async function onZtNoteFilePick(qid, input) {
        const files = [...(input && input.files ? input.files : [])];
        if (input) input.value = '';   // 清空，允许重复选择同一文件
        if (files.length) await appendZtNoteImages(qid, files);
    }

    /* 接管笔记框 paste 事件（与 quiz 同逻辑）：
       1) 含图片 → 逐张收集（file 项 + HTML 内嵌 base64 兜底）后入图片区
       2) 无图片 → 拦截默认粘贴，富文本转纯文本插入（防外部样式错位与 XSS） */
    async function pasteZtNoteImage(event) {
        const panel = event.target && event.target.closest ? event.target.closest('.note-editor') : null;
        const qid = panel ? (panel.dataset.note || '') : '';
        const cd = event.clipboardData;
        if (!qid || !cd) return;
        const files = [];
        for (const it of [...cd.items]) {
            if (it.kind === 'file' && String(it.type || '').startsWith('image/')) {
                const f = it.getAsFile();
                if (f) files.push(f);
            }
        }
        const htmlImgs = extractHtmlClipboardImages(cd.getData('text/html') || '');
        const sources = htmlImgs.length > files.length ? htmlImgs : files;
        if (sources.length) {
            event.preventDefault();
            await appendZtNoteImages(qid, sources);
            return;
        }
        event.preventDefault();
        const text = cd.getData('text/plain') || '';
        if (text) {
            const ok = document.execCommand('insertText', false, text);
            if (!ok) {
                const sel = window.getSelection();
                if (sel && sel.rangeCount) {
                    const r = sel.getRangeAt(0);
                    r.deleteContents();
                    r.insertNode(document.createTextNode(text));
                }
            }
            onNoteInput(ztNoteEditor(qid));   // 触发自动保存
        }
    }

    // 「保存笔记」按钮：立即落库（不等 700ms 自动保存），并给出结果反馈
    async function saveZtNoteNow(qid) {
        const ed = ztNoteEditor(qid);
        const content = ed ? serializeNote(ed) : (state.noteMap[qid] || '');
        const hadNote = !!(state.noteMap[qid] || (state.noteImages[qid] || []).length);
        try {
            await saveNote(qid, content);
            const hasNote = !!(state.noteMap[qid] || (state.noteImages[qid] || []).length);
            setZtNoteHint(qid, hasNote ? '已保存 ✓' : (hadNote ? '已删除笔记' : '笔记是空的，没有保存'), 3000);
            const btn = document.querySelector('[data-zt-save="' + qid + '"]');
            if (btn && hasNote) {
                btn.classList.add('saved');
                setTimeout(() => btn.classList.remove('saved'), 1500);
            }
        } catch (e) {
            setZtNoteHint(qid, '保存失败: ' + e.message, 4000);
        }
    }

    function flushNote() {
        document.querySelectorAll('.zt-note-input').forEach(el => {
            const qid = el.dataset.qid;
            if (!qid) return;
            clearTimeout(state.noteTimer[qid]);
            // 只处理「已回填过内容」的编辑器：卡片重绘后新编辑器还没装载时 DOM 是空的，
            // 拿它去和 state.noteMap 比会被判成「用户清空了笔记」，而 /api/note 收到
            // 空 content 会直接 dbDelete —— 已保存的笔记就真被删了。
            if (!el.dataset.noteLoaded) return;
            const cur = serializeNote(el);
            const old = state.noteMap[qid] || '';
            if (cur === old) return;
            // 自动保存只负责「写入/更新」，不负责「清空」：cur 空而库里有内容时不写。
            // 真要删除笔记，走「保存笔记」按钮（saveZtNoteNow 是显式操作）。
            if (!cur && old) return;
            saveNote(qid, cur).catch(() => { });   // 失败已在 saveNote 内提示并回滚
        });
    }

    /* 关页 / 切后台时，把还挂在 700ms 防抖窗口里的笔记立刻落库。
     * 刷题页一直有这条（quiz.html: `pagehide → flushNoteSave()`），zhenti / dati 却没有 ——
     * 用户「写完就刷新 / 关标签」正好落在防抖里，那一次编辑会随页面一起消失，
     * 下次打开看到的就是「笔记没了」（数据其实从来没进过库）。
     * visibilitychange 比 pagehide 更早触发，能多给 IndexedDB 一点写入时间，
     * 所以两个都挂。saveNote 内部会做乐观更新 + 失败回滚，这里只管发起。 */
    window.addEventListener('pagehide', flushNote);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushNote();
    });

    // 把做题模式下暂选的答案统一判分入库（进度 + 错题本）
    async function gradePending() {
        const ids = Object.keys(state.pending);
        if (!ids.length) return false;
        // 判分完成（＝答完题）后统一展开本次作答的考点分析；
        // 做题模式下 pending 里虽已有暂选，但此时还没判分，面板仍隐藏，不泄题。
        for (const iid of ids) {
            const f = state.flat.find(x => x.iid === iid);
            if (!f) continue;
            const key = state.pending[iid];
            const ok = !!f.a && key === f.a;
            if (typeof window.applyAnswer === 'function') {
                await window.applyAnswer(iid, f.sid, key, ok, (window.now ? window.now() : Date.now()));
            }
            state.progress[iid] = { user_answer: key, is_correct: ok ? 1 : 0 };
            state.sessionAnswered.add(iid);
        }
        for (const iid of ids) openKpAfterAnswer(iid);
        state.pending = {};
        savePending();
        return true;
    }

    // 切换做题模式：进入时切白纸，退出时先把暂选答案判分再显示历史记录与笔记
    // 模式本身跨刷新保留；只有退出 / 对答案才清掉。
    async function toggleExamMode() {
        flushNote();
        if (state.examMode) {
            await gradePending();
            state.examMode = false;
        } else {
            state.examMode = true;
        }
        saveExamMode();
        renderPaper();
        renderYearList();
    }

    function toggleShowAll() {
        flushNote();
        state.showAll = !state.showAll;
        renderPaper();
    }

    function toggleFavOnly() {
        flushNote();
        state.favOnly = !state.favOnly;
        renderPaper();
    }

    async function resetYear() {
        if (!confirm('确定清空本年所有作答记录重新做吗？（错题本与收藏保留）')) return;
        const ids = new Set(state.flat.filter(f => f.group === 'choice').map(f => f.iid));
        const rows = await dbAll('progress');
        for (const r of rows) {
            if (ids.has(r.question_id)) await dbDelete('progress', r.pk);
        }
        for (const id of ids) delete state.progress[id];
        state.pending = {};
        savePending();
        renderPaper();
        renderYearList();
    }

    function switchYear(y) {
        if (y === state.year) return;
        flushNote();
        closePaperNote();                  // 弹窗开着切年份：直接收起，避免写到新年份上
        if (state.ansPopOpen) toggleAnsPop();   // 关闭答案速查
        state.year = y;
        state.pending = loadPending(y);         // 暂选按年份单独存，切卷不丢；对答案只判当前卷
        localStorage.setItem('zhentiYear', String(y));
        state.ansOpen = new Set();
        renderYearList();
        renderPaper();
        window.scrollTo({ top: 0 });
    }

    /* ---------------- 题号导航（竖排目录式：按学科分组） ---------------- */
    const FQ_SUBJ_LABEL = { ds: '数结', co: '组成', os: '操作', cn: '网络' };
    function renderFq() {
        // 条列表与卡片流过滤保持一致（只看收藏时只列收藏题，避免点击无对应卡片）
        const items = state.flat.filter(it => !state.favOnly || state.favSet.has(it.iid));
        let html = '';
        let curGroup = '';
        for (const it of items) {
            // 分组：选择题按学科，大题单独一组
            const g = it.group === 'choice' ? ('c:' + (it.sid || '?')) : 'big';
            if (g !== curGroup) {
                curGroup = g;
                const label = g === 'big' ? '综合题' : (FQ_SUBJ_LABEL[it.sid] || '');
                if (label) html += `<div class="zt-fq-g">${label}</div>`;
            }
            const st = state.progress[it.iid];
            // 做错 = 客观判分结果，优先级最高：既标红，又压过「不会/不熟」主观标记。
            const bad = !state.examMode && st && !st.is_correct && it.group === 'choice';
            let cls = 'zt-fq-i';
            // 做题模式不显示历史对错色点，仅本次暂选的 picked
            if (!state.examMode && st) cls += st.is_correct ? ' ok' : (it.group === 'choice' ? ' bad' : '');
            else if (state.examMode && state.pending[it.iid]) cls += ' picked';
            if (state.favSet.has(it.iid)) cls += ' fav';   // 收藏：右缘橙条
            // 不熟 / 不会：主观标记；做题模式也显示（复习靶子，不是作答记录）。
            // 做错时不再叠加紫/黄——红色优先；未做错时标记照常显示，不会紫压过不熟黄。
            const un = state.unfamSet.has(it.iid), dk = state.dontknowSet.has(it.iid);
            if (!bad && un) cls += ' un';
            if (!bad && dk) cls += ' dk';
            const subjName = (typeof SUBJECTS !== 'undefined' && it.sid && SUBJECTS[it.sid]) ? SUBJECTS[it.sid].name : '';
            html += `<a class="${cls}" data-iid="${it.iid}" data-i="${it.i}" onclick="gotoQ('${it.iid}')" `
                + `title="第 ${it.i} 题${subjName ? ' · ' + subjName : ''}${state.favSet.has(it.iid) ? ' · 已收藏' : ''}`
                + `${bad ? ' · 做错' : ''}`
                + `${!bad && un ? ' · 不熟' : ''}${!bad && dk ? ' · 不会' : ''}">${it.i}</a>`;
        }
        $('fqList').innerHTML = html;
        syncFqCur();
        renderFqHead(items);
    }

    // 头部：当前题号 + 已答进度（随作答/滚动更新）
    function renderFqHead(items) {
        const list = items || state.flat.filter(it => !state.favOnly || state.favSet.has(it.iid));
        const done = list.filter(it => state.examMode ? state.pending[it.iid] : state.progress[it.iid]).length;
        const el = $('fqProg');
        if (el) el.textContent = `${done}/${list.length}`;
    }

    // 用户手动滚动题号面板的时间戳：此时不让 syncFqCur 把面板拽回去，
    // 否则条会在按下/抬起之间移开，点击落空（表现为"跳转不了 + 面板抖一下"）
    let fqUserScrollAt = 0;
    function bindFqUserScroll() {
        const box = $('fqList');
        if (!box) return;
        const mark = () => { fqUserScrollAt = Date.now(); };
        box.addEventListener('wheel', mark, { passive: true });
        box.addEventListener('touchmove', mark, { passive: true });
        box.addEventListener('scroll', e => {
            // 只有用户触发的滚动才记（script 改 scrollTop 也会派发 scroll 事件）
            if (e.isTrusted !== false) mark();
        }, { passive: true });
    }

    // 高亮滚动位置对应的题号条（随页面滑动而滑动）
    function syncFqCur() {
        const cards = document.querySelectorAll('#ztMain .question-card');
        let cur = null;
        for (const c of cards) {
            if (c.getBoundingClientRect().top < 120) cur = c; else break;
        }
        $('fqNo').textContent = cur ? ('第 ' + cur.dataset.i + ' 题') : '—';
        renderFqHead();
        const box = $('fqList');
        const prev = box.querySelector('.zt-fq-i.cur');
        if (prev) prev.classList.remove('cur');
        if (!cur) return;
        const a = box.querySelector(`.zt-fq-i[data-iid="${cur.dataset.iid}"]`);
        if (!a) return;
        a.classList.add('cur');
        // 容器内滚动跟随（当前条始终可见）；用户刚手动滚过就避让，避免条被拽走
        if (Date.now() - fqUserScrollAt < 2000) return;
        const ar = a.getBoundingClientRect();
        const br = box.getBoundingClientRect();
        if (ar.top < br.top + 6) box.scrollTop += ar.top - br.top - 6;
        else if (ar.bottom > br.bottom - 6) box.scrollTop += ar.bottom - br.bottom + 6;
    }

    // 兜底点击：内联 onclick 之外再挂一层委托，防止重渲染后丢失；同时阻止 <a> 默认行为
    function bindFqClick() {
        const box = $('fqList');
        if (!box) return;
        box.addEventListener('click', e => {
            const a = e.target && e.target.closest ? e.target.closest('.zt-fq-i') : null;
            if (!a) return;
            e.preventDefault();
            gotoQ(a.dataset.iid);
        });
    }

    // 跳转到指定题（同题 300ms 去重：触屏 pointerup 补偿与随后补发的 click 只生效一次）
    let lastGoto = { iid: '', t: 0 };
    // 跳转落点留白（与 CSS `#ztMain .question-card{scroll-margin-top:84px}` 对齐，
    // 多 8px 是给题卡上边框留一点气）
    const GOTO_OFFSET = 92;
    // 最近一次「用户自己滚动」的时间：跳转后的位置校正要避让，否则会跟手指抢滚动
    let userScrollAt = 0;
    (function bindUserScrollMark() {
        const mark = () => { userScrollAt = Date.now(); };
        window.addEventListener('wheel', mark, { passive: true });
        window.addEventListener('touchstart', mark, { passive: true });
        window.addEventListener('keydown', e => {
            if (/^(Arrow|Page|Home|End| )/.test(e.key || '')) mark();
        });
    })();

    function cardTargetY(el) {
        const y = el.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0) - GOTO_OFFSET;
        return Math.max(0, Math.round(y));      // 页顶的题夹在 0，不能算出负值
    }
    function scrollToCard(el) {
        const top = cardTargetY(el);
        window.scrollTo(0, top);
        return top;
    }

    function gotoQ(iid) {
        const el = document.getElementById('card-' + iid);
        if (!el) return;                                   // 目标不在 DOM（被筛选掉）：不记录，允许重试
        const now = Date.now();
        // 只吞掉 pointerup 补偿与随后补发的 click 那次重复（同一事件循环内），
        // 窗口从 700ms 收到 300ms——旧值会把用户 700ms 内的重复点击也吞掉，表现为"点了没反应"
        if (iid === lastGoto.iid && now - lastGoto.t < 300) return;
        lastGoto = { iid: iid, t: now };
        const clickedAt = now;                             // 校正窗口的基准时间（同一毫秒）
        try { flushNote(); } catch (e) { console.error(e); }   // 笔记落库失败不拖垮跳转
        // 首次进页时 common.js 的滚动位置恢复还在追滚（约 1s 内多次把页面拽回旧存档），
        // 会把刚跳到的题卡位置覆盖掉 —— 表现就是「第一次点右边题号没反应，第二次才成功」。
        // 跳转前先取消恢复，避免与追滚补偿抢滚动位置。
        if (typeof window.__psCancelRestore === 'function') window.__psCancelRestore();
        // 用「立即跳」而不是 smooth：题图 / KaTeX 可拉伸括号的 SVG 是异步注入的，
        // 动画期间上方卡片高度还在变，smooth 的目的地是按启动那一刻算死的 → 落到错位置，
        // 看起来就是「点了没跳过去（或只跳了一点）」。立即跳 + 事后校正更稳。
        scrollToCard(el);
        syncFqCur();                                       // 立刻高亮当前题号，不等滚动事件
        // 布局稳定后再对齐几次：SVG 注入 / 懒加载图片会把锚点顶偏，只校正「还在原跳转目标上、
        // 且用户没自己接管滚动」的情况，避免和手动滚动打架。
        [140, 380, 800].forEach(ms => setTimeout(() => {
            if (lastGoto.iid !== iid || lastGoto.t !== clickedAt) return;   // 已跳到别处
            if (userScrollAt > clickedAt) return;                          // 用户已接管
            const cur = document.getElementById('card-' + iid);
            if (!cur) return;
            // 与「当前滚动位置」比对（而不是与卡片相对视口的 top 比对）：
            // 页顶的题目标位置会被夹到 0，用 rect 比对会永远差 92px、反复空滚动。
            const want = cardTargetY(cur);
            if (Math.abs(want - (window.scrollY || 0)) > 6) { window.scrollTo(0, want); syncFqCur(); }
        }, ms));
    }

    // 触屏点击容错：手指轻点条时若有轻微位移（被判为滑动 → click 事件丢失、只剩列表动了一下），
    // 按位移/时长阈值在 pointerup 时补触发跳转；桌面鼠标不走此路径（仍用原生 click）。
    let fqDown = null;
    function bindFqTouch() {
        const box = $('fqList');
        box.addEventListener('pointerdown', e => {
            const a = e.target && e.target.closest ? e.target.closest('.zt-fq-i') : null;
            fqDown = (a && e.pointerType !== 'mouse')
                ? { iid: a.dataset.iid, x: e.clientX, y: e.clientY, t: Date.now(), top: box.scrollTop }
                : null;
        });
        box.addEventListener('pointerup', e => {
            const d = fqDown;
            fqDown = null;
            if (!d) return;
            if (Date.now() - d.t > 1000) return;                       // 长按
            // 只有面板真的被拖动滚动过，才算「在翻列表」；否则一律按轻点处理
            // （旧版只看手指位移 >12px 就放弃，稍一晃就没法跳转，面板还会跟着抖一下）
            if (Math.abs(box.scrollTop - d.top) > 2) return;
            const over = e.target && e.target.closest ? e.target.closest('.zt-fq-i') : null;
            const moved = Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y);
            if (moved > 26 && (!over || over.dataset.iid !== d.iid)) return;  // 明显滑到别的条
            gotoQ(d.iid);   // 浏览器若补发 click，会被 gotoQ 去重
        });
        box.addEventListener('pointercancel', () => { fqDown = null; });
    }

    function toggleFq() {
        state.fqOpen = !state.fqOpen;
        $('ztFq').classList.toggle('zt-fq-closed', !state.fqOpen);
        $('fqArrow').textContent = state.fqOpen ? '▲' : '▼';
    }

    // 滚动时更新题号导航（当前题高亮 + 顶部题号显示）
    function bindScrollSpy() {
        let raf = 0;
        window.addEventListener('scroll', () => {
            if (raf) return;
            raf = requestAnimationFrame(() => {
                raf = 0;
                syncFqCur();
            });
        }, { passive: true });
    }

    /* ---------------- 答案速查（悬浮窗：只列选择题答案） ---------------- */
    function toggleAnsPop() {
        state.ansPopOpen = !state.ansPopOpen;
        const old = $('ztAnsPop');
        if (old) old.remove();
        if (!state.ansPopOpen) return;
        const cells = state.flat
            .filter(f => f.group === 'choice')
            .map(f => `<span class="zt-ans-i">${f.i}.&nbsp;${f.a || '—'}</span>`)
            .join('');
        const el = document.createElement('div');
        el.id = 'ztAnsPop';
        el.className = 'zt-ans-pop';
        el.innerHTML = `<div class="zt-ans-mask" onclick="toggleAnsPop()"></div>
            <div class="zt-ans-panel">
                <div class="zt-ans-head">${paperTitle(state.year)} · 选择题答案速查<span class="zt-ans-close" onclick="toggleAnsPop()">×</span></div>
                <div class="zt-ans-grid">${cells}</div>
            </div>`;
        document.body.appendChild(el);
        requestAnimationFrame(() => el.classList.add('show'));
    }

    /* ---------------- 左栏收起（复用 ol-nav 形态） ---------------- */
    function toggleZtNav() {
        state.navCollapsed = !state.navCollapsed;
        localStorage.setItem('zhentiNavCollapsed', state.navCollapsed ? '1' : '0');
        $('ztNav').classList.toggle('collapsed', state.navCollapsed);
        if (typeof syncTocBodyClass === 'function') syncTocBodyClass(state.navCollapsed);
    }
    function expandZtNav() {
        if (!state.navCollapsed) return;
        state.navCollapsed = false;
        localStorage.setItem('zhentiNavCollapsed', '0');
        $('ztNav').classList.remove('collapsed');
        if (typeof syncTocBodyClass === 'function') syncTocBodyClass(false);
    }

    /* ---------------- 启动 ---------------- */
    async function init() {
        try {
            $('ztMain').innerHTML = '<div class="loading">加载中…</div>';
            await loadNoteAlias();
            await Promise.all([loadIndex(), loadStores(), loadDaka(), loadKpTable(), loadChoiceChapter(), loadZtKp()]);
            const rememberedRaw = localStorage.getItem('zhentiYear') || '';
            const remembered = /^\d+$/.test(rememberedRaw) ? +rememberedRaw : rememberedRaw;
            const known = state.index.years.includes(remembered)
                || (state.index.mocks || []).some(m => m.y === remembered);
            state.year = known ? remembered : state.index.years[state.index.years.length - 1];
            state.pending = loadPending(state.year);   // 做题模式刷新后恢复本卷暂选
            if (state.navCollapsed) $('ztNav').classList.add('collapsed');
            if (typeof syncTocBodyClass === 'function') syncTocBodyClass(state.navCollapsed);
            renderYearList();
            await renderPaper();
            bindScrollSpy();
            bindFqTouch();
            bindFqClick();
            bindFqUserScroll();
            if (typeof renderDarkSwitch === 'function') renderDarkSwitch();
        } catch (e) {
            console.error(e);
            $('ztMain').innerHTML = `<div class="error">加载失败：${esc(e.message)}。请检查网络或刷新重试。</div>`;
        }
    }

    Object.assign(window, {
        switchYear, pickOption, checkPending, toggleFav, toggleAns, toggleNotePanel,
        toggleMarkZt, toggleKpZt, togglePoolZt,
        onNoteInput, toggleExamMode, toggleShowAll, toggleFavOnly, resetYear,
        gotoQ, toggleFq, toggleZtNav, expandZtNav, toggleAnsPop,
        pasteZtNoteImage, saveZtNoteNow, renderZtNoteImages, delZtNoteImage,
        viewZtNoteImage, onZtNoteFilePick, copyZtCard, flushNote,
        openPaperNote, closePaperNote, savePaperNote, switchExplainPane,
    });

    // 本卷备注弹窗：Esc 收起（取消，不保存）。common.js 的下拉 Esc 处理互不影响。
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        const modal = document.getElementById('ztPnModal');
        if (modal && !modal.hidden) closePaperNote();
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
})();
