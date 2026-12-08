# -*- coding: utf-8 -*-
"""把 408os.cn 同步的 846 道真题构建为项目数据 pwa/data/zt/zt_YYYY.json。

用法：python tools/build_zt.py
输入：_zt_source/{meta,questions,answers,analysis}/（由 tools/sync_zt_source.py 同步）
      tools/zt_qid_map.json（交互 id 的题库映射表：与刷题页收藏/错题互通）
输出：pwa/data/zt/zt_YYYY.json（每年一个，indent=1、LF、无尾换行）
      pwa/data/zt/index.json（年份 + 题数 + 交互 id 列表）
      pwa/data/zt_svg/*.svg（题图外置，题干留 .zt-svgholder 占位）

字段：i=题号 t=类型(1单选/2大题/3综合) s=分值 a=答案字母 sid=科目
      q=题干HTML（清洗） o=选项HTML数组 an=解析HTML qid=题库映射id或null
"""
import io
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '_zt_source')
DST = os.path.join(ROOT, 'pwa', 'data', 'zt')
SVGDIR = os.path.join(ROOT, 'pwa', 'data', 'zt_svg')
QID_MAP = os.path.join(ROOT, 'tools', 'zt_qid_map.json')
YEARS = list(range(2009, 2027))

WATERMARK = re.compile(r'<pattern[^>]*watermark-pattern.*?</pattern>', re.S)
SVG_RE = re.compile(r'<svg[\s\S]*?</svg>', re.I)
_svg_n = [0]

# 408os.cn 的 highlight.js 输出：每个代码行被 <span style="display:flex"> 包一层，
# 行尾还带 \n。在 <pre> 的 white-space:pre 下，flex 容器是块级、内部 \n 又换一次行，
# 于是每行代码后面跟一个空行（行距翻倍）；<pre> 的内联浅灰底 + token 的内联深色字
# 还会盖掉站点深色主题。清洗时只剥样式标签，代码文本一字不改，配色交回 CSS。
FLEX_ROW = re.compile(r'<span style="display:flex"><span>([\s\S]*?)</span></span>', re.I)
COLOR_SPAN = re.compile(r'<span style="color:[^"]*"[^>]*>([\s\S]*?)</span>', re.I)
# 清洗范围必须限于 <pre> 内部：题干 SVG 里 drawio 用 <span style="color:transparent">
# 藏 mxGraphModel 数据，全局替换会把它变成可见文本印在图上。
PRE_BLOCK = re.compile(r'<pre\b[^>]*>([\s\S]*?)</pre>', re.I)

# 源 meta 的分值录入错误，按卷面人工修正（写在构建期，保证重跑不被覆盖）：
#   2026 三道大题源记 10，卷面为 7/8/9；
#   2021 第 42 题源记 6，卷面为 8 分（41~47 = 15/8/15/8/7/8/9，合计 70，全卷 150）。
SCORE_FIX = {(2021, 42): 8, (2026, 45): 7, (2026, 46): 8, (2026, 47): 9}

# 源站题目/解析里少数配图仍以 <img> 指向 408os.cn 静态资源（相对路径或绝对 URL），
# PWA 里必然 404 / 离线不可用。资源已由 tools/sync_zt_imgs.py 下载到 data/zt_img/，
# 构建期把 src 改写到本地；映射键取源 URL 的年份/文件名后缀，避免污染源缓存。
IMG_MAP = {
    '2012/2012_4.drawio.svg': 'zt_2012_4.svg',
    '2012/2012_27.drawio.svg': 'zt_2012_27.svg',
    '2012/2012_29.drawio.svg': 'zt_2012_29.svg',
    '2012/2012_44.drawio.svg': 'zt_2012_44.svg',
    '2015/6.drawio.svg': 'zt_2015_6.svg',
    '2016/2016_4.drawio.svg': 'zt_2016_4.svg',
    '2016/6.drawio.svg': 'zt_2016_6.svg',
    '2018/6.drawio.svg': 'zt_2018_6.svg',
    '2020/2020_41.drawio.svg': 'zt_2020_41.svg',
    '2023/2023_19_ans.jpg': 'zt_2023_19.jpg',
    '2024-4-q.png': 'zt_2024_4.png',
    '2025/2025_3_sol.png': 'zt_2025_3.png',
    '2025/2025_20_raw.png': 'zt_2025_20.png',
}

