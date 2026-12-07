"""为冲刺题 166 题的 kp_analysis 注入置顶「要点」段（幂等）。

要点从现有「考点」段自动生成：取核心结论短句 + 答案，放在「考点」之前。
重跑时若已有 <b>要点</b> 则跳过，不会重复。

用法：D:/python/python.exe tools/inject_chongci_kp_dian.py
"""
import json
import re
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / 'pwa/data/chongci.json'
SEP = re.compile(r'[。；]')
ANSWER = re.compile(r'答案\s*([A-D]+)')
TAIL = re.compile(r'答案\s*[A-D（(]?[^。]*。?$')


def make_dian(kp: str):
    m = re.search(r'<b>考点</b>(.*?)(?=<div class="kp-sec"><b>易错点</b>|$)', kp, re.S)
    if not m:
        return None
    core = re.sub(r'<[^>]+>', '', m.group(1))
    ans = ANSWER.search(core)
    core = TAIL.sub('', core).strip()
    if '：' in core:
        head, rest = core.split('：', 1)
        core = head if len(head) >= 16 else rest
    segs = [s for s in SEP.split(core) if s.strip()]
    if not segs:
        return None
    first = segs[0].strip('，, ')
    if len(first) < 14 and len(segs) > 1:
        first = first + '；' + segs[1].strip('，, ')
    if not first:
        return None
    tail = f'（答案 {ans.group(1)}）' if ans else ''
    return f'<div class="kp-sec"><b>要点</b>{first}{tail}</div>'


def main():
    data = json.loads(DATA.read_text(encoding='utf-8'))
    n = 0
    for q in data['questions']:
        kp = q.get('kp_analysis') or ''
        if '<b>要点</b>' in kp:
            continue
        dian = make_dian(kp)
        if not dian:
            print(f"  {q['id']}: 未生成，跳过")
            continue
        q['kp_analysis'] = dian + kp
        n += 1
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n',
                    encoding='utf-8', newline='\n')
    print(f'注入 {n} 题要点')


if __name__ == '__main__':
    main()
