// ============ 全局变量 ============
let isDarkOn = () => localStorage.getItem('darkMode') === '1';

// ============ 公式排版：LaTeX 风格 _{} ^{} 与 _x 转 HTML 上下标（保护代码块） ============
function fmtFormula(html) {
    if (!html || typeof html !== 'string') return html;
    const blocks = [];
    const NO = '\u0000';
    // 先取出 <pre> 代码块，避免代码里的下划线/尖括号被误转
    html = html.replace(/<pre[\s\S]*?<\/pre>/g, (m) => {
        blocks.push(m);
        return NO + 'B' + (blocks.length - 1) + NO;
    });
    html = html.replace(/_\{([^{}]+)\}/g, '<sub>$1</sub>');          // X_{n-2} → X<sub>n-2</sub>
    html = html.replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>');         // x^{-1} → x<sup>-1</sup>
    html = html.replace(/([A-Za-z0-9₀₁₂₃₄₅₆₇₈₉]|\))_([A-Za-z0-9])(?!\w)/g, '$1<sub>$2</sub>'); // X_0 → X<sub>0</sub>
    return html.replace(/\u0000B(\d+)\u0000/g, (m, i) => blocks[i]);
}

// ============ 答案排版：公式 + 按句末标点分行（逻辑分段） ============
function fmtAnswer(html) {
    if (!html || typeof html !== 'string') return html;
    html = fmtFormula(html);
    // 保护 <pre> 代码块（连同前后紧邻换行符），避免代码里的标点/换行被误处理
    const blocks = [];
    const NO = '\u0000';
    html = html.replace(/\n*<pre[\s\S]*?<\/pre>\n*/g, (m) => {
        blocks.push(m);
        return NO + 'B' + (blocks.length - 1) + NO;
    });
    // 文字部分的换行符转 <br>（<pre> 内部换行已在上一步保护）
    html = html.replace(/\n+/g, '<br>');
    // 句末标点分行：。！？ 后换行；分号后换行，但";否则"是 if-else 结构不拆。
    // 后面已是 <br>/换行/占位符时不重复加。这样步骤①②③(句号结尾)和纯长段落都按逻辑句分行，
    // 而"转⑤""重复过程①、②、③"等引用/列举(前面非句末标点)天然不被拆。
    html = html.replace(/([。！？])(?!(?:$|<br\/?>|\s|\u0000))/g, '$1<br>');
    html = html.replace(/；(?!否则)(?!(?:$|<br\/?>|\s|\u0000))/g, '；<br>');
    return html.replace(/\u0000B(\d+)\u0000/g, (m, k) => blocks[k]);
}

// ============ 题干排版：判断组合题（I. II. III. IV. 陈述挤在一行）自动分行 ============
function fmtContent(html) {
    if (!html || typeof html !== 'string') return html;
    html = fmtFormula(html);
    // 保护 <pre> 代码块（连同前后紧邻换行符）
    const blocks = [];
    const NO = '\u0000';
    html = html.replace(/\n*<pre[\s\S]*?<\/pre>\n*/g, (m) => {
        blocks.push(m);
        return NO + 'B' + (blocks.length - 1) + NO;
    });
    // 文字部分的换行符转 <br>
    html = html.replace(/\n+/g, '<br>');
    html = html.replace(/<[^>]*>|(I{1,3}|IV|V)\./g, (m, num, off, src) => {
        if (!num) return m;  // HTML 标签原样保留（如图片/代码块，不误插）
        if (off === 0) return m;  // 题干首字符就是编号时不加
        // 前面紧邻 <br>（已分行）不再重复插入
        const prev = src.slice(Math.max(0, off - 6), off).toLowerCase();
        if (prev.endsWith('<br>') || prev.endsWith('<br/>')) return m;
        return '<br>' + m;
    });
    return html.replace(/\u0000B(\d+)\u0000/g, (m, k) => blocks[k]);
}