# 源站答案页若只写「正确答案：X」，它属于 meta.answer 的重复；更糟的是 2026 卷
# 有 5 题答案页字母与 meta / 解析不一致（解析支持 meta），写进 ans 会在页面上
# 同时显示两个答案。此类短答案页一律不落 ans 字段。
ANS_PAGE_LETTER = re.compile(r'^正确答案[：:]\s*[A-D](?:\s*[、,，]\s*[A-D])*\s*$')

# 大题科目关键词分类（含题号先验：41-42 DS / 43-44 CO / 45-46 OS / 47 CN）
KW = {
    'cn': ['TCP', 'UDP', 'IP', '路由', '协议', '以太网', '子网', 'DNS', 'HTTP', '交换机',
           'MAC', '帧', '带宽', '信道', '报文', '窗口', '拥塞', 'ARP', 'DHCP', 'FTP', 'SMTP',
           '网络层', '传输层', '应用层', '链路', 'OSPF', 'CSMA', 'NAT', '域名', '自治系统'],
    'os': ['进程', '线程', '页面', '缺页', '文件', '目录', '调度', '信号量', '互斥', '死锁', '系统调用',
           '虚拟存储器', '页表', '分页', '缓冲区', '磁盘', '簇', '索引节点', '管道', '用户态', '内核',
           '操作系统', '时间片', '置换', '作业', '内核态', '页框', '工作集', '启动盘', '引导', '扇区',
           '磁道', '柱面', '文件系统', '生产者', '消费者', '哲学家'],
    'co': ['指令', '寄存器', 'Cache', 'CPU', '主存', '总线', '流水线', '通道', 'DMA',
           '浮点', '补码', '微指令', '数据通路', '寻址', '操作码', '标志', '存储字',
           '机器数', 'CPI', '译码', '控制器', 'ALU', '时钟周期', '指令集', '汇编',
           '字节编址', '字编址', '存储器', '外设', 'I/O', 'RAID', '虚拟地址', '物理地址',
           '页目录', 'TLB', 'Cache行', '命中率', '总线'],
    'ds': ['二叉树', '树', '图', '顶点', '边', '邻接', '排序', '查找', '散列', '哈希', '栈', '队列',
           '链表', '算法', '复杂度', '结点', '叶子', '遍历', 'B树', '生成树', '最短路径',
           '拓扑', '关键路径', '归并', '堆', '哈夫曼', '先序', '中序', '后序', '查找概率'],
}
PRIOR = {41: 'ds', 42: 'ds', 43: 'co', 44: 'co', 45: 'os', 46: 'os', 47: 'cn'}
# 人工修正（关键词误判的个案）
FIXES = {
    (2014, 45): 'co',   # 承接 44 的计算机 M（页式虚拟存储+Cache 综合）
    (2016, 43): 'ds',   # 集合划分算法（|n1-n2|最小 |S1-S2|最大）
    (2017, 45): 'co',   # 承接 43/44（二级分页虚拟存储）
}


def classify_text(text, idx):
    scores = {k: 0.0 for k in KW}
    for subj, kws in KW.items():
        for kw in kws:
            if kw in text:
                scores[subj] += 1
    if idx in PRIOR:
        scores[PRIOR[idx]] += 2
    return max(scores, key=lambda k: scores[k])


def choice_subject(year, idx):
    if year == 2009:
        d_end = 10
    else:
        d_end = 11
    if idx <= d_end:
        return 'ds'
    if idx <= 22:
        return 'co'
    if idx <= 32:
        return 'os'
    return 'cn'


def subject_of(year, idx, qid, plain_text):
    if qid:
        return qid.split('_')[0]
    if idx <= 40:
        return choice_subject(year, idx)
    if (year, idx) in FIXES:
        return FIXES[(year, idx)]
    return classify_text(plain_text, idx)


