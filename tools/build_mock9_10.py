# -*- coding: utf-8 -*-
"""从 1126 模拟卷 / 11 月模考卷 PDF 抽取题目、答案与解析，生成 mock9 / mock10 套卷骨架。

口径参考 build_mock8.py + inject_mock8_ans.py：
- 试卷页文字层切题，选项用 `A．` 行标记；大题分数写在题号后括号里。
- 答案解析页用 `NN．【答案】X`（选择）和 `NN．（N 分）` / `第NN 题（N 分）`（大题）做标记。
- 题干/解析按 pre/code 与 p 分段；中文之间的 PDF 硬换行合并，列举项换行保留。
- 图题/表格题后续由 refig_mock9_10.py 单独重排；本脚本只出文字骨架。
写盘：pwa/data/zt/zt_mock9.json / zt_mock10.json，indent=1 / LF / 无尾换行。
"""
import json
import os
import re
import sys

import fitz

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DST = os.path.join(ROOT, 'pwa', 'data', 'zt')

CONFIG = {
    'mock9': {
        'pdf': r'E:/夸克/Download/王道汇总/1126模拟卷+答案.pdf',
        'qp': list(range(0, 12)),
        'ap': list(range(12, 30)),
        'y': '模拟9',
    },
    'mock10': {
        'pdf': r'E:/夸克/Download/王道汇总/11月模考卷.pdf',
        'qp': list(range(0, 11)),
        'ap': list(range(11, 26)),
        'y': '模拟10',
    },
}

SKIP = (
    '计算机学科专业基础综合', '模拟试卷', '满分', '考试时间', '姓名', '准考证号',
    '日期：', '实际用时', '一单项选择题', '二综合应用题', '题号', '答案',
    '王道计算机教育', '王道计', '算机教育', '教育', '参考答案', '参考评分说明',
    '选择题答案速查', '一选择题解', '一单项选择题答案', '二单项选择题解析',
    '二综合应用题答案与解析', '王道408 估分卷',
)


def clean(s):
    # 0x90 等 C1 控制字符在 PDF 里是装饰项目符号（•  \x90），一并按控制字符清掉
    s = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]', '', s)
    return s.replace('\u2060', '').replace('\ufeff', '').strip()


def header(s):
    if not s:
        return True
    # 装饰项目符号行（•  \x90 清控制符后剩 •）
    if s in ('•', '·', '▪', '●') or re.fullmatch(r'[•·▪●\s]+', s):
        return True
    if re.match(r'^第\s*\d+\s*页', s):
        return True
    # 答案页页眉：408 模拟试卷答案与解析 / 408 模拟试卷最终答案与解析
    # SKIP 里的「模拟试卷」用 startswith 匹配不到行首的「408」，这里单独拦
    if re.match(r'^408\s*模拟试卷', s):
        return True
    # 跨页续表头：第41 题参考评分续（下一行才是「第（2）问…」小标题）
    if re.match(r'^第\s*\d+\s*题参考评分续\s*$', s):
        return True
    # 分节引导语：第1～40题 / 第41～47题 共N分 请写出…（上一题选项尾巴混入）
    if re.match(r'^第\s*\d+\s*[～~]\s*\d+\s*题', s):
        return True
    return any(s.startswith(x) for x in SKIP)


def load_lines(doc, pages):
    out = []
    for i in pages:
        for raw in doc[i].get_text().split('\n'):
            s = clean(raw)
            if header(s):
                continue
            # 题号、选项标记拆行；点后须跟空白或全角括号，排除 10.24.8.0 这类小数
            s = re.sub(r'(?<!\d)(\d{1,2})[.．]', r'\n\1. ', s)
            s = re.sub(r'(?<!\n)([A-D])[．.]', r'\n\1. ', s)
            for x in s.split('\n'):
                x = clean(x)
                if x and not header(x):
                    out.append(x)
    return out


def split_questions(lines):
    pat = re.compile(r'^(\d{1,2})[.．]\s*(.*)$')
    marks, expect = [], 1
    for idx, ln in enumerate(lines):
        m = pat.match(ln)
        if m and int(m.group(1)) == expect:
            marks.append((int(m.group(1)), idx, m.group(2)))
            expect += 1
            if expect > 47:
                break
    qs = []
    for k, (n, st, rest) in enumerate(marks):
        en = marks[k + 1][1] if k + 1 < len(marks) else len(lines)
        qs.append((n, [rest] + lines[st + 1:en]))
    return qs


