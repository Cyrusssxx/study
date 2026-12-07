"""重写冲刺题 166 题 kp_analysis 的置顶「要点」段（幂等、查重）。

要点来自「易错点」的判断句，不照抄「考点」首句，避免要点/考点重复。
重跑会先剥掉旧的要点段再重建，不会叠加。

用法：D:/python/python.exe tools/inject_chongci_kp_dian.py
"""
import json
import re
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / 'pwa/data/chongci.json'
DIV_RE = re.compile(r'<div class="kp-sec">[\s\S]*?</div>')
ANSWER = re.compile(r'答案\s*([A-D]+)')
TAIL = re.compile(r'答案\s*[A-D（(]?[^。]*。?$')
STRIP_HEAD = re.compile(r'^(?:别|不要|不能|注意|误区[：:]?|陷阱[：:]?|易错点[：:]?|错把|别把)')


def plain(s: str) -> str:
    return re.sub(r'<[^>]+>', '', s).strip()


def section(kp: str, label: str) -> str:
    for div in DIV_RE.findall(kp):
        if f'<b>{label}</b>' in div:
            return plain(div.split(f'<b>{label}</b>', 1)[1])
    return ''


def make_dian(kp: str):
    exam = section(kp, '考点')
    trap = section(kp, '易错点')
    if not exam or not trap:
        return None
    ans = ANSWER.search(exam)
    if not ans:
        return None

    clauses = []
    for part in re.split(r'[。；]', trap):
        c = part.strip('，, ；;。')
        c = STRIP_HEAD.sub('', c).strip('，, ：:')
        # 「把 X 误当 Y」是陷阱描述，不适合当要点；优先丢掉，取后面的正确判断
        if not c or re.match(r'^把.{0,20}误(?:当|作|认|当成)', c):
            continue
        if len(c) >= 6:
            clauses.append(c)
    if not clauses:
        return None

    # 查重：优先挑不在「考点」里原样出现的判断句
    fresh = [c for c in clauses if c not in exam and exam not in c]
    pool = fresh or clauses
    core = pool[0]
    if len(core) < 14 and len(pool) > 1:
        core = core + '；' + pool[1]

    dian = f'<div class="kp-sec"><b>要点</b>{core}（答案 {ans.group(1)}）</div>'
    return dian


def main():
    data = json.loads(DATA.read_text(encoding='utf-8'))
    n = 0
    for q in data['questions']:
        kp = q.get('kp_analysis') or ''
        # 先剥旧要点
        divs = [d for d in DIV_RE.findall(kp) if '<b>要点</b>' not in d]
        kp = ''.join(divs)
        dian = make_dian(kp)
        if not dian:
            print(f"  {q['id']}: 未生成，跳过")
            q['kp_analysis'] = kp
            continue
        q['kp_analysis'] = dian + kp
        n += 1
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n',
                    encoding='utf-8', newline='\n')
    print(f'重写 {n} 题要点')


if __name__ == '__main__':
    main()
