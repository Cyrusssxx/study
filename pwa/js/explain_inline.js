/* 题目图解分页共享模块（dati.html / zhenti.html 共用）
 * 图解 HTML 内联在 JS 里（网络优先），不写回题目数据：
 *   - dati_zt.json 走 LAZY 缓存优先，曾导致刷新看不到新图解；
 *   - q.a / it.an 必须与真题卷同源，不能塞补充内容。
 * 选择状态按 qid 存 localStorage，默认图片页（刷新即见）。 */
(function () {
    'use strict';

    const FIG_HTML = {
        ds_zt2026_42: `
        <figure class="dati-explain-fig"><figcaption>图 1 · 出栈序列判定与卡特兰递推：模拟栈对照、312 模式、首项计数</figcaption><img class="fig-img" src="data/zt_svg/zt_2026_42_explain_1.svg" alt="图 1 · 两个序列的 push/pop 时间线对照、312 模式判据与卡特兰递推" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>`,
        os_zt2026_45: `
        <figure class="dati-explain-fig"><figcaption>图 1 · 优先级 + 时间片混合调度甘特图：七段调度与中断/调度次数</figcaption><img class="fig-img" src="data/zt_svg/zt_2026_45_explain_1.svg" alt="图 1 · 混合调度甘特图、首次调度时刻、参数变化结论与抢占时点" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>`,
        os_zt2026_46: `
        <figure class="dati-explain-fig"><figcaption>图 1 · inode 定位与访盘：三步计算与删除目录的元数据操作</figcaption><img class="fig-img" src="data/zt_svg/zt_2026_46_explain_1.svg" alt="图 1 · inode 号转盘块号、偏移转访盘次数、文件上限与删除目录六步" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>`,
        co_zt2026_43: `
        <figure class="dati-explain-fig"><figcaption>图 1 · 指令字段与编码冲突：宽度、op 编码、R 型译码、y=16x−5 四条指令填码</figcaption><img class="fig-img" src="data/zt_svg/zt_2026_43_explain_1.svg" alt="图 1 · 主存/寄存器宽度、op1/op2/op3 能否同码、R 型指令译码与四条指令逐字段填码" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>`,
        co_zt2026_44: `
        <figure class="dati-explain-fig"><figcaption>图 1 · 控制信号取值与 ExtOp 位数：取指周期、左移执行周期、ExtOp 能否同 M 型</figcaption><img class="fig-img" src="data/zt_svg/zt_2026_44_explain_1.svg" alt="图 1 · 多路选择器、ExtOp 至少两位、取指与左移周期控制信号取值、ExtOp 同 M 型的理由" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>`,
        cn_zt2026_47: `
        <figure class="dati-explain-fig"><figcaption>图 1 · TCP 连接、窗口与时序：四问结论与 0→20ms 时间轴</figcaption><img class="fig-img" src="data/zt_svg/zt_2026_47_explain_1.svg" alt="图 1 · 三次握手确认号、cwnd 与发送窗口、四次挥手末段字段、0 到 20ms 数据发送时序" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>`,
        co_ztmock1019_43: `
        <figure class="dati-explain-fig"><figcaption>图 1 · 一页看懂：查询 / 中断 / DMA 三问的时间账与结论</figcaption><img class="fig-img" src="data/zt_svg/zt_mock1019_43_explain_1.svg" alt="图 1 · 查询、中断、DMA 三问的时间账：基准换算、区间夹逼、周期对比与最小块长" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>`,
        co_zt2024_44: `
        <figure class="dati-explain-fig"><figcaption>图 1 · 执行全景：四条指令各在干嘛、寄存器分工、三个易混概念</figcaption><img class="fig-img" src="data/zt_svg/zt_2024_44_explain_1.svg?v=2" alt="图 1 · 执行全景：四条指令各在干嘛、寄存器分工、三个易混概念" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>
        <figure class="dati-explain-fig"><figcaption>图 2 · 数值推演：从 i=5 到地址 / 小端机器数 / sum / 页号 / 跨页</figcaption><img class="fig-img" src="data/zt_svg/zt_2024_44_explain_2.svg?v=2" alt="图 2 · 数值推演：从 i=5 到地址 / 小端机器数 / sum / 页号 / 跨页" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>
        <figure class="dati-explain-fig"><figcaption>图 3 · 机器码：32 位字段拼接、funct3=010 陷阱、short 变体</figcaption><img class="fig-img" src="data/zt_svg/zt_2024_44_explain_3.svg?v=2" alt="图 3 · 机器码：32 位字段拼接、funct3=010 陷阱、short 变体" loading="lazy" style="display:block;max-width:100%;border:1px solid var(--border);border-radius:6px;cursor:zoom-in"></figure>`
    };

    function tabOf(qid) {
        try { return localStorage.getItem('explainTab_' + qid) === 'text' ? 'text' : 'fig'; }
        catch (e) { return 'fig'; }
    }

    // 返回「切换条 + 文字页 + 图片页」完整 HTML；bodyHtml 是原解析正文。
    function tabsHtml(qid, bodyHtml) {
        const figs = FIG_HTML[qid];
        if (!figs) return bodyHtml;
        const onText = tabOf(qid) === 'text';
        const id = ` data-explain-id="${qid}"`;
        return `<div class="explain-switch" role="tablist" aria-label="解析切换"${id}>
                <button type="button" class="explain-switch-btn${onText ? ' active' : ''}"${id} data-explain-tab="text" aria-selected="${onText}" onclick="switchExplainPane('${qid}','text')">文字解析</button>
                <button type="button" class="explain-switch-btn${onText ? '' : ' active'}"${id} data-explain-tab="fig" aria-selected="${!onText}" onclick="switchExplainPane('${qid}','fig')">图片解析</button>
            </div>
            <div class="explanation-body explain-pane"${id} data-explain-pane="text"${onText ? '' : ' hidden'}>${bodyHtml}</div>
            <div class="explain-figs explain-pane"${id} data-explain-pane="fig"${onText ? ' hidden' : ''}>${figs}</div>`;
    }

    // 两页共用一个入口；用 data-explain-id 限定范围，避免同屏多题互相影响。
    function switchPane(qid, tab) {
        if (tab !== 'text' && tab !== 'fig') return;
        const all = document.querySelectorAll('[data-explain-id="' + qid + '"]');
        all.forEach(el => {
            if (el.classList.contains('explain-switch-btn')) {
                const on = el.dataset.explainTab === tab;
                el.classList.toggle('active', on);
                el.setAttribute('aria-selected', on ? 'true' : 'false');
            } else if (el.dataset.explainPane) {
                el.hidden = el.dataset.explainPane !== tab;
            }
        });
        try { localStorage.setItem('explainTab_' + qid, tab); } catch (e) { }
    }

    window.EXPLAIN_FIGS = FIG_HTML;
    window.explainTabsHtml = tabsHtml;
    window.switchExplainPane = switchPane;
})();