def parse(n, body):
    score = 2 if n <= 40 else 0
    if n > 40 and body:
        m = re.match(r'[（(](\d+)\s*分[）)]\s*(.*)', body[0])
        if m:
            score = int(m.group(1))
            body[0] = m.group(2)
    marks = []
    for i, ln in enumerate(body):
        m = re.match(r'^([A-D])[.．]\s*(.*)$', ln)
        if m:
            marks.append((m.group(1), i, m.group(2)))
    picked, seen = [], set()
    for letter, i, tail in marks:
        if letter in seen:
            continue
        seen.add(letter)
        picked.append((letter, i, tail))
        if len(picked) == 4:
            break
    if len(picked) == 4 and [p[0] for p in picked] == list('ABCD'):
        stem = body[:picked[0][1]]
        opts = []
        for j, (_, i, tail) in enumerate(picked):
            end = picked[j + 1][1] if j < 3 else len(body)
            opts.append(([tail] if tail else []) + body[i + 1:end])
        return {'i': n, 't': 1, 's': score, 'stem': stem, 'opts': opts}
    return {'i': n, 't': 1 if n <= 40 else 2, 's': score, 'stem': body, 'opts': []}


def sid_of(n):
    if n <= 11:
        return 'ds'
    if n <= 22:
        return 'co'
    if n <= 32:
        return 'os'
    if n <= 40:
        return 'cn'
    if n <= 42:
        return 'ds'
    if n <= 44:
        return 'co'
    if n <= 46:
        return 'os'
    return 'cn'


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


CJK = re.compile(r'[\u3400-\u9fff，。；：、？！“”‘’（）【】—…]')


def join_cjk_breaks(html):
    """PDF 视觉换行合并：中文之间、数字/单位/版本号/英文缩写内部拼回。

    保留列举项换行（Ⅰ Ⅱ Ⅲ、① ② ③、（1）（2））与段落边界。
    """
    # IPv4 被 PDF 断行切开：172.<br/>20.<br/>6. 0/24 → 172.20.6.0/24。
    # 通用规则的字符类不含点号，必须单独拼回；段内空格（6. 0）一并去掉。
    def _ip_join(m):
        return m.group(0).replace('<br/>', '').replace(' ', '')

    html = re.sub(
        r'(?:\d{1,3}\.\s*<br/>\s*){1,3}\d{1,3}\.\s*\d{1,3}(?:\s*/\d{1,2})?',
        _ip_join, html)

    # 分数括号整体先拼回：（<br/>3<br/>分）→（3 分）
    html = re.sub(r'[（(]\s*<br/>\s*(\d+)\s*<br/>\s*分', r'（\1 分', html)

    # 小问边界先加哨兵：（4 分）<br/>（2）→（4 分）<KEEP>（2），避免被通用合并吞掉
    html = re.sub(r'(分）)\s*<br/>\s*(?=[（(]\s*\d\s*[）)])', r'\1<KEEP>', html)
    html = re.sub(r'(。)\s*<br/>\s*(?=[（(]\s*\d\s*[）)])', r'\1<KEEP>', html)

    # 列举项/分段右边界：这些 <br/> 必须保留
    KEEP_BREAK = re.compile(r'^(?:[（(]\s*\d\s*[）)]|[①②③④⑤⑥⑦⑧⑨⑩]|[ⅠⅡⅢⅣⅤⅥ])')

    def repl(m):
        a, b = m.group(1), m.group(2)
        if KEEP_BREAK.match(b):
            return m.group(0)
        if CJK.fullmatch(a) and CJK.fullmatch(b):
            return a + b
        # 数字 / 单位、版本号、英文缩写被切断：24<br/>kb/s、HTTP/<br/>1. 1
        if re.fullmatch(r'[\dA-Za-z/]', a) and re.fullmatch(r'[\dA-Za-z./]', b):
            # 但保留中文/标点右侧的边界（a 是纯 ASCII、b 是纯 ASCII 才拼）
            return a + b
        # 中文 / 半角数字或字母：H<br/>与、0<br/>开始、D、<br/>A
        if CJK.fullmatch(a) and re.fullmatch(r'[A-Za-z0-9]', b):
            return a + b
        if re.fullmatch(r'[A-Za-z0-9]', a) and CJK.fullmatch(b):
            return a + b
        return m.group(0)
    while True:
        new = re.sub(r'(.)\s*<br/>\s*(.)', repl, html)
        if new == html:
            return html.replace('<KEEP>', '<br/>')
        html = new