def extract_svgs(text, tag, out_files):
    """把内联 SVG（含嵌套）抽取为独立文件，返回替换后的文本。"""
    lower = text.lower()
    if '<svg' not in lower:
        return text
    res = []
    seq = 0
    i = 0
    n = len(text)
    while True:
        start = lower.find('<svg', i)
        if start < 0:
            break
        # 配对扫描（处理嵌套）
        depth = 0
        j = start
        end = -1
        while j < n:
            no = lower.find('<svg', j)
            nc = lower.find('</svg>', j)
            if nc < 0:
                break
            if 0 <= no < nc:
                depth += 1
                j = no + 4
            else:
                depth -= 1
                j = nc + 6
                if depth == 0:
                    end = j
                    break
        if end < 0:
            i = start + 4
            continue
        seq += 1
        name = 'zt_%s_%d' % (tag, seq)
        with io.open(os.path.join(SVGDIR, name + '.svg'), 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(text[start:end])
        out_files.append(name)
        res.append(text[i:start])
        # KaTeX 的 \left[ / \right] 等可拉伸定界符是**内联 SVG**：宽高用 em、
        # viewbox 小写（源站特征）。它必须留在 <span style="width:.667em;height:6em">
        # 里参与行盒排版；若和题图一样外置成块级 div（.zt-svgholder 是 flex +
        # min-height:56px，注入后又包 .zt-svg-wrap 的 display:block/height:auto），
        # 会把矩阵撑散、括号跑到正文里 —— 2015-42 答案的 A / A² 就是这种现象。
        head = text[start:text.find('>', start) + 1]
        inline = ('viewbox=' in head.lower()
                  and re.search(r'(?:width|height)="[^"]*em"', head, re.I))
        if inline:
            res.append('<span class="zt-svgholder zt-svg-inline" data-svg="%s"></span>' % name)
        else:
            res.append('<div class="zt-svgholder" data-svg="%s"></div>' % name)
        i = end
    res.append(text[i:])
    return ''.join(res)


def read(p):
    try:
        return io.open(p, encoding='utf-8').read()
    except Exception:
        return ''


def clean_code_layout(body):
    """还原代码块排版：只在 <pre> 内剥 flex 行包裹 / token 内联色 / pre 内联样式。"""
    def _clean(m):
        head = re.sub(r'<pre\b[^>]*>', '<pre>', m.group(0)[:m.group(0).find('>') + 1], flags=re.I)
        inner = FLEX_ROW.sub(lambda x: x.group(1), m.group(1))   # 保留行尾 \n：消除双倍行距
        for _ in range(3):                                        # token span 可能嵌套，替换到稳定
            new = COLOR_SPAN.sub(r'\1', inner)
            if new == inner:
                break
            inner = new
        return head + inner + '</pre>'
    return PRE_BLOCK.sub(_clean, body)


def rewrite_img_src(body):
    """把源站外链配图改写到本地 data/zt_img/（离线可用）。"""
    def _r(m):
        src = m.group(1)
        for key, local in IMG_MAP.items():
            if key in src:
                return m.group(0).replace(src, 'data/zt_img/' + local)
        return m.group(0)
    return re.sub(r'\bsrc="([^"]+)"', _r, body)


def balance_div(body):
    """源站把整个 drawio 页面塞进 svg-container 时，尾部会多出若干 </div>。

    多余的闭合标签会提前关掉题卡容器，把选项/按钮挤出卡片。只在闭合数大于开启数时，
    从**末尾**连续闭合块里删掉多余项，不动中间结构。
    """
    opens = len(re.findall(r'<div\b', body, re.I))
    closes = len(re.findall(r'</div>', body, re.I))
    extra = closes - opens
    if extra <= 0:
        return body
    m = re.search(r'((?:\s*</div>\s*)+)$', body, re.I)
    if not m:
        return body
    parts = re.findall(r'</div>|\s+', m.group(1), re.I)
    kept, dropped = [], 0
    for tok in reversed(parts):
        if re.match(r'</div>', tok, re.I) and dropped < extra:
            dropped += 1
            continue
        kept.append(tok)
    return body[:m.start(1)] + ''.join(reversed(kept))


def clean_html(body):
    """清洗题干/解析 HTML（含安全过滤：去 script/iframe/事件属性）。"""
    body = body.replace('<!DOCTYPE html>', '')
    body = re.sub(r'<!DOCTYPE[^>]*>', '', body)
    body = re.sub(r"content='[^']*'", '', body)          # drawio mxfile 数据
    body = re.sub(r'<link[^>]*>', '', body)
    body = re.sub(r'<meta[^>]*>', '', body)
    body = re.sub(r'<title>.*?</title>', '', body, flags=re.S)
    body = re.sub(r'</?(html|head|body)[^>]*>', '', body)
    # 安全过滤（第三方来源内容 innerHTML 注入前清洗）
    body = re.sub(r'<script[\s\S]*?</script>', '', body, flags=re.I)
    body = re.sub(r'<iframe[\s\S]*?</iframe>', '', body, flags=re.I)
    body = re.sub(r'\son\w+\s*=\s*"[^"]*"', '', body, flags=re.I)
    body = re.sub(r"\son\w+\s*=\s*'[^']*'", '', body, flags=re.I)
    body = re.sub(r'(href|src)\s*=\s*"javascript:[^"]*"', '', body, flags=re.I)
    body = re.sub(r"(href|src)\s*=\s*'javascript:[^']*'", '', body, flags=re.I)
    # 引用的水印 pattern 清理（defs 里的 watermark-pattern + 使用处保留）
    body = WATERMARK.sub('', body)
    # 源站部分题图容器写了 width:120%（如 2015-43 的 CPU 结构图），会顶破题目卡片右边界。
    # 只把 >100% 的收敛到 100%；50% / 80% 等合理缩放原样保留。
    def _cap_width(m):
        v = float(m.group(1))
        return 'width:%s%%' % ('100' if v > 100 else m.group(1))
    body = re.sub(r'width:\s*(\d+(?:\.\d+)?)%', _cap_width, body)
    body = body.strip()
    body = clean_code_layout(body)
    return rewrite_img_src(body).strip()


def extract_content(html):
    """从整页 HTML 提取 <div class="content"> 的内部。"""
    i = html.find('<div class="content">')
    if i < 0:
        return ''
    start = i + len('<div class="content">')
    # 到 </body>
    j = html.find('</body>', start)
    inner = html[start:j if j > 0 else len(html)]
    # 去尾部多余的 </div>（content 的闭合）与其后空白。
    # 注意：源站个别页（2009-4）压根没写 content 的闭合，末尾那个 </div> 是
    # 最后一个选项的 —— 无条件剥离会把 D 选项变成未闭合块、正则漏拆。
    inner = inner.strip()
    if inner.endswith('</div>'):
        opens = len(re.findall(r'<div\b', inner, re.I))
        closes = len(re.findall(r'</div>', inner, re.I))
        if closes > opens:
            inner = inner[:-len('</div>')]
    return inner.strip()


# 2026-2 的四个选项把 <pre><code> 代码块缩进换行后放进 opt-content，
# 旧正则要求标签紧邻无空白 → 四个选项全部漏拆、题干变成一整段、无法作答。
OPT_RE = re.compile(
    r'<div class="option">\s*<span class="opt-label">\s*([A-D])[.、]?\s*</span>\s*'
    r'<span class="opt-content">([\s\S]*?)</span>\s*</div>', re.S)


def parse_options(content):
    """拆出选项，并按匹配区间从题干移除（不用重建字符串 replace，兼容缩进/代码块）。"""
    matches = list(OPT_RE.finditer(content))
    if not matches:
        return content, []
    pieces, last = [], 0
    for m in matches:
        pieces.append(content[last:m.start()])
        last = m.end()
    pieces.append(content[last:])
    return ''.join(pieces).strip(), [clean_html(m.group(2)) for m in matches]


def strip_answer_page(html):
    """答案页 -> 纯文本（如「正确答案：D」）。"""
    c = extract_content(html)
    c = re.sub(r'<br\s*/?>', '\n', c)
    c = re.sub(r'<[^>]+>', '', c)
    return c.strip()


def load_qid_map():
    """从 tools/zt_qid_map.json 加载 {year: {idx: qid}}（交互 id 映射）。"""
    m = {}
    p = QID_MAP
    if os.path.exists(p):
        raw = json.load(io.open(p, encoding='utf-8'))
        for k, v in raw.items():
            y, i = k.split('|')
            m.setdefault(int(y), {})[int(i)] = v
    return m


def main():
    os.makedirs(DST, exist_ok=True)
    # 清空旧的 zt_svg（避免残留）
    if os.path.isdir(SVGDIR):
        for f in os.listdir(SVGDIR):
            os.remove(os.path.join(SVGDIR, f))
    os.makedirs(SVGDIR, exist_ok=True)
    qid_map = load_qid_map()
    total_size = 0
    total_svg = 0
    for y in YEARS:
        items = json.load(io.open(os.path.join(SRC, 'meta', 'meta_%d.json' % y),
                                  encoding='utf-8'))['data']
        out_items = []
        for x in items:
            q = x['question']
            idx = q['questionIndex']
            qh = read(os.path.join(SRC, 'questions', str(y), '%d.html' % idx))
            content = clean_html(extract_content(qh))
            stem, opts = parse_options(content)
            ans_html = read(os.path.join(SRC, 'answers', str(y), '%d.html' % idx))
            an_html = read(os.path.join(SRC, 'analysis', str(y), '%d.html' % idx))
            an = clean_html(extract_content(an_html))
            # SVG 外置（题干 + 选项）；科目判断需在抽取前取纯文本（含 SVG 内文字）
            tag = '%d_%d' % (y, idx)
            plain = re.sub(r'<[^>]+>', '', stem) + ''.join(re.sub(r'<[^>]+>', '', o) for o in opts)
            svg_files = []
            stem = extract_svgs(stem, tag, svg_files)
            # 题干里多余的 </div> 只在 SVG 外置后配平：此时结构只剩容器/占位 div，
            # 不会误删选项块的闭合标签（选项已在 parse_options 里移除）。
            stem = balance_div(stem)
            opts = [extract_svgs(o, '%s_o%d' % (tag, k + 1), svg_files)
                    for k, o in enumerate(opts)]
            an = extract_svgs(an, '%s_an' % tag, svg_files)
            total_svg += len(svg_files)
            # 科目判断（用于交互 id 前缀与收藏归类）
            qid = qid_map.get(y, {}).get(idx)
            sid = subject_of(y, idx, qid, plain)
            item = {
                'i': idx,
                't': q['questionType'],
                's': SCORE_FIX.get((y, idx), q['score']),
                'a': (q.get('answer') or '').strip().upper() or None,
                'sid': sid,
                'q': stem,
                'o': opts,
                'an': an,
                'qid': qid,
            }
            # 主观题答案页（非"正确答案：X"时才有价值）
            ans_txt = strip_answer_page(ans_html)
            if ans_txt and ans_txt != '详见解析' and not ANS_PAGE_LETTER.match(ans_txt):
                item['ans'] = ans_txt
            out_items.append(item)
        out = {'y': y, 'n': len(out_items), 'items': out_items}
        text = json.dumps(out, ensure_ascii=False, indent=1)
        p = os.path.join(DST, 'zt_%d.json' % y)
        with io.open(p, 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)
        kb = os.path.getsize(p) // 1024
        total_size += kb
        n_qid = sum(1 for it in out_items if it['qid'])
        print('%d: %d 题 | %d KB | qid 映射 %d' % (y, len(out_items), kb, n_qid))
    # 索引文件（年份列表 + 每年题数 + 交互 id 列表，供年份进度统计）
    idx = {
        'years': YEARS,
        'counts': {},
        'iids': {},
        'choice_total': 40,
        'big_total': 7,
    }
    for y in YEARS:
        d = json.load(io.open(os.path.join(DST, 'zt_%d.json' % y), encoding='utf-8'))
        idx['counts'][str(y)] = len(d['items'])
        idx['iids'][str(y)] = [
            it['qid'] if it['qid'] else '%s_zt%d_%d' % (it['sid'], y, it['i'])
            for it in d['items'] if it['t'] == 1
        ]
    # 模拟卷由外部登记，重跑本脚本不能把它冲掉；顺带从卷文件补齐选择题 iid，
    # zhenti.js 的左侧套卷进度（doneCount）直接读 mocks[].iids，缺了就显示 0/40。
    try:
        old_idx = json.load(io.open(os.path.join(DST, 'index.json'), encoding='utf-8'))
        idx['mocks'] = old_idx.get('mocks', [])
    except Exception:
        idx['mocks'] = []
    for m in idx['mocks']:
        f = os.path.join(DST, m['file'])
        if os.path.exists(f):
            d = json.load(io.open(f, encoding='utf-8'))
            m['iids'] = [
                it['qid'] if it['qid'] else '%s_zt%s_%s' % (it['sid'], m['y'], it['i'])
                for it in d['items'] if it.get('t') == 1
            ]
    with io.open(os.path.join(DST, 'index.json'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(idx, ensure_ascii=False, indent=1))
    n_svg = len(os.listdir(SVGDIR))
    svg_mb = sum(os.path.getsize(os.path.join(SVGDIR, f)) for f in os.listdir(SVGDIR)) / 1024 / 1024
    print('总大小: %.1f MB | SVG 外置: %d 个 / %.1f MB' % (total_size / 1024, n_svg, svg_mb))


if __name__ == '__main__':
    main()