// ============ 选项文本：转义 < > & 为文字，但保留合法下标/上标标签 <sub>/<sup> ============
// 题干里 "则z<x<y" 这类不等式若直接进 innerHTML，浏览器会把 <x 当成标签吃掉导致选项截断。
// 选项里只有 sub/sup 是预期的合法 HTML，其余一律转义为可见文字。
// 注意：数据里部分选项存的已是转义实体（"x1&lt;x2"），必须先还原成字面字符再统一转义；
// 否则 & → &amp; 后变成 &amp;lt;，页面会把 "&lt;" 原样显示出来（ds_0458 等 25 个选项踩过）。
function fmtOptionText(raw) {
    if (raw == null) return '';
    let s = String(raw);
    s = s.replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>'); // 先还原已存实体（&amp; 必须最先）
    s = s.replace(/<(\/?)(sub|sup)>/gi, '\uE000$1$2\uE000'); // 保护下标/上标
    s = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    s = s.replace(/\uE000(\/?)(sub|sup)\uE000/gi, '<$1$2>');   // 还原下标/上标
    return s;
}

// ============ 侧栏/目录收起状态 → body 标记 ============
// .toc-fixed 规范下，目录是 fixed 贴屏元素；ol-layout 之外的全宽页头（page-header /
// daka-filters 等）无法用兄弟选择器跟随，改用 body.toc-collapsed 统一让位/回收。
// 各页在「初始化 / toggle / expand」三处调用即可。
function syncTocBodyClass(collapsed) {
    try { document.body.classList.toggle('toc-collapsed', !!collapsed); } catch (e) { /* noop */ }
}

// ============ 离线图片预热：daka/dati 等图片密集型页面调用 ============
// 通过触发 fetch 让 SW 的 fetch 处理程序把图片拉入缓存（首次在线查看后离线即可用），
// 避免 daka/dati 在离线时图片裂开。预热失败不影响页面显示（用户查看时 SW 仍会缓存）。
// 【性能】同 URL 只预热一次 + 串行队列(最多 3 并发)，避免一次性 fetch 几十上百张图挤爆带宽
// （打卡表 162 张图 7.3MB，全量并发预热会把首屏加载拖死——这是"打开很慢"的真正元凶）。
const _warmedSet = new Set();
let _warmInFlight = 0;
const _WARM_MAX_CONCURRENCY = 3;
const _warmQueue = [];

function warmFigureCache(urls) {
    if (!urls || !urls.length) return;
    for (const u of urls) {
        if (_warmedSet.has(u)) continue;
        _warmedSet.add(u);
        _warmQueue.push(u);
        pumpWarmQueue();
    }
}

function pumpWarmQueue() {
    while (_warmInFlight < _WARM_MAX_CONCURRENCY && _warmQueue.length) {
        const u = _warmQueue.shift();
        _warmInFlight++;
        fetch(u).catch(() => { /* 忽略单个预热失败 */ }).finally(() => {
            _warmInFlight--;
            pumpWarmQueue();
        });
    }
}

function applyDark() {
    if (isDarkOn()) {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
}
applyDark();

// ============ 今日刷题时长（按天累计，存 localStorage，页面不可见时暂停） ============
// 导航栏已不再显示 ⏱ 计时器，但统计页的「今日学习时长」仍依赖这个累计值，所以继续在后台计时。
(function () {
    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('studyTimerDate') !== today) {
        localStorage.setItem('studyTimerDate', today);
        localStorage.setItem('studyTimerSec', '0');
    }

    let timerInterval = null;

    function tick() {
        if (document.hidden) return;
        const sec = parseInt(localStorage.getItem('studyTimerSec') || '0', 10) + 1;
        localStorage.setItem('studyTimerSec', String(sec));
    }

    function startTimer() {
        if (!timerInterval) timerInterval = setInterval(tick, 1000);
    }

    function stopTimer() {
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
    }

    startTimer();
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopTimer();
        else startTimer();
    });
})();

// ============ 背题模式开关（quiz页读取 isReciteOn()，直接显示答案与解析） ============
function isReciteOn() {
    return localStorage.getItem('reciteMode') === '1';
}

function renderReciteSwitch() {
    const btn = document.getElementById('reciteSwitch');
    const state = document.getElementById('reciteState');
    if (!btn || !state) return;
    const on = isReciteOn();
    btn.classList.toggle('on', on);
    state.textContent = on ? '开' : '关';
}

function toggleRecite() {
    localStorage.setItem('reciteMode', isReciteOn() ? '0' : '1');
    renderReciteSwitch();
    // quiz页定义此钩子：切换后即时重渲染当前题
    if (typeof onReciteModeChange === 'function') onReciteModeChange();
}

renderReciteSwitch();

