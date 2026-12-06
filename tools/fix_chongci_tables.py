"""从 PDF 原始坐标重建冲刺题表格，替换被抽取器压成一行的表格文本。
用法: D:/python/python.exe tools/fix_chongci_tables.py
幂等：已含 <table class="q-table"> 的题自动跳过。保留 kp_analysis 等字段。
"""
import fitz, json, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import extract_chongci as ec

SRC = Path(r'E:/夸克/Download/王道冲刺166题/冲刺166题(含答案).pdf')
DATA = Path(__file__).resolve().parent.parent / 'pwa/data/chongci.json'


def extract_tables(doc):
    """返回 {题号: [table_html]}。按 PDF 表格 bbox 过滤干净行，按 y 聚行、x 定列。"""
    out = {}
    for pno in range(38):
        page = doc[pno]
        tables = page.find_tables().tables
        if not tables:
            continue
        lines = ec.lines_of(page)
        nums = [(y, re.match(r'(\d+)\.', t).group(1)) for x, y, t, _ in lines
                if re.match(r'^\d+\.$', t)]
        for tab in tables:
            x0, y0, x1, y1 = tab.bbox
            above = [n for y, n in nums if y < y0]
            num = int(above[-1]) if above else None
            if num is None:
                continue
            rows = [(y, x, t) for x, y, t, _ in lines
                    if x0 - 5 <= x <= x1 + 5 and y0 - 3 <= y <= y1 + 3]
            byy = {}
            for y, x, t in rows:
                byy.setdefault(round(y), []).append((x, t))
            grid = [[t for _, t in sorted(byy[y])] for y in sorted(byy)]
            if len(grid) < 2 or any(not r for r in grid):
                continue
            ncols = max(len(r) for r in grid)
            grid = [r + [''] * (ncols - len(r)) for r in grid]
            head, body = grid[0], grid[1:]
            html = '<table class="q-table"><thead><tr>' + ''.join(
                f'<th>{c}</th>' for c in head) + '</tr></thead><tbody>'
            html += ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in body)
            html += '</tbody></table>'
            out.setdefault(num, []).append(html)
    return out


def flat_of(html):
    """表格 HTML → 题干里被压平的文本（单元格顺序拼接）。"""
    cells = re.findall(r'<t[hd]>(.*?)</t[hd]>', html, re.S)
    return ''.join(cells)


def main():
    doc = fitz.open(str(SRC))
    tables = extract_tables(doc)
    data = json.loads(DATA.read_text(encoding='utf-8'))
    fixed, skipped = [], []
    for q in data['questions']:
        n = q['number']
        if n not in tables:
            continue
        if '<table class="q-table">' in q['content']:
            skipped.append(n)
            continue
        content = q['content']
        done = False
        for html in tables[n]:
            flat = flat_of(html)
            if not flat:
                continue
            # 优先精确匹配（纯文本表）；含角标的表构造 ".*?" 通配匹配
            if flat in content:
                content = content.replace(flat, html, 1)
                done = True
                break
            # 角标单元格带 <sub>/<sup>，用首末单元格锚定整段
            cells = re.findall(r'<t[hd]>(.*?)</t[hd]>', html, re.S)
            first, last = cells[0], cells[-1]
            start = content.find(first)
            end = content.find(last, start + len(first)) if start >= 0 else -1
            if start >= 0 and end >= 0:
                pattern = re.escape(content[start:start + len(first)]) + r'[\s\S]*?' + re.escape(content[end:end + len(last)])
                content, k = re.subn(pattern, lambda m: html, content, count=1)
                done = k > 0
                break
        if done:
            q['content'] = content
            fixed.append(n)
        else:
            print(f'  Q{n}: 未匹配，跳过。尾部={content[-90:]}')
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n',
                    encoding='utf-8', newline='\n')
    print('fixed', sorted(set(fixed)), 'skipped', skipped)


if __name__ == '__main__':
    main()
