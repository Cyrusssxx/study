# -*- coding: utf-8 -*-
"""大题专项数据源：从真题套卷 data/zt/*.json 抽出全部大题，生成 data/dati_zt.json。

为什么这么做（2026-11-13）：
  原 data/dati.json 是 89 道王道章节截图题，题目/答案与「真题套卷」页对不上，
  做题记录也用了另一套 dati_* id。用户要求大题专项直接用 zhenti 的真源，
  并把笔记、收藏、不熟/不会与真题页完全打通。

  打通的关键＝**同一道题用同一个 id**：
    zhenti.js buildFlat() → iid = it.qid || (sid + '_zt' + year + '_' + i)
  本脚本按完全相同的公式生成 id；note_alias.json 已把 126 个 iid 全部映射到
  规范键 zt{年}_{卷面题号}，因此笔记写同一个键、收藏/标记写同一个键，
  两页天然双向同步（后端 api() 与 dbPut() 落的是同一个 IndexedDB）。

输出结构刻意保持旧 dati.json 的 subjects[].chapters[].sections[].questions[] 形状，
  让 dati.html 的筛选/排序/导航逻辑几乎不用改；题干与答案由「图片名数组」换成
  「HTML 字符串」，页面里做双格式兼容（数组→旧截图、字符串→真题 HTML）。

DS 算法题（18 道）在 zhenti.js 里走 dakaBigCard() 的打卡表版本，这里在构建期
  用同一套公式预算好 HTML，保证两页显示的题目与答案一致。

用法： python tools/build_dati_zt.py
"""
import io
import json
import os
import re
import glob
import html as _html

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PWA = os.path.join(ROOT, 'pwa')
DATA = os.path.join(PWA, 'data')

SUBJ_NAME = {
    'ds': '数据结构',
    'co': '计算机组成原理',
    'os': '操作系统',
    'cn': '计算机网络',
}
SUBJ_ORDER = ['ds', 'co', 'os', 'cn']

# DS 大题分章（2026-12-01）：算法题（代码设计）单列一章；其余真题按
# zt_bigq_kp.json 的 goto 章号归入教材章，与真题页「知识点跳转」同一口径。
DS_ALG_CH = '算法题（代码设计）'
DS_ALG_SEC_ORDER = ['顺序表', '链表', '栈和队列', '二叉树', '树', '图', '查找', '排序']
# 算法题的节按 goto 章号归并（原来按 card.kaodian，出现「2016-43 排序题却排在顺序表」等错分）
DS_ALG_SEC_BY_CH = {
    '2': '顺序表', '3': '栈和队列', '5': '二叉树',
    '6': '图', '7': '查找', '8': '排序',
}
# 2014-42（OSPF 拓扑→图+链式存储）在 zt_bigq_kp 里被误标成 cn/4.4.4，单点纠正
DS_ZT_CH_FIX = {(2014, 42): '第6章 图'}

# 章/节真源＝各科讲义（notes/*.json）的原始教材分类。
# 旧 dati.json 的章节是早期人工截图分类，抽查大量错分（如 2018-43 I/O 查询题
# 被标成「虚拟存储器」、2022-45 inode 题被标成「同步与互斥」），不再作为分类依据；
# 它只保留 oldIds 用于迁移做题记录。
_NOTES_CH = {}
_NOTES_SEC = {}


def load_notes_index():
    """一次性读四科讲义，建 章号→章名 / 科·节号→节名 索引。"""
    global _NOTES_CH, _NOTES_SEC
    if _NOTES_CH:
        return
    for sid in SUBJ_ORDER:
        notes = read_json('data/notes/%s_notes.json' % sid)
        for c in notes.get('chapters') or []:
            m = re.match(r'^第\s*(\d+)\s*章', c.get('title') or c.get('chapter') or '')
            if not m:
                continue
            _NOTES_CH[(sid, m.group(1))] = (c.get('title') or c['chapter']).strip()
            for s in c.get('sections') or []:
                sm = re.match(r'^(\d+\.\d+)\s+', s.get('section') or '')
                if sm:
                    _NOTES_SEC[(sid, sm.group(1))] = s['section'].strip()


