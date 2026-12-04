"""给 mock1 / mock3 / mock5 的选择题补章节归属，写入 zt_choice_chapter.json。

沿用 2026 / mock1019 的口径：goto = 教材节号（两位），subsection = 题库里真实的小节名。
题目定性依据卷面题干 + 自带 kp 考点文本；章节名/节名/小节名一律从四科题库反查，不编造。
写盘：indent=2 / LF / 尾换行。
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / 'pwa/data/zt_choice_chapter.json'

# 每题定到教材小节；两位 = 节号（goto），三位 = 小节。OS 1.5 无小节，直接用两位。
MAP = {
    'mock1': {
        '1': '1.2.1', '2': '1.2.2', '3': '5.3.1', '4': '5.4.2', '5': '5.5.1',
        '6': '6.2.1', '7': '6.1.1', '8': '7.3.1', '9': '7.5.3', '10': '7.4.2',
        '11': '8.3.2',
        '12': '1.3.1', '13': '2.1.4', '14': '2.3.2', '15': '3.2.1', '16': '3.3.2',
        '17': '3.6.5', '18': '4.3.1', '19': '5.2.2', '20': '5.6.4', '21': '7.1.1',
        '22': '7.3.2',
        '23': '1.6.1', '24': '1.5', '25': '2.1.5', '26': '2.1.4', '27': '2.3.4',
        '28': '2.5.1', '29': '3.1.4', '30': '4.2.6', '31': '5.2.5', '32': '5.3.1',
        '33': '4.4.1', '34': '2.1.2', '35': '3.4.1', '36': '4.2.1', '37': '4.2.5',
        '38': '1.2.1', '39': '5.3.5', '40': '6.5.2',
    },
    'mock3': {
        '1': '6.4.2', '2': '3.2.3', '3': '5.2.2', '4': '5.2.2', '5': '5.4.2',
        '6': '6.1.1', '7': '6.3.2', '8': '7.2.2', '9': '7.5.3', '10': '8.4.2',
        '11': '8.7.3',
        '12': '1.3.1', '13': '2.2.4', '14': '2.3.1', '15': '7.3.3', '16': '3.4.1',
        '17': '3.5.6', '18': '4.1.5', '19': '5.2.2', '20': '5.4.3', '21': '6.1.2',
        '22': '7.3.3',
        '23': '1.3.2', '24': '2.1.4', '25': '4.3.3', '26': '2.2.3', '27': '2.5.2',
        '28': '3.1.2', '29': '3.2.2', '30': '4.2.8', '31': '5.1.3', '32': '5.2.2',
        '33': '1.1.6', '34': '2.1.3', '35': '3.5.2', '36': '3.7.2', '37': '4.4.3',
        '38': '4.7.3', '39': '5.3.2', '40': '6.2.3',
    },
    'mock5': {
        '1': '8.3.2', '2': '3.1.2', '3': '3.3.2', '4': '5.2.2', '5': '5.1.3',
        '6': '6.4.1', '7': '6.2.2', '8': '7.3.2', '9': '7.5.1', '10': '8.4.2',
        '11': '8.7.2',
        '12': '5.2.3', '13': '2.2.3', '14': '2.1.4', '15': '3.4.1', '16': '3.5.6',
        '17': '3.6.2', '18': '4.2.2', '19': '1.2.4', '20': '5.7.2', '21': '6.2.1',
        '22': '5.5.2',
        '23': '1.3.3', '24': '2.2.2', '25': '2.2.5', '26': '3.2.3', '27': '3.1.3',
        '28': '3.2.2', '29': '4.2.7', '30': '4.2.6', '31': '5.2.5', '32': '5.2.4',
        '33': '1.2.2', '34': '3.3.2', '35': '3.6.3', '36': '4.7.3', '37': '4.2.1',
        '38': '5.3.6', '39': '5.3.4', '40': '6.1.1',
    },
}


def main():
    out = json.loads(TARGET.read_text(encoding='utf-8'))
    sec_index, sub_index = {}, {}
    for sub in ('ds', 'co', 'os', 'cn'):
        bank = json.loads((ROOT / f'pwa/data/{sub}.json').read_text(encoding='utf-8'))
        for q in bank['questions']:
            section = q.get('section', '')
            subsection = q.get('subsection', '')
            if section:
                key = (sub, section.split()[0])
                sec_index.setdefault(key, (q.get('chapter', ''), section))
            if subsection:
                sub_index.setdefault((sub, subsection.split()[0]), subsection)

    for year, mapping in MAP.items():
        paper = json.loads((ROOT / f'pwa/data/zt/zt_{year}.json').read_text(encoding='utf-8'))
        choices = {str(it['i']): it for it in paper['items'] if it.get('t') == 1}
        assert set(mapping) == set(choices), f'{year} 题号不一一对应: {set(mapping) ^ set(choices)}'
        year_out = {}
        for no, code in mapping.items():
            sub = choices[no]['sid']
            parts = code.split('.')
            goto = '.'.join(parts[:2])
            assert (sub, goto) in sec_index, f'{year}#{no} {sub} 节号不存在: {goto}'
            chapter, section = sec_index[(sub, goto)]
            assert chapter and section
            subsection = sub_index.get((sub, code), '') if len(parts) == 3 else ''
            if len(parts) == 3:
                assert subsection, f'{year}#{no} {sub} 小节号不存在: {code}'
            year_out[no] = {
                'goto': goto, 'chapter': chapter,
                'section': section, 'subsection': subsection,
            }
        out[year] = dict(sorted(year_out.items(), key=lambda kv: int(kv[0])))

    out = {k: out[k] for k in ('2026', 'mock1019', 'mock1', 'mock3', 'mock5')}
    text = json.dumps(out, ensure_ascii=False, indent=2) + '\n'
    TARGET.write_bytes(text.encode('utf-8'))
    assert TARGET.read_bytes() == text.encode('utf-8')
    print('OK', {k: len(v) for k, v in out.items()}, 'bytes', len(text.encode('utf-8')))


if __name__ == '__main__':
    main()
