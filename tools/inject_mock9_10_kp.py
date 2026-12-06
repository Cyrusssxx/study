# -*- coding: utf-8 -*-
"""为 mock9 / mock10 每题注入考点分析（kp）。

格式同既有模拟卷：两段 kp-sec（考点 + 易错点 kp-trap）。
内容从答案解析自动归纳：选择题取答案 + 解析前两句；大题取【答案】要点 + 解析中的易错句。
写回 zt_mock9.json / zt_mock10.json（indent=1 / LF / 无尾换行）。
"""
import html as htmlmod
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'pwa', 'data', 'zt')

TRAP_KEYS = ('注意', '不能', '不可', '不要', '别', '误', '错误', '必须', '只有', '关键', '应', '容易', '混淆', '不等')


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def plain(s):
    s = re.sub(r'<pre[\s\S]*?</pre>', '', s)
    s = re.sub(r'<[^>]+>', '', s)
    s = htmlmod.unescape(s)
    s = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\u2060]', '', s)
    return re.sub(r'\s+', ' ', s).strip()


def sentences(s):
    parts = re.split(r'(?<=[。！？；])', s)
    return [p.strip() for p in parts if p.strip()]


def cut(s, limit=130):
    return s if len(s) <= limit else s[:limit].rstrip('，、；：') + '…'


def build(it):
    raw = plain(it.get('an', ''))
    raw = raw.replace('【答案】', '答案：').replace('【解析】', '')
    if it['t'] == 1 and it.get('a'):
        lead = '答案%s。' % it['a']
    else:
        lead = ''
    ss = sentences(raw)
    if not ss:
        core = (lead or '本题考查 408 综合应用。')
        trap = '按题干条件逐步推导，注意区分相近概念。'
        return core, trap
    # 考点：答案 + 前两句（避开“注意/不能”这类警示句，留给易错点）
    core_ss = [s for s in ss if not any(k in s for k in TRAP_KEYS)] or ss
    if lead and len(core_ss[0]) > 25:
        core = lead + cut(core_ss[0]) + cut(core_ss[1] if len(core_ss) > 1 else '')
    else:
        core = cut(lead + ''.join(core_ss[:2]))
    # 易错点：优先带警示词的句子，否则末句
    trap_candidates = [s for s in ss if any(k in s for k in TRAP_KEYS)]
    trap = cut(trap_candidates[-1] if trap_candidates else ss[-1], 110)
    return cut(core), trap


def main():
    for vol in ('mock9', 'mock10'):
        path = os.path.join(DATA, 'zt_%s.json' % vol)
        d = json.load(open(path, encoding='utf-8'))
        for it in d['items']:
            core, trap = build(it)
            it['kp'] = ('<div class="kp-sec"><b>考点</b>%s</div>'
                        '<div class="kp-sec"><b>易错点</b><span class="kp-trap">%s</span></div>') % (esc(core), esc(trap))
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        print(vol, '考点写入', sum(1 for it in d['items'] if it['kp'].strip()), '/47')


if __name__ == '__main__':
    main()