def classify(sid, y, num, variant, kp):
    """按真题页「知识点跳转」的 goto（精确到小节）分章分节。

    返回 (章名, 节名)；goto 缺失时回退「真题综合（未分章）」，
    保证任何一年新增大题都不会静默丢失分类。
    """
    load_notes_index()
    node = (kp.get(str(y)) or {}).get(str(num)) or {}
    goto = node.get('goto') or ''
    if node.get('sub') and node['sub'] != sid and (y, num) not in DS_ZT_CH_FIX:
        goto = ''          # 跨科误标（如 2014-42 曾标到 cn/4.4.4）不当分类依据
    if sid == 'ds' and (y, num) in DS_ZT_CH_FIX:
        ch = DS_ZT_CH_FIX[(y, num)]
        parts = goto.split('.')
        sec = _NOTES_SEC.get(('ds', '.'.join(parts[:2])), '6.4 图的应用')
        return ch, sec
    if not goto:
        return '真题综合（未分章）', '第 %d 题' % num
    parts = goto.split('.')
    ch_no = parts[0]
    ch = _NOTES_CH.get((sid, ch_no), '真题综合（未分章）')
    if ch == '真题综合（未分章）':
        return ch, '第 %d 题' % num
    if sid == 'ds' and variant == 'daka':
        # 用户要求算法题单列一章；节按 goto 章号归并到数据结构类型
        return DS_ALG_CH, DS_ALG_SEC_BY_CH.get(ch_no, '算法题')
    sec = _NOTES_SEC.get((sid, '.'.join(parts[:2])), '第 %d 题' % num)
    return ch, sec


def read_json(rel):
    with io.open(os.path.join(PWA, rel), 'r', encoding='utf-8') as f:
        return json.load(f)


def esc(s):
    """与 zhenti.js 的 esc() 一致（' 用 &#39;）。"""
    return (str(s if s is not None else '')
            .replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
            .replace('"', '&quot;').replace("'", '&#39;'))


def fmt_formula(raw):
    """common.js fmtFormula()：LaTeX 风格 _{} ^{} / X_0 转 sub/sup，代码块内不误转。"""
    if not raw:
        return ''
    blocks = []

    def keep_pre(m):
        blocks.append(m.group(0))
        return '\x00B%d\x00' % (len(blocks) - 1)

    s = re.sub(r'<pre[\s\S]*?</pre>', keep_pre, raw)
    s = re.sub(r'_\{([^{}]+)\}', r'<sub>\1</sub>', s)
    s = re.sub(r'\^\{([^{}]+)\}', r'<sup>\1</sup>', s)
    s = re.sub(r'([A-Za-z0-9₀₁₂₃₄₅₆₇₈₉]|\))_([A-Za-z0-9])(?!\w)', r'\1<sub>\2</sub>', s)
    for i, b in enumerate(blocks):
        s = s.replace('\x00B%d\x00' % i, b)
    return s


def fmt_content(raw):
    """common.js fmtContent() 的等价实现（打卡表题干：纯文本 + <pre> 代码块）。

    必须与前端逐字等价，否则「大题专项」显示的题干会与「真题套卷」不一致 ——
    这正是用户要求合并两页数据的原因，不能只搬数据不搬排版口径。
    """
    if not raw:
        return ''
    s = fmt_formula(raw)
    blocks = []

    def keep_pre(m):
        blocks.append(m.group(0))
        return '\x00B%d\x00' % (len(blocks) - 1)

    s = re.sub(r'\n*<pre[\s\S]*?</pre>\n*', keep_pre, s)
    s = re.sub(r'\n+', '<br>', s)

    # I. II. III. IV. V. 陈述挤在一行时自动分行（HTML 标签原样保留、段首不加、
    # 前面已是 <br> 不重复插）——与 common.js fmtContent 的 replacer 一一对应。
    def split_items(m):
        tag, num, off = m.group(0), m.group(1), m.start()
        if not num or off == 0:
            return tag
        prev = s[max(0, off - 6):off].lower()
        if prev.endswith('<br>') or prev.endswith('<br/>'):
            return tag
        return '<br>' + tag
    s = re.sub(r'<[^>]*>|(I{1,3}|IV|V)\.', split_items, s)
    for i, b in enumerate(blocks):
        s = s.replace('\x00B%d\x00' % i, b)
    return s