CODE_KW = re.compile(
    r'^\s*(?:for|if|while|int|void|return|typedef|struct|#include|do|else|switch|case|char|float|double)\b'
    r'|^\s*(?:I\d+\s*[:：]|loop\s*:|DNode\s+\*)'
    r'|^\s*(?:addi|subi|store|load|add|sub|mul|div|bne|beq|jal|lw|sw|lui|ori|and|or|xor|slt|nop|j)\b'
    r'|^\s*[A-Za-z_]\w*\s+\*?\w*\s*(?:=|\[|\()'
    r'|^\s*[A-Za-z_]\w*\s+\w+\s*;|^\s*\}'
)
CODE_MARK = re.compile(r'//|/\*|\*/|←|<-\s|\bNULL\b')


def is_code(ln):
    """代码行判定：中文主导的一律是题干/说明，不进 pre。

    PDF 把 C 语句、汇编 RTL、中文题干都拆成单行；旧的 `[{};]|->|←` 规则
    会把「设扩容前T->m=…」「有向图G 的顶点集为{…}」这类中文说明误判成代码，
    造成题干被 <p>/<pre> 撕碎。这里改成：中文占比高即文本；否则需命中
    C/汇编语句特征（关键字开头、注释、RTL 箭头、赋值语句、右花括号）。
    """
    # 注释行（即便含中文）属于代码块：/*...*/ 与 // 开头
    if re.fullmatch(r'\s*/\*.*\*/\s*', ln) or ln.lstrip().startswith('//'):
        return True
    han = len(re.findall(r'[\u3400-\u9fff]', ln))
    total = len(re.sub(r'\s', '', ln)) or 1
    if han / total >= 0.25:  # 中文主导 → 题干/说明
        return False
    # 纯寄存器/内存操作数行（R3, R4, R5 / 0(R2)）——汇编指令的续行
    if re.fullmatch(r'\s*(?:R\d+\s*,?\s*)+[-\dA-Za-z()\[\]]*\s*', ln) and re.search(r'R\d', ln):
        return True
    if CODE_KW.search(ln) or CODE_MARK.search(ln):
        return True
    return bool(re.search(r'[{};]|->|←|<-', ln))


def tidy_code_block(lines):
    """代码段规整：注释贴回对应源码行末尾；PDF 拆开的操作数续行拼回。

    PDF 文字层把「I2: add ←换行→ R3, R4, R5 ←换行→ // R3 ←R4+R5」拆成三行，
    原卷排版是「I2: add  R3, R4, R5  // R3 ←R4+R5」——注释在指令文字后面。
    C 结构体里的 `/* 桶头指针数组*/` 同理贴回字段行末尾。
    """
    out = []
    for ln in lines:
        s = ln.strip()
        is_comment = s.startswith('//') or re.fullmatch(r'/\*.*\*/', s)
        if is_comment and out:
            # 注释跟在被注释行的后面（同排，两空格分隔）
            out[-1] = out[-1] + '  ' + s
            continue
        # 上一条以助记符/标签结尾（I1: load / loop: add / bne），本条是操作数续行
        if out and re.search(r'\b(?:load|store|add|addi|sub|subi|bne|beq|jal|lw|sw|mul|div)\s*:?$', out[-1], re.I) \
                and re.fullmatch(r'\s*(?:R\d+\s*,?\s*)+[-\dA-Za-z()\[\]]*\s*', s):
            out[-1] = out[-1] + ' ' + s
            continue
        out.append(s)
    return out


