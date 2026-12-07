# -*- coding: utf-8 -*-
"""为 11 套模拟卷 517 题的 kp 注入置顶「要点」段（幂等、查重）。

要点来自「易错点」的判断句，不照抄「考点」首句：
  1. 剥 ①-⑩ 编号，保留「不能/不要/别」等否定词（本身就是警示型要点）；
  2. 丢掉「把 X 误当 Y」这类陷阱描述；
  3. 优先挑不在考点原文里原样出现的句子；
  4. 选择题带「（答案 X）」，大题不带。

顺手压缩考点段末尾重复的「答案X。答案X。」（历史生成瑕疵）。
写回 indent=1 / LF / 无尾换行，与既有模拟卷一致。
用法：D:/python/python.exe tools/inject_mock_kp_dian.py [--dry-run]
"""
import json
import re
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / 'pwa/data/zt'
DIV_RE = re.compile(r'<div class="kp-sec">[\s\S]*?</div>')
ANSWER = re.compile(r'答案\s*([A-D]+)')
NUM_RE = re.compile(r'^[①②③④⑤⑥⑦⑧⑨⑩\d]+[、.]?\s*')
LABEL_RE = re.compile(r'^(?:易错点|注意|误区|陷阱)[：:]?\s*')
WRONG_RE = re.compile(r'^把.{0,20}误(?:当|作|认|当成)')
DUP_ANS = re.compile(r'(答案\s*[A-D][。.])\s*\1\s*$')
DIV_TAIL = re.compile(r'(</div>)\s*$')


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
    clauses = []
    for part in re.split(r'[。；]', trap):
        c = part.strip('，, ；;。')
        c = NUM_RE.sub('', c)
        c = LABEL_RE.sub('', c).strip('，, ：:')
        if not c or WRONG_RE.match(c):
            continue
        if len(c) >= 6:
            clauses.append(c)
    if not clauses:
        return None
    fresh = [c for c in clauses if c not in exam and exam not in c]
    pool = fresh or clauses
    core = pool[0]
    if len(core) < 14 and len(pool) > 1:
        core = core + '；' + pool[1]
    tail = f'（答案 {ans.group(1)}）' if ans else ''
    return f'<div class="kp-sec"><b>要点</b>{core}{tail}</div>'


def clean_exam(kp: str):
    """压缩考点段末尾完全重复的答案字母（如「答案B。答案B。」）。"""
    def fix(m):
        body = m.group(0)
        tail = DIV_TAIL.search(body)
        if not tail:
            return body
        inner = body[:tail.start()]
        plain_inner = DUP_ANS.sub(r'\1', inner)
        return plain_inner + body[tail.start():]
    return DIV_RE.sub(lambda m: fix(m) if '<b>考点</b>' in m.group(0) else m.group(0), kp)


def main():
    dry = '--dry-run' in sys.argv
    files = sorted(DATA.glob('zt_mock*.json'))
    print('卷数', len(files))
    tot = made = dedup = 0
    for f in files:
        data = json.loads(f.read_text(encoding='utf-8'))
        changed = 0
        for it in data['items']:
            kp = it.get('kp') or ''
            if not kp:
                continue
            tot += 1
            # 幂等：先剥旧要点
            divs = [d for d in DIV_RE.findall(kp) if '<b>要点</b>' not in d]
            stripped = ''.join(divs)
            if stripped != kp:
                dedup += 1
            clean = clean_exam(stripped)
            if clean != stripped:
                dedup += 1
            dian = make_dian(clean)
            if not dian:
                it['kp'] = clean
                continue
            it['kp'] = dian + clean
            made += 1
            changed += 1
        print(f.name, f'{len(data["items"])}题 要点{changed}')
        if not dry:
            text = json.dumps(data, ensure_ascii=False, indent=1)
            f.write_bytes(text.encode('utf-8'))  # LF + 无尾换行
    print('合计', tot, '生成要点', made, '旧要点/重复答案清理', dedup, 'DRY' if dry else 'WRITE')


if __name__ == '__main__':
    main()