def fig_wrap(arr, label):
    """zhenti.js figWrapHtml()：打卡表教材原图区块。"""
    if not arr:
        return ''
    imgs = ''.join('<img src="data/daka_figs/%s" loading="lazy" alt="教材原图">' % esc(n)
                   for n in arr)
    return ('<div class="code-figs zt-daka-figs">'
            '<div class="code-figs-label">📷 %s</div>%s</div>' % (esc(label), imgs))


def sol_html(q):
    """zhenti.js solHtml()：讲义多解法（思路 / 代码 / 复杂度）。"""
    s = (q.get('solutions') or {})
    lst = s.get('list') or []
    if not lst:
        b = q.get('brute')
        if not b:
            return ''
        return ('<div class="code-brute">'
                '<div class="code-brute-head">💪 %s <span class="sol-tag-fb">自生成</span></div>'
                '<div class="sol-sec">基本设计思想</div><div class="sol-text">%s</div>'
                '<div class="sol-sec">代码</div><pre class="code-block">%s</pre></div>'
                % (esc(b.get('method') or '暴力解'), b.get('idea') or '', esc(b.get('code') or '')))
    table = ''
    rows = s.get('score_rows') or []
    if rows:
        tr = ''.join('<tr><td>%s</td><td>%s</td><td class="sol-score-num">%s</td></tr>'
                     % (esc(r.get('approach')), esc(r.get('method')), esc(r.get('score')))
                     for r in rows)
        table = ('<table class="sol-score"><tr><th>做题思路</th><th>方法</th>'
                 '<th>预计得分</th></tr>%s</table>' % tr)
    folds = []
    for i, x in enumerate(lst):
        head = esc(x.get('tag') or ('解法' + str(i + 1)))
        if x.get('kind'):
            head += ' · ' + esc(x['kind'])
        if x.get('name'):
            head += ' · ' + esc(x['name'])
        body = ''
        for key, title, cls in [('analysis', '解析', 'sol-text'),
                                ('thought', '基本设计思想', 'sol-text')]:
            if x.get(key):
                body += '<div class="sol-sec">%s</div><div class="%s">%s</div>' % (title, cls, esc(x[key]))
        if x.get('code'):
            body += '<div class="sol-sec">代码</div><pre class="code-block">%s</pre>' % esc(x['code'])
        if x.get('complexity'):
            body += '<div class="sol-cx">%s</div>' % esc(x['complexity'])
        if x.get('note'):
            body += '<div class="sol-note">%s</div>' % esc(x['note'])
        folds.append('<details class="sol-fold"%s><summary class="sol-head">%s</summary>'
                     '<div class="sol-item">%s</div></details>'
                     % (' open' if i == 0 else '', head, body))
    return ('<div class="sol-wrap"><div class="sol-source">📘 %s</div>%s%s</div>'
            % (esc(s.get('source') or ''), table, ''.join(folds)))


def daka_answer(card, lecture):
    """zhenti.js dakaAnswerHtml()：讲义解析 + 解答原图。"""
    out = ''
    if lecture and (lecture.get('solutions') or {}).get('list'):
        analysis = (lecture.get('analysis') or '').replace('易错点：', '\n易错点：')
        out += '<div class="daka-analysis">%s</div>' % esc(analysis)
        out += sol_html(lecture)
    out += fig_wrap((card.get('figs') or {}).get('answer'), '解答原图')
    return out or '<div class="explanation-empty">该题暂无解答内容</div>'