// ============ 快刷模式开关（quiz页读取 isQuickOn()，点选项直接判对错） ============
function isQuickOn() {
    return localStorage.getItem('quickMode') === '1';
}

function renderQuickSwitch() {
    const btn = document.getElementById('quickSwitch');
    const state = document.getElementById('quickState');
    if (!btn || !state) return;
    const on = isQuickOn();
    btn.classList.toggle('on', on);
    state.textContent = on ? '开' : '关';
}

function toggleQuick() {
    localStorage.setItem('quickMode', isQuickOn() ? '0' : '1');
    renderQuickSwitch();
    // quiz页定义此钩子：切换后即时显隐提交按钮
    if (typeof onQuickModeChange === 'function') onQuickModeChange();
}

renderQuickSwitch();

// ============ 夜间模式开关（样式全部由 CSS .dark 接管） ============
function renderDarkSwitch() {
    const btn = document.getElementById('darkSwitch');
    const state = document.getElementById('darkState');
    if (!btn || !state) return;
    const on = isDarkOn();
    btn.classList.toggle('on', on);
    state.textContent = on ? '开' : '关';
}

function toggleDark() {
    localStorage.setItem('darkMode', isDarkOn() ? '0' : '1');
    applyDark();
    renderDarkSwitch();
}

renderDarkSwitch();

// ============ 跳题模式开关（quiz页读取 isAutoNextOn()，答对自动进入下一题） ============
function isAutoNextOn() {
    return localStorage.getItem('autoNext') === '1';
}

function renderAutoNextSwitch() {
    const btn = document.getElementById('autoNextSwitch');
    const state = document.getElementById('autoNextState');
    if (!btn || !state) return;
    const on = isAutoNextOn();
    btn.classList.toggle('on', on);
    state.textContent = on ? '开' : '关';
}

function toggleAutoNext() {
    localStorage.setItem('autoNext', isAutoNextOn() ? '0' : '1');
    renderAutoNextSwitch();
    // quiz页定义此钩子：切换后即时显隐提交按钮
    if (typeof onAutoNextModeChange === 'function') onAutoNextModeChange();
}

renderAutoNextSwitch();

// ============ 页面状态持久化：刷新后恢复浏览状态（滚动位置 + 页面交互状态） ============
// 通用机制：所有页面自动获得「滚动位置」恢复；页面交互状态（搜索词/筛选/tab/折叠面板）
// 由各页用 PS.get/PS.set 存取，并在数据渲染完成后调用 PS.restoreScroll() 精准恢复。
const PS = (() => {
    const pageKey = () => 'ps_' + location.pathname.split('/').pop();
    const scrollKey = () => 'ps_scroll_' + location.pathname.split('/').pop();
    const read = () => { try { return JSON.parse(localStorage.getItem(pageKey()) || '{}'); } catch (e) { return {}; } };
    return {
        // 读取本页状态（合并默认值）
        get(def) { return Object.assign({}, def || {}, read()); },
        // 合并写入本页状态
        set(patch) {
            try { localStorage.setItem(pageKey(), JSON.stringify(Object.assign(read(), patch))); } catch (e) { /* 隐私模式等场景静默失败 */ }
        },
        // 恢复滚动位置：内容异步渲染的页面在数据加载渲染完成后调用一次；
        // 内置多帧补偿（最长约 1.2s），页面高度后移时自动追滚。
        // 防"抢跑"：补偿期间若检测到滚动位置被用户改动（点了目录/手动滚），
        // 立即停止追滚——否则会把用户刚跳过去的位置拽回旧存档（表现为"点了没反应"）。
        restoreScroll(offsetTop) {
            let y = null;
            try { y = parseInt(sessionStorage.getItem(scrollKey()) || '', 10); } catch (e) {}
            if (y === null || !isFinite(y) || y < 0) return;
            const target = () => Math.max(0, y - (offsetTop || 0));
            let cancelled = false;
            window.__psCancelRestore = () => { cancelled = true; };
            window.scrollTo(0, target());
            let lastSet = window.scrollY, tries = 0;
            const retry = () => {
                if (cancelled || ++tries > 6) return;
                const t = target();
                const doc = document.documentElement;
                if (Math.abs(window.scrollY - t) < 4 && (doc.scrollHeight - window.innerHeight) >= t - 2) return;
                if (Math.abs(window.scrollY - lastSet) > 4) return;   // 用户已把滚动挪走 → 别追了
                window.scrollTo(0, t);
                lastSet = t;
                setTimeout(retry, 200);
            };
            setTimeout(retry, 200);
        }
    };
})();

