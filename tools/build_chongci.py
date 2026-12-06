"""生成 pwa/data/chongci.json（王道冲刺166题）。
先跑 tools/extract_chongci.py → tools/match_chongci_chapter.py。
章节来自题库相似题匹配 + 少量人工纠偏，origin_subject 保留四科归属。
"""
import json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / '_chongci_matched.json'
OUT = ROOT / 'pwa' / 'data' / 'chongci.json'

# 相似题匹配明显跑偏的条目，按内容人工纠偏
OVERRIDE = {
    58:  ('第2章 数据的表示和运算', '2.3 浮点数的表示与运算'),
    83:  ('第2章 进程与线程', '2.5 死锁'),
    92:  ('第1章 计算机系统概述', '1.3 操作系统的运行环境'),
    122: ('第5章 树与二叉树', '5.4 树、森林'),
    136: ('第3章 存储系统', '3.2 主存储器'),
    146: ('第3章 内存管理', '3.1 内存管理概念'),
    163: ('第3章 数据链路层', '3.2 组帧'),
    165: ('第3章 数据链路层', '3.2 组帧'),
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
    questions = []
    for q in rows:
        n = q['number']
        ch, sec = OVERRIDE.get(n, (q['chapter'], q['section']))
        content = q['content'].replace('\n', '')
        # 代码行独立成块，避免 fmtContent 把 { } 挤进正文
        m = re.search(r'(void\s+\w+\s*\([^)]*\)\s*\{.*?\})(?=设 |则 |若 |下列|执行)', content)
        if m:
            code = m.group(1).replace('{', '<br>{').replace(';', ';<br>').replace('}', '<br>}')
            content = content[:m.start()] + code.strip('<br>') + content[m.end():]
        questions.append({
            'id': f'cc_{n:04d}',
            'number': n,
            'content': content,
            'options': q['options'],
            'answer': q['answer'],
            'explanation': explanation_html(q['title'], q['explanation'].split('\n')),
            'chapter': ch,
            'section': sec,
            'subsection': sec,
            'origin_subject': q['subject'],
        })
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