# 题面 HTML 不得内嵌 <style>（复制题面会把 CSS 文本一并抄走）；
# 专属排版规则已统一迁到 pwa/css/style.css，这里只做剥离兜底。
STYLE_BLOCK_RE = re.compile(r'(?s)<style>.*?</style>')


def strip_style(h):
    return STYLE_BLOCK_RE.sub('', h).strip() if '<style>' in h else h


def build():
    alias = read_json('data/note_alias.json')
    old = read_json('data/dati.json')
    daka = read_json('data/ds_daka.json')
    code = read_json('data/ds_code.json')
    extra = read_json('data/ds_code_extra.json')
    bigq_kp = read_json('data/zt_bigq_kp.json')   # 大题知识点→教材章号（DS 分章依据）

    # 重建只更新「章/节归属」，题目对象一律继承旧产物：
    #   - 手工补的 explainHtml（co_zt2024_44 的 3 张题目图解）不在上游 zt 数据里；
    #   - 2026 三道大题的题干/解析、旧卷中文之间 <br/> 的清理都是产物上的直接修正，
    #     重跑上游 build_zt.py 会被冲掉，这里必须整对象继承，不能只继承 explainHtml。
    prev_items = {}
    if os.path.exists(os.path.join(DATA, 'dati_zt.json')):
        for s in (read_json('data/dati_zt.json').get('subjects') or []):
            for ch in (s.get('chapters') or []):
                for sec in (ch.get('sections') or []):
                    for q in (sec.get('questions') or []):
                        prev_items[q['id']] = q

    # 旧 dati_* → 规范键：只用于迁移做题记录，不再作为章节分类依据
    # （旧截图分类经抽查大量错分，真正的原始教材分类在 notes/*.json + zt_bigq_kp.goto）
    spec2old = {}
    for k, v in alias.items():
        if k.startswith('dati_') and v:
            spec2old.setdefault(v, []).append(k)

    # 打卡表替换源（与 zhenti.js loadDaka() 同口径）
    by_real = {}
    for c in daka.get('questions') or []:
        m = re.match(r'^(\d{4})年408真题第(\d+)题', c.get('real') or '')
        if m:
            by_real[m.group(1) + '|' + m.group(2)] = c
    by_source = {}
    for q in (code.get('questions') or []) + (extra.get('questions') or []):
        if q.get('source'):
            by_source[q['source']] = q

    idx = read_json('data/zt/index.json')
    years = sorted(idx['years'], reverse=True)   # 二轮刷题：最新年份优先

    # spec → zhenti iid（用于把旧 dati_* 记录迁到新 id）
    spec2iid = {}
    items = []
    for y in years:
        with io.open(os.path.join(DATA, 'zt', 'zt_%d.json' % y), 'r', encoding='utf-8') as f:
            paper = json.load(f)
        for it in paper['items']:
            if it.get('t') == 1:
                continue
            sid = it['sid']
            num = it['i']
            iid = it.get('qid') or (sid + '_zt' + str(y) + '_' + str(num))
            spec = alias.get(iid)
            if not spec:
                raise RuntimeError('note_alias 缺 %s（笔记会与真题页不同步）' % iid)
            spec2iid[spec] = iid

            card = by_real.get(str(y) + '|' + str(num))
            lecture = by_source.get(card.get('source')) if card else None
            if card and lecture:
                q_html = fmt_content(card.get('content') or '') + fig_wrap(
                    (card.get('figs') or {}).get('content'), '题目原图')
                a_html = daka_answer(card, lecture)
                variant = 'daka'
            else:
                q_html = strip_style(it.get('q') or '')
                a_html = strip_style(it.get('an') or '')
                variant = 'zt'

            old_ids = spec2old.get(spec, [])
            ch_name, sec_name = classify(sid, y, num, variant, bigq_kp)

            svgs = sorted(set(re.findall(r'data-svg="([^"]+)"', q_html + a_html)))
            item = {
                'iid': iid, 'spec': spec, 'sid': sid, 'year': y, 'num': num,
                'score': it.get('s'), 'variant': variant,
                'q': q_html, 'a': a_html, 'svgs': svgs,
                'old_ids': old_ids, 'ch': ch_name, 'sec': sec_name,
            }
            items.append(item)

    if len(items) != sum(idx['counts'].values()) - 40 * len(years):
        # 只作提示：每年 40 道选择题是固定口径
        pass

    legacy = {}
    for it in items:
        for oid in it['old_ids']:
            legacy[oid] = it['iid']

    # 组织成旧 dati.json 的形状：科目 → 章 → 节 → 题
    # 章顺序沿用旧 dati.json（用户熟悉的章节顺序），未匹配的题统一进「真题综合」。
    subjects = []
    for key in SUBJ_ORDER:
        load_notes_index()
        ch_order = [name for (sid, no), name in sorted(
            _NOTES_CH.items(), key=lambda kv: (kv[0][0], int(kv[0][1]))) if sid == key]
        if key == 'ds':
            ch_order = [DS_ALG_CH] + ch_order
        ch_order.append('真题综合（未分章）')
        ch_map = {}
        for it in [x for x in items if x['sid'] == key]:
            ch_map.setdefault(it['ch'], {}).setdefault(it['sec'], []).append(it)
        ordered = [c for c in ch_order if c in ch_map]
        ordered += [c for c in ch_map if c not in ch_order]
        chapters = []
        for ch_name in ordered:
            sections = []
            for sec_name, qs in ch_map[ch_name].items():
                qs.sort(key=lambda x: (-x['year'], x['num']))
                questions = []
                for x in qs:
                    if x['iid'] in prev_items:
                        # 整对象继承：题干/答案/解析/图解/标记全部保留，只换章节归属
                        qout = dict(prev_items[x['iid']])
                    else:
                        qout = {
                            'id': x['iid'],
                            'num': x['num'],
                            'year': x['year'],
                            'real': True,
                            'sid': x['sid'],
                            'score': x['score'],
                            'variant': x['variant'],
                            'label': '%02d-%d' % (x['year'] % 100, x['num']),
                            'q': x['q'],
                            'a': x['a'],
                            'svgs': x['svgs'],
                            'oldIds': x['old_ids'],
                        }
                        if x.get('explainHtml'):
                            qout['explainHtml'] = x['explainHtml']
                    questions.append(qout)
                sections.append({'name': sec_name, 'questions': questions})
            if key == 'ds' and ch_name == DS_ALG_CH:
                sections.sort(key=lambda s: DS_ALG_SEC_ORDER.index(s['name'])
                              if s['name'] in DS_ALG_SEC_ORDER else 99)
            else:
                sections.sort(key=lambda s: s['name'])
            chapters.append({'name': ch_name, 'sections': sections})
        subjects.append({'key': key, 'name': SUBJ_NAME[key], 'chapters': chapters})

    out = {
        'source': 'data/zt/zt_YYYY.json（与真题套卷页同源）',
        'years': years,
        'total': len(items),
        'legacy': legacy,          # 旧 dati_* id → zhenti iid，用于一次性迁移已练/收藏/标记
        'subjects': subjects,
    }
    path = os.path.join(DATA, 'dati_zt.json')
    with io.open(path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('写出 %s：%d 题 / %d 科 / %d 个旧 id 迁移项 / %.2f MB'
          % (path, len(items), len(subjects), len(legacy),
             os.path.getsize(path) / 1048576.0))
    for s in subjects:
        n = sum(len(sec['questions']) for c in s['chapters'] for sec in c['sections'])
        print('  %-3s %-8s %2d 题 / %d 章' % (s['key'], s['name'], n, len(s['chapters'])))


if __name__ == '__main__':
    build()