// 离开/刷新页面时保存滚动位置（pagehide 兼容移动端 & 不阻塞 bfcache）
window.addEventListener('pagehide', () => {
    try { sessionStorage.setItem('ps_scroll_' + location.pathname.split('/').pop(), String(window.scrollY)); } catch (e) {}
});
// 普通同步页面：load 后自动恢复；异步渲染页随后续逐页调 PS.restoreScroll() 更精准
// ============ 题目嵌入图点击放大（全站复用 lightbox） ============
// 优先用带缩放能力的 figLightbox（js/lightbox.js：滚轮/工具栏/双击/键盘）——全站 15 页均已引入；
// 个别未引入的页面回退到简单预览层（.img-lightbox，与笔记图 viewNoteImage 共用同一套弹层样式）。
function openImageLightbox(src) {
    if (!src) return;
    if (typeof window.openFigLightbox === 'function') { window.openFigLightbox(src); return; }
    const ov = document.createElement('div');
    ov.className = 'img-lightbox';
    ov.innerHTML = `<img src="${src}" alt="放大查看">`;
    ov.onclick = () => ov.remove();
    document.body.appendChild(ov);
}

// 事件委托：题干/解析里的 <img> 点击放大；排除笔记区（已有独立 viewNoteImage）
document.addEventListener('click', e => {
    // 讲义里的内联结构图（<figure class="struct-fig"><svg>）：以前点了没反应。
    // 序列化成自带样式的 data SVG 后走同一个 figLightbox，亮暗配色与讲义里一致。
    const inlineFig = e.target.closest('figure.struct-fig');
    if (inlineFig && typeof window.openInlineFigLightbox === 'function') {
        if (window.openInlineFigLightbox(inlineFig)) { e.preventDefault(); return; }
    }
    // 讲义里的自绘配图（.fig-img）：此前没有绑定任何点击事件，点了没反应。
    // 统一走带缩放/拖拽/键盘操作的 figLightbox（全站已引入 js/lightbox.js）。
    const fig = e.target.closest('img.fig-img');
    if (fig && fig.src) {
        e.preventDefault();
        openImageLightbox(fig.src);
        return;
    }
    const img = e.target.closest('.question-content img, .explanation-body img, .question-card img');
    // 题图路径：题库配图（*_figs）；或 zhenti 页「打卡表版本」的教材原图
    // （.zt-daka-figs 作用域限定，避免与 daka.html 元素级 openFigLightbox 双重触发叠两层弹层）
    if (img && img.src && (/os_figs|co_figs|ds_figs|cn_figs/.test(img.src) ||
        (img.closest('.zt-daka-figs') && /daka_figs/.test(img.src)))) {
        e.preventDefault();
        openImageLightbox(img.src);
    }
}, true);

// ESC 关闭 lightbox
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        const lb = document.querySelector('.img-lightbox');
        if (lb) lb.remove();
    }
});

/* ============ 解析面板「先重点、后全文」：长解析默认折叠 ============
 * 做错后自动展开的解析，遇到多段推导的长题会拉得很长（实测最长 789 字）。
 * 这里做纯展示层增强，不改题目数据、不改各页渲染代码：
 *  ① 纯文本超过 EXPL_COLLAPSE_LEN 的解析收起为首屏约 5 行 + 底部渐隐 +「展开完整解析」；
 *  ② 长解析里以「易错点」开头的顶层段落提到最前并加黄色强调（重点前置）；
 *  ③ 短解析（绝大多数题，中位数约 115 字）原样全显，不受影响。
 * MutationObserver 监听 .explanation-body 挂载 → quiz/zhenti/exam/wrong/dati 全站生效；
 * 展开状态按解析正文记忆：面板因切笔记/切题重渲染时不丢，换题自动回到默认折叠。 */
