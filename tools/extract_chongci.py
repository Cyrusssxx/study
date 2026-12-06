"""从《王道冲刺166题(含答案).pdf》抽取题目与答案解析，产出中间 JSON。
用法: D:/python/python.exe tools/extract_chongci.py
"""
import fitz, json, re
from pathlib import Path

SRC = Path(r'E:/夸克/Download/王道冲刺166题/冲刺166题(含答案).pdf')
OUT = Path(__file__).resolve().parent.parent / '_chongci_raw.json'
WATER = ('10993@王道刷题库', '王道刷题中文校验', '收藏练习卷', '参考答案与解析',
         '题号与前文试卷一致，按导出顺序排列。')
SUB_HEAD = re.compile(r'^(数据结构|计组|操作系统|计网)共(\d+)题$')
SUB_KEY = {'数据结构': 'ds', '计组': 'co', '操作系统': 'os', '计网': 'cn'}
NUM_LINE = re.compile(r'^(\d{1,3})\.$')
OPT_LINE = re.compile(r'^([A-D])\.\s*(.*)$')
ANS_HEAD = re.compile(r'^第(\d{1,3})题\s*(单选)?$')


def line_text(line):
    """按 span 拼行；PDF 用小字号表示上/下标，按相对基线位置区分：
    小字号 y0 比同行正常字号高 → 上标（2^k、2^23），低 → 下标（log₂n、H₁、v₀）。
    旧实现一律当上标，导致 log₂n 显示成 log²n、k+1 这种带符号的上标直接丢角标。
    """
    spans = line['spans']
    normals = [s for s in spans if s.get('size', 10.7) >= 9.5]
    base = min((s['bbox'][1] for s in normals), default=None)
    parts = []
    for s in spans:
        t = s['text']
        if s.get('size', 10.7) < 9.5 and base is not None and t.strip():
            dy = s['bbox'][1] - base
            if dy < -0.5:
                t = '<sup>' + t.strip() + '</sup>'
            elif dy > 0.5:
                t = '<sub>' + t.strip() + '</sub>'
        parts.append(t)
    return ''.join(parts).strip()


def lines_of(page):
    out = []
    for b in page.get_text('dict')['blocks']:
        if 'lines' not in b:
            continue
        for l in b['lines']:
            x0, y0, _, _ = l['bbox']
            txt = line_text(l)
            if not txt or any(txt.startswith(w) for w in WATER):
                continue
            if txt.startswith('Denise') or '导出记录' in txt:
                continue
            # 题号行纵坐标偶尔比题干首行晚 0.5px，排序时提前 2px，
            # 否则跨页题的续行会被误并入上一题（Q29 踩过）。
            sort_y = y0 - 2 if x0 < 55 and re.fullmatch(r'\d{1,3}\.', txt) else y0
            out.append((x0, y0, txt, sort_y))
    return sorted(out, key=lambda t: (t[3], t[0]))


def parse_questions(doc):
    # 收集所有行，附页码，便于跨页题合并
    rows = []
    for pno in range(38):
        for x, y, txt, _ in lines_of(doc[pno]):
            rows.append([x, y, txt, pno + 1])
    qs, cur, subject, counts = [], None, None, {}
    for x, y, txt, pno in rows:
        m = SUB_HEAD.match(txt)
        if m:
            subject = SUB_KEY[m.group(1)]
            counts[subject] = counts.get(subject, 0) + int(m.group(2))
            continue
        m = NUM_LINE.match(txt)
        if m:
            if cur:
                qs.append(cur)
            cur = {'number': int(m.group(1)), 'subject': subject,
                   'stem': [], 'options': {'A': [], 'B': [], 'C': [], 'D': []},
                   'pages': [pno]}
            continue
        if txt == '(单选)':
            continue
        if cur is None:
            continue
        if pno not in cur['pages']:
            cur['pages'].append(pno)
        # 选项行：可能是两个选项同一行（x≈59.6/183/307/431）
        parts = re.split(r'(?=(?<![A-Za-z])[A-D]\.\s)', txt)
        is_opt = False
        for part in parts:
            om = OPT_LINE.match(part.strip())
            if om:
                cur['options'][om.group(1)].append(om.group(2).strip())
                is_opt = True
            elif is_opt and part.strip():
                cur['options'][list(cur['options'])[-1]].append(part.strip())
        if is_opt:
            continue
        # 续行：选项折行缩进 x≈77
        if 70 < x < 85 and any(cur['options'].values()):
            last = [k for k, v in cur['options'].items() if v][-1]
            cur['options'][last].append(txt)
            continue
        # 题干行
        cur['stem'].append(txt)
    if cur:
        qs.append(cur)
    return qs, counts


def parse_answers(doc):
    ans = {}
    cur = None
    for pno in range(38, 68):
        for x, y, txt, _ in lines_of(doc[pno]):
            # 题头：第N题 [单选]，可能同一行带答案字母
            m = ANS_HEAD.match(txt)
            if m and x < 80:
                if cur:
                    ans[cur['number']] = cur
                cur = {'number': int(m.group(1)), 'letter': '', 'title': '', 'body': []}
                continue
            if cur is None:
                continue
            if x > 120 and not cur['letter'] and re.fullmatch(r'[A-D]', txt):
                cur['letter'] = txt
                continue
            if x < 80 and txt == '解析':
                continue
            if x > 120:
                if not cur['title']:
                    cur['title'] = txt
                else:
                    cur['body'].append(txt)
    if cur:
        ans[cur['number']] = cur
    return ans


def main():
    doc = fitz.open(str(SRC))
    qs, counts = parse_questions(doc)
    ans = parse_answers(doc)
    out = []
    for q in qs:
        a = ans.get(q['number'], {})
        opts = {k: ''.join(v).strip() for k, v in q['options'].items()}
        out.append({
            'number': q['number'],
            'subject': q['subject'],
            'content': ''.join(q['stem']).strip(),
            'options': opts,
            'answer': a.get('letter', ''),
            'title': a.get('title', ''),
            'explanation': '\n'.join(a.get('body', [])),
            'pages': q['pages'],
        })
    payload = {'subject_counts': counts, 'question_count': len(out),
               'answer_count': len(ans), 'questions': out}
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'questions={len(out)} answers={len(ans)} counts={counts}')
    bad = [q['number'] for q in out if not q['answer'] or not q['content']
           or any(not opts for opts in [q['options']])]
    print('incomplete:', bad)


if __name__ == '__main__':
    main()
