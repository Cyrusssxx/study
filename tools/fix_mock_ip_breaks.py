"""修复 zt_mock*.json 中被 PDF 断行切碎的 IPv4 地址（幂等）。

问题：172.<br/>20.<br/>6. 0/24、192.168.<br/>1. 10/25
修后：172.20.6.0/24、192.168.1.10/25

与 tools/build_mock9_10.py 的 join_cjk_breaks() 开头规则同源；
这里直接改已落盘的 11 套模拟卷，避免重跑 build 覆盖人工裁图与考点注入。
写盘：indent=1 / LF / 无尾换行。
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ZT = ROOT / 'pwa' / 'data' / 'zt'

IP_BREAK = re.compile(
    r'(?:\d{1,3}\.\s*<br/>\s*){1,3}\d{1,3}\.\s*\d{1,3}(?:\s*/\d{1,2})?')


def fix_text(s):
    if not isinstance(s, str) or '<br/>' not in s:
        return s
    return IP_BREAK.sub(lambda m: m.group(0).replace('<br/>', '').replace(' ', ''), s)


def main():
    changed = 0
    for path in sorted(ZT.glob('zt_mock*.json')):
        data = json.loads(path.read_text(encoding='utf-8'))
        n = 0
        for item in data.get('items', []):
            for key in ('q', 'an', 'kp'):
                if key in item:
                    new = fix_text(item[key])
                    if new != item[key]:
                        item[key] = new
                        n += 1
            if isinstance(item.get('o'), list):
                for i, opt in enumerate(item['o']):
                    new = fix_text(opt)
                    if new != opt:
                        item['o'][i] = new
                        n += 1
        if n:
            text = json.dumps(data, ensure_ascii=False, indent=1)
            with open(path, 'w', encoding='utf-8', newline='\n') as f:
                f.write(text)
            print(f'{path.name}: fixed {n} fields')
            changed += n
    print(f'total fixed fields: {changed}')


if __name__ == '__main__':
    main()
