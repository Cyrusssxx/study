"""冲刺题罗马数字编号分行：PDF 里每条编号独占一行，抽取时被拼成连续文本。
在 Ⅰ/Ⅱ/Ⅲ/Ⅳ（或 I./II./III.）前插换行，fmtContent 会转成 <br>。
仅处理题干，不动选项/解析；幂等。
"""
import json, re
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / 'pwa/data/chongci.json'
# 编号前必须是句末标点或行文，避免误伤 "I/O"、"P1" 等
ROMAN = re.compile(r'(?<=[。？）\)])(?=[ⅠⅡⅢⅣIV])|(?<=[。？）\)])\s+(?=I[．\.])')


def main():
    data = json.loads(DATA.read_text(encoding='utf-8'))
    fixed = []
    for q in data['questions']:
        c = q['content']
        if '<table' in c:
            # 表格里的单元格文本不能插换行
            parts = re.split(r'(<table[\s\S]*?</table>)', c)
            for i in range(0, len(parts), 2):
                parts[i] = split_roman(parts[i])
            new = ''.join(parts)
        else:
            new = split_roman(c)
        if new != c:
            q['content'] = new
            fixed.append(q['number'])
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n',
                    encoding='utf-8', newline='\n')
    print('fixed', fixed)


def split_roman(s):
    # 在每个 "Ⅰ．/Ⅱ．/Ⅲ．/Ⅳ．" 或 "I．/II．/III．" 前插换行（段首除外）
    s = re.sub(r'(?<=[。？）\)])(?=(?:Ⅰ|Ⅱ|Ⅲ|Ⅳ|I|II|III|IV)[．\.])', '\n', s)
    s = re.sub(r'(?<=[^\n])(?=(?:Ⅰ|Ⅱ|Ⅲ|Ⅳ)[．\.][^\n]{20,}(?:Ⅱ|Ⅲ|Ⅳ)[．\.])', '', s)
    return s


if __name__ == '__main__':
    main()