const EXPL_COLLAPSE_LEN = 260;                 // 纯文本（去空白）超过该字数才折叠
const EXPL_EXPANDED_MAX = 50;                  // 展开记忆上限（解析正文集合，超出从最旧开始淘汰）
const _explExpanded = new Set();               // 用户手动展开过的解析（按正文内容记）
function explKeyOf(body) {
    return (body.textContent || '').replace(/\s+/g, '');
}
function enhanceExplanation(body) {
    if (!body || body.dataset.explDone) return;
    body.dataset.explDone = '1';
    const key = explKeyOf(body);
    if (key.length <= EXPL_COLLAPSE_LEN) return;   // 短解析：原样全显
    // 重点前置：顶层「易错点：…」段挪到最前（长解析才有意义，短的不动）
    const kids = Array.from(body.children);
    const keyNode = kids.find(el => /^\s*【?易错点[：:]/.test(el.textContent || ''));
    if (keyNode && keyNode !== kids[0]) {
        body.insertBefore(keyNode, body.firstChild);
        keyNode.classList.add('expl-key');
    }
    const expanded = _explExpanded.has(key);
    body.classList.toggle('expl-collapsed', !expanded);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'expl-toggle';
    btn.textContent = expanded ? '收起解析 ▴' : '展开完整解析 ▾';
    btn.addEventListener('click', () => {
        const collapsed = body.classList.toggle('expl-collapsed');
        btn.textContent = collapsed ? '展开完整解析 ▾' : '收起解析 ▴';
        const k = explKeyOf(body);
        if (collapsed) _explExpanded.delete(k);
        else {
            _explExpanded.add(k);
            if (_explExpanded.size > EXPL_EXPANDED_MAX) _explExpanded.delete(_explExpanded.values().next().value);
        }
    });
    // 解析分页（explain_inline.js）：折叠按钮插在文字页后，须继承 pane 标记，
    // 否则切到图片页时按钮仍显示，点开的是隐藏的文字页。
    if (body.dataset.explainPane) {
        btn.dataset.explainId = body.dataset.explainId || '';
        btn.dataset.explainPane = body.dataset.explainPane;
        btn.hidden = body.hidden;
    }
    body.insertAdjacentElement('afterend', btn);
}
function explScan(root) {
    const list = (root || document).querySelectorAll('.explanation-body');
    for (let i = 0; i < list.length; i++) enhanceExplanation(list[i]);
}
// 各页用 innerHTML 整块重渲染：监听新增子树，逐批增强（enhanceExplanation 有 dataset 防重入）
if (window.MutationObserver) {
    new MutationObserver(muts => {
        for (const m of muts) {
            const nodes = m.addedNodes;
            for (let i = 0; i < nodes.length; i++) {
                const n = nodes[i];
                if (n.nodeType !== 1 || !n.querySelector) continue;
                if (n.classList && n.classList.contains('explanation-body')) enhanceExplanation(n);
                else explScan(n);
            }
        }
    }).observe(document.documentElement, { childList: true, subtree: true });
}
explScan();

// 带 goto/line 跳转参数进入（如刷题📖知识点链接）时不恢复：避免追滚机制与锚点跳转打架
window.addEventListener('load', () => {
    const _sp = new URLSearchParams(location.search);
    if (_sp.has('goto') || _sp.has('line')) return;
    setTimeout(() => PS.restoreScroll(), 60);
});

// ============ 顶栏折叠（右上角箭头按钮）============
// 在每个页面 .navbar 末尾注入折叠按钮，状态按页持久化
// ——记忆习惯：经常用某页的用户把顶栏收起，长期保留
(function () {
    const KEY = 'navbar_collapsed';
    let initialized = false;
    function apply(collapsed) {
        const nav = document.querySelector('.navbar');
        if (!nav) return;
        nav.classList.toggle('is-collapsed', !!collapsed);
        const btn = nav.querySelector('.nav-collapse-btn');
        if (btn) {
            btn.classList.toggle('on', !!collapsed);
            btn.setAttribute('aria-expanded', String(!collapsed));
            btn.title = collapsed ? '展开顶栏' : '收起顶栏';
        }
    }
    function init() {
        if (initialized) return;
        const nav = document.querySelector('.navbar');
        if (!nav) return;
        // 幂等：若已存在按钮（极端情况下重复加载），不重复创建
        if (nav.querySelector('.nav-collapse-btn')) { initialized = true; apply(localStorage.getItem(KEY) === '1'); return; }
        const btn = document.createElement('button');
        btn.className = 'nav-collapse-btn';
        btn.type = 'button';
        btn.innerHTML = '<span class="nav-collapse-arrow">▾</span>';
        btn.setAttribute('aria-label', '折叠/展开顶栏');
        btn.addEventListener('click', () => {
            const next = !(document.querySelector('.navbar')?.classList.contains('is-collapsed'));
            try { localStorage.setItem(KEY, next ? '1' : '0'); } catch (e) {}
            apply(next);
        });
        nav.appendChild(btn);
        initialized = true;
        let collapsed = false;
        try { collapsed = localStorage.getItem(KEY) === '1'; } catch (e) {}
        apply(collapsed);
    }
    // 兼容各种加载时机：DOMContentLoaded 可能在脚本解析期间已过
    const run = () => { try { init(); } catch (e) { console.error('navbar collapse init failed', e); } };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', run, { once: true });
    } else {
        run();
    }
})();

