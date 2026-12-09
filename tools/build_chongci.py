"""生成 pwa/data/chongci.json（王道冲刺166题）。
先跑 tools/extract_chongci.py → tools/match_chongci_chapter.py。
章节来自题库相似题匹配 + 少量人工纠偏，origin_subject 保留四科归属。
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from chongci_section_map import BY_NUMBER  # noqa: E402
SRC = ROOT / '_chongci_matched.json'
OUT = ROOT / 'pwa' / 'data' / 'chongci.json'
# 教材补充题（167+）：不在 166 题 PDF 里，来自王道教材课后题，答案可含截图
EXTRA = ROOT / 'tools' / 'chongci_extra.json'

# 代码题：PDF 抽出来是压平的一行，按原书分行还原成 <pre class="code-block">，
# 与四科题库的代码题排版一致（fmtContent 会原样保留 <pre> 内的换行）。
CODE_START = {
    29: 'void F(int n)',
    30: 'c = 0;',
    63: 'short s = -2;',
    87: 'P(full);',
}
CODE_BLOCK = {
    29: 'void F(int n) {\n    if (n == 1) return;\n    F(n / 2);\n    F(n / 2);\n}',
    30: 'c = 0;\nfor (i = 1; i <= n; i *= 2)\n    for (j = i; j <= n; j += i)\n        ++c;',
    63: 'short s = -2;\nunsigned int a = (unsigned short)s;\nunsigned int b = s;\nunsigned int r = a - b;',
    87: 'P(full);\nP(full);\nP(mutex);\n取走2件产品;\nV(mutex);\nV(empty);\nV(empty);',
}

def glue(a, b):
    """PDF 每行是视觉折行：中文直接接，英文/数字之间留空格。"""
    if not a:
        return b
    if not b:
        return a
    ca, cb = a[-1], b[0]
    if re.match(r'[\u4e00-\u9fff]', ca) or re.match(r'[\u4e00-\u9fff]', cb):
        return a + b
    if ca in '，。；：、）】》' or cb in '，。；：、（《':
        return a + b
    return a + ' ' + b


def explanation_html(title, body):
    text = ''
    for line in body:
        text = glue(text, line.strip())
    parts = [f'<p><b>{title}</b></p>'] if title else []
    parts.append(f'<p>{text}</p>')
    return ''.join(parts)


def main():
    rows = json.loads(SRC.read_text(encoding='utf-8'))
    # 已入库题目整条按 id 保留：考点分析、表格、上下标等均是 commit 后的手工精修，
    # 不能从 PDF 抽取结果重建（_chongci_matched.json 是未跟踪的中间产物，会滞后）。
    old_by_id = {}
    if OUT.exists():
        for q in json.loads(OUT.read_text(encoding='utf-8')).get('questions', []):
            old_by_id[q['id']] = q
    # 小节真源：tools/chongci_section_map.py 编号 → 从笔记 JSON 反查章/节/小节中文名
    sec_index = {}
    for subj in ('ds', 'co', 'os', 'cn'):
        notes = json.loads((ROOT / 'pwa/data/notes' / f'{subj}_notes.json').read_text(encoding='utf-8'))
        for ch in notes['chapters']:
            for sec in ch['sections']:
                sec_no = (sec['section'].split() or [''])[0]
                sec_index[(subj, sec_no)] = (ch['chapter'], sec['section'], sec['section'])
                for sub in sec.get('subsections', []):
                    sub_no = (sub['section'].split() or [''])[0]
                    sec_index[(subj, sub_no)] = (ch['chapter'], sec['section'], sub['section'])

    questions = []
    for q in rows:
        n = q['number']
        qid = f'cc_{n:04d}'
        if qid in old_by_id:
            questions.append(old_by_id[qid])
            continue
        ch, sec, sub = sec_index[(q['subject'], BY_NUMBER[n][1])]
        content = q['content'].replace('\n', '')
        if n in CODE_BLOCK:
            idx = content.find(CODE_START[n])
            if idx < 0:
                raise ValueError(f'Q{n} 代码起点未找到，请检查 PDF 抽取结果')
            code = CODE_BLOCK[n].replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
            content = content[:idx].rstrip() + '\n<pre class="code-block">' + code + '</pre>'
        qid = f'cc_{n:04d}'
        questions.append({
            'id': qid,
            'number': n,
            'content': content,
            'options': q['options'],
            'answer': q['answer'],
            'explanation': explanation_html(q['title'], q['explanation'].split('\n')),
            'chapter': ch,
            'section': sec,
            'subsection': sub,
            'origin_subject': q['subject'],
            'kp_analysis': '',
        })
    # 教材补充题：原样追加，章节/考点已在真源里按笔记三级小节写死
    if EXTRA.exists():
        extras = json.loads(EXTRA.read_text(encoding='utf-8'))
        seen = {q['number'] for q in questions}
        for q in extras:
            assert q['number'] not in seen, f'补充题号重复 {q["number"]}'
            seen.add(q['number'])
            assert (q['chapter'], q['section'], q['subsection']) == sec_index[(q['origin_subject'], BY_NUMBER[q['number']][1])], \
                f'Q{q["number"]} 章节与笔记不一致'
            questions.append({k: q[k] for k in (
                'id', 'number', 'content', 'options', 'answer', 'explanation',
                'chapter', 'section', 'subsection', 'origin_subject', 'kp_analysis')})
    data = {
        'subject': '王道冲刺166题',
        'subject_key': 'cc',
        'total': len(questions),
        'questions': questions,
    }
    # Windows 下 Path.write_text 会把 \n 翻成 \r\n，显式 newline='\n' 保持仓库 LF
    with OUT.open('w', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    print(f'wrote {OUT} total={len(questions)} bytes={OUT.stat().st_size}')


if __name__ == '__main__':
    main()
