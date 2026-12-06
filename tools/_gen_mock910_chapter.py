"""给 mock9 / mock10 的选择题补章节归属，写入 zt_choice_chapter.json。

沿用 2026 / mock1019 / mock1 / mock3 / mock5 的口径：goto = 教材节号（两位），
subsection = 题库里真实的小节名。题目定性依据卷面题干 + 自带 kp 考点文本；
章节名/节名/小节名一律从四科题库反查，不编造。
写盘：indent=2 / LF / 尾换行；原有五卷映射字节级不变。
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / 'pwa/data/zt_choice_chapter.json'
KEEP = ('2026', 'mock1019', 'mock1', 'mock3', 'mock5')

# 每题定到教材小节；两位 = 节号（goto），三位 = 小节。OS 1.5/1.4 等无小节直接用两位。
MAP = {
    'mock9': {
        # DS 1-11
        '1': '1.2.2', '2': '2.3.2', '3': '3.1.1', '4': '3.4.3', '5': '5.3.1',
        '6': '5.5.2', '7': '6.1.1', '8': '6.4.1', '9': '7.4.1', '10': '7.5.3',
        '11': '8.4.1',
        # CO 12-22
        '12': '1.3.1', '13': '2.2.3', '14': '2.3.1', '15': '3.2.3', '16': '3.5.4',
        '17': '4.2.2', '18': '4.2.2', '19': '5.4.3', '20': '5.6.4', '21': '5.2.1',
        '22': '5.5.2',
        # OS 23-32
        '23': '2.1.7', '24': '2.2.5', '25': '2.2.6', '26': '2.2.4', '27': '2.5.3',
        '28': '3.1.2', '29': '3.1.5', '30': '3.2.4', '31': '4.2.7', '32': '5.2.1',
        # CN 33-40
        '33': '2.1.2', '34': '3.4.1', '35': '1.1.4', '36': '4.2.2', '37': '4.2.5',
        '38': '5.2.2', '39': '5.3.5', '40': '6.5.2',
    },
    'mock10': {
        # DS 1-11
        '1': '7.2.2', '2': '2.3.4', '3': '3.3.2', '4': '4.2.2', '5': '5.2.1',
        '6': '5.3.1', '7': '6.4.4', '8': '7.2.3', '9': '7.3.2', '10': '8.3.1',
        '11': '8.5.1',
        # CO 12-22
        '12': '1.3.1', '13': '2.1.2', '14': '2.2.3', '15': '2.3.1', '16': '3.3.2',
        '17': '3.6.2', '18': '4.1.4', '19': '4.2.2', '20': '5.6.4', '21': '7.2.4',
        '22': '7.3.3',
        # OS 23-32
        '23': '1.3.4', '24': '2.1.6', '25': '2.2.2', '26': '2.3.4', '27': '2.5.4',
        '28': '3.2.4', '29': '3.1.3', '30': '4.2.8', '31': '4.3.3', '32': '5.2.1',
        # CN 33-40
        '33': '1.1.6', '34': '1.2.2', '35': '3.2', '36': '3.5.2', '37': '4.2.2',
        '38': '4.3.3', '39': '5.3.6', '40': '6.5.2',
    },
}


def main():
    out = json.loads(TARGET.read_text(encoding='utf-8'))
    assert set(KEEP) <= set(out), f'缺原有年份: {set(KEEP) - set(out)}'
    before = {k: out[k] for k in KEEP}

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

    # 原有五卷不允许被改动
    for k in KEEP:
        assert out[k] == before[k], f'原有年份被改动: {k}'
    out = {k: out[k] for k in KEEP + tuple(MAP)}
    text = json.dumps(out, ensure_ascii=False, indent=2) + '\n'
    TARGET.write_bytes(text.encode('utf-8'))
    assert TARGET.read_bytes() == text.encode('utf-8')
    print('OK', {k: len(v) for k, v in out.items()}, 'bytes', len(text.encode('utf-8')))


if __name__ == '__main__':
    main()
