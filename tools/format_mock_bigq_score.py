# -*- coding: utf-8 -*-
"""把模拟卷 9/10 大题答案的「参考评分」从正文里切出来，独立成块并按小问分段。

规则（幂等；剥标签后逐字不变）：
  · 评分起点 = 参考评分 / 参考评分要点 / 【评分要点】。
  · 单一评分段（mock9 全部 + mock10 Q41/42/43/45/46）：取最后一个标记切到文末，
    按「第（N）问」或「（N）」切成 <p class="ans-score-p">。
  · 内嵌评分段（mock10 Q44/Q47）：每处【评分要点】就地切，按「；」分点。
  · 正文解析的 <br/> 不动（都是列举项边界，_test_zt_no_hard_break.js 认可）。
"""
import io
import json
import re

FILES = ['pwa/data/zt/zt_mock9.json', 'pwa/data/zt/zt_mock10.json']
START_RE = re.compile(r'(参考评分要点|参考评分|【评分要点】)')
# 整体匹配，不在字符间切
Q_RE = re.compile(r'第[（(]\d+[）)]问|[（(]\d+[）)]')
ITEM_RE = re.compile(r'[^\u3002。；]{1,20}?\s+\d+(?:\.\d+)?\s*分')
TAG_STRIP = re.compile(r'<[^>]+>')


def plain(s):
    return re.sub(r'\s+', '', TAG_STRIP.sub('', s))


def split_by(rest, pattern):
    """按整体匹配切段，返回 [段...]（文字完整，无丢失）。"""
    parts, pos = [], 0
    for m in pattern.finditer(rest):
        if m.start() > pos:
            parts.append(rest[pos:m.start()])
        pos = m.start()
    parts.append(rest[pos:])
    return [p for p in parts if p and p.strip()]


def split_score(seg):
    m = START_RE.match(seg)
    if not m:
        return None
    title = m.group(1)
    rest = seg[m.end():]
    # 「评分说明：」到文末整体一段，里面引用的第（N）问不拆
    i = rest.find('评分说明：')
    note = ''
    if i >= 0:
        note = rest[i:]
        rest = rest[:i]
    parts = split_by(rest, Q_RE)
    if len(parts) < 2:
        parts = split_by(rest, ITEM_RE)
    if len(parts) < 2:
        parts = [rest]
    parts = [re.sub(r'^(?:<br\s*/?>)+', '', p).strip() for p in parts]
    parts = [p for p in parts if p]
    if note:
        parts.append(note.strip())
    return title, parts


def convert(an, inline=False):
    if 'class="ans-score' in an:
        return an, 'skip'
    starts = list(START_RE.finditer(an))
    if not starts:
        return an, 'no-marker'
    if inline:
        out, pos = [], 0
        for i, s in enumerate(starts):
            out.append(an[pos:s.start()])
            end = starts[i + 1].start() if i + 1 < len(starts) else len(an)
            rest = an[s.end():end]
            tail_tag = ''
            if rest.rstrip().endswith('</p>'):
                rest = rest.rstrip()[:-4]
                tail_tag = '</p>'
            pts = [x.strip() for x in rest.split('；') if x.strip()]
            for j in range(len(pts) - 1):
                pts[j] += '；'
            out.append(f'<div class="ans-score-inline"><div class="ans-score-h">{s.group(1)}</div>')
            for p in pts:
                out.append(f'<p class="ans-score-p">{p}</p>')
            out.append('</div>' + tail_tag)
            pos = end
        out.append(an[pos:])
        return ''.join(out), 'ok-inline'

    s = starts[-1]
    before, seg = an[:s.start()], an[s.start():]
    # 找到 seg 结束：文末的 </div>（analysis-content 外壳）之前
    close = seg.rfind('</div>')
    seg, tail = seg[:close], seg[close:]
    # seg 尾部可能自带 </p>（评分与正文同段）；闭合标签由新块统一给，去掉避免嵌套残留
    seg = re.sub(r'(?:</p>)+$', '', seg.rstrip())
    before = re.sub(r'(?:<br\s*/?>)+$', '', before).rstrip()
    if not before.endswith('</p>'):
        before += '</p>'
    got = split_score(seg)
    if not got:
        return an, 'no-split'
    title, parts = got
    html = [before, '<div class="ans-score">',
            f'<div class="ans-score-h">{title}</div>']
    for p in parts:
        html.append(f'<p class="ans-score-p">{p}</p>')
    html.append('</div>')
    out = ''.join(html) + tail
    return out, 'ok'


def main():
    total = 0
    for path in FILES:
        s = io.open(path, encoding='utf-8', newline='').read()
        d = json.loads(s)
        changed = []
        for q in d['items']:
            if q.get('t') == 1:
                continue
            old = q.get('an', '')
            new, st = convert(old, inline=('mock10' in path and q['i'] in (44, 47)))
            if st.startswith('ok'):
                assert plain(old) == plain(new), f'文字变化: {path} Q{q["i"]}\nOLD {plain(old)[-200:]}\nNEW {plain(new)[-200:]}'
                q['an'] = new
                changed.append(f'Q{q["i"]}({st})')
                total += 1
        out = json.dumps(d, ensure_ascii=False, indent=1)
        io.open(path, 'w', encoding='utf-8', newline='').write(out)
        print(path, 'changed:', ','.join(changed) if changed else '(none)')
    print('TOTAL', total)


if __name__ == '__main__':
    main()