def lines_html(lines, pre=True):
    parts, buf, in_code = [], [], False
    for ln in lines:
        ln = ln.strip()
        if not ln:
            continue
        code = is_code(ln)
        if code and not in_code:
            if buf:
                parts.append('<p>' + '<br/>'.join(esc(x) for x in buf) + '</p>')
                buf = []
            in_code = True
        if not code and in_code:
            tag = 'pre><code class="language-c"' if pre else 'pre'
            body = '\n'.join(esc(x) for x in tidy_code_block(buf))
            parts.append('<' + tag + '>' + body + '</code></pre>' if pre else '<pre>' + body + '</pre>')
            buf = []
            in_code = False
        buf.append(ln)
    if in_code:
        body = '\n'.join(esc(x) for x in tidy_code_block(buf))
        if pre:
            parts.append('<pre><code class="language-c">' + body + '</code></pre>')
        else:
            parts.append('<pre>' + body + '</pre>')
    elif buf:
        parts.append('<p>' + '<br/>'.join(esc(x) for x in buf) + '</p>')
    return join_cjk_breaks('\n'.join(parts))


def load_answers(doc, pages):
    text = '\n'.join(doc[i].get_text() for i in pages)
    marks = []
    for m in re.finditer(r'(\d{1,2})\s*[.．]\s*【答案】\s*([A-D])', text):
        marks.append((m.start(), m.end(), int(m.group(1)), m.group(2)))
    for m in re.finditer(r'(\d{1,2})\s*[.．]\s*[（(]\s*\d+\s*分\s*[）)]', text):
        marks.append((m.start(), m.end(), int(m.group(1)), None))
    for m in re.finditer(r'第\s*(\d{1,2})\s*题\s*[（(]', text):
        marks.append((m.start(), m.end(), int(m.group(1)), None))
    marks.sort()
    # mock9 大题答案页首题写 `41．`，后续被 PDF 控制字符吃掉了十位数，只剩 `2．~7．`
    big_start = text.find('二综合应用题答案与解析')
    if big_start >= 0:
        marks = [(st, en, n + 40 if st >= big_start and 2 <= n <= 7 else n, letter)
                 for st, en, n, letter in marks]
    seen, picked = set(), []
    for st, en, n, letter in marks:
        if 1 <= n <= 47 and n not in seen:
            seen.add(n)
            picked.append((st, en, n, letter))
    ans, ana = {}, {}
    for k, (st, en, n, letter) in enumerate(picked):
        end = picked[k + 1][0] if k + 1 < len(picked) else len(text)
        seg = '\n'.join(x for x in (clean(y) for y in text[en:end].split('\n')) if x and not header(x))
        seg = re.sub(r'^\s*\d+\s*分\s*[）)]\s*', '', seg)
        if letter and n <= 40:
            ans[n] = letter
        if '【解析】' in seg:
            before, after = seg.split('【解析】', 1)
            before = re.sub(r'^【答案】\s*[A-D]\s*', '', before).strip()
            body = (before + '\n' + after).strip()
        else:
            body = re.sub(r'^【答案】\s*[A-D]\s*', '', seg).strip()
        if body:
            ana[n] = body
    return ans, ana


def main():
    which = sys.argv[1] if len(sys.argv) > 1 else 'mock9'
    cfg = CONFIG[which]
    doc = fitz.open(cfg['pdf'])
    lines = load_lines(doc, cfg['qp'])
    qs = split_questions(lines)
    print(which, '切题', len(qs), [q[0] for q in qs])
    if len(qs) != 47:
        raise SystemExit('题数不是 47，停止')
    ans, ana = load_answers(doc, cfg['ap'])
    print(which, '答案', len(ans), '解析', len(ana), '缺答案', [n for n in range(1, 41) if n not in ans], '缺解析', [n for n in range(1, 48) if n not in ana])
    items = []
    for n, body in qs:
        q = parse(n, body)
        opts = [join_cjk_breaks('<br/>'.join(esc(x) for x in o)) for o in q['opts']]
        items.append({
            'i': n, 't': q['t'], 's': q['s'], 'a': ans.get(n, ''),
            'sid': sid_of(n), 'q': lines_html(q['stem']),
            'o': opts, 'an': ('<div class="analysis-content">' + lines_html(ana[n].split('\n')) + '</div>') if ana.get(n) else '',
            'qid': None, 'kp': '',
        })
    out = os.path.join(DST, f'zt_{which}.json')
    with open(out, 'w', encoding='utf-8', newline='\n') as f:
        json.dump({'y': cfg['y'], 'n': 47, 'items': items}, f, ensure_ascii=False, indent=1)
    bad = [(it['i'], len(it['o'])) for it in items if it['t'] == 1 and len(it['o']) != 4]
    print(which, '坏选项', bad, '写出', out)


if __name__ == '__main__':
    main()