// ============ 顶栏滚轮横向滑动 ============
// 鼠标停在顶栏上滚滚轮 → .nav-links 横向滚动（顶栏链接多时不用拖滚动条）。
// 只在链接确实溢出且还能继续滚时拦截；到头/没溢出时把滚轮还给页面竖向滚动。
(function () {
    let initialized = false;
    function init() {
        if (initialized) return;
        const nav = document.querySelector('.navbar');
        const links = nav && nav.querySelector('.nav-links');
        if (!links) return;
        initialized = true;
        nav.addEventListener('wheel', function (e) {
            if (e.ctrlKey || nav.classList.contains('is-collapsed')) return;   // 缩放 / 收起态不管
            if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;               // 触控板原生横向滚动
            const max = links.scrollWidth - links.clientWidth;
            if (max <= 0) return;
            let dy = e.deltaY;
            if (e.deltaMode === 1) dy *= 16;                                  // 行模式
            else if (e.deltaMode === 2) dy *= (links.clientWidth || 300);     // 页模式
            if (!dy) return;
            const next = Math.max(0, Math.min(max, links.scrollLeft + dy));
            if (next === links.scrollLeft) return;                            // 到头：让页面竖向滚
            links.scrollLeft = next;
            e.preventDefault();
        }, { passive: false });
    }
    const run = () => { try { init(); } catch (e) { console.error('navbar wheel init failed', e); } };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', run, { once: true });
    } else {
        run();
    }
})();

// ============ 滚动条宽度变量 --sbw（供 .toc-fixed 的 --bleed 精确贴边） ============
// 背景：CSS 的 100vw 包含竖向滚动条宽度（Windows 约 17px），而容器居中留白是按
// clientWidth（不含滚动条）算的。两者相差一个滚动条宽度 → 侧栏负 margin 贴边时
// 会被推出屏幕十几像素 → 整页出现横向滚动条（表现为页面底部一条几乎占满的滑条）。
// 这里把真实差值写进 --sbw，CSS 里用 calc(100vw - var(--sbw)) 还原 clientWidth。
(function () {
    const root = document.documentElement;
    let last = -1;
    function syncSbw() {
        // innerWidth 含滚动条，clientWidth 不含 → 差值就是滚动条宽度（无滚动条时为 0）
        const sbw = Math.max(0, window.innerWidth - root.clientWidth);
        if (sbw === last) return;      // 只在真的变化时写，避免 ResizeObserver 反复触发
        last = sbw;
        root.style.setProperty('--sbw', sbw + 'px');
    }
    syncSbw();
    window.addEventListener('resize', syncSbw, { passive: true });
    // 滚动条出现/消失不一定触发 resize（内容变长也会），用 ResizeObserver 兜底
    if (window.ResizeObserver) {
        try { new ResizeObserver(syncSbw).observe(root); } catch (e) { /* 老浏览器忽略 */ }
    }
})();


// ============ 顶栏「知识点笔记」下拉：点外部 / Esc 收起 ============
// 用 <details> 原生展开（无需逐页绑事件），但原生不会自动收起，这里统一补上。
// 事件挂在 document 上，DOM 未解析完也能绑定；查询在事件触发时才执行。
// 注意：浏览器在 click 派发之后才 toggle details，所以点 summary 时查询到的仍是
// 旧状态 —— 展开时 open=null（不干预），收起时 contains(target)=true（不干预），
// 两种情况都交给原生默认行为，只有点外部才主动收起。
(function () {
    document.addEventListener('click', e => {
        const open = document.querySelector('.nav-dd[open]');
        if (open && !open.contains(e.target)) open.removeAttribute('open');
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            const open = document.querySelector('.nav-dd[open]');
            if (open) open.removeAttribute('open');
        }
    });
})();
