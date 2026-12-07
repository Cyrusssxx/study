"""按 tools/chongci_section_map.py 把冲刺166题的章/节/小节改到真实教材小节。

小节编号 → 中文名一律从 pwa/data/notes/<subj>_notes.json 反查，禁止手写名字。
幂等；写盘 indent2 + LF + 尾换行（题库口径）。
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from chongci_section_map import BY_NUMBER  # noqa: E402

DATA = ROOT / 'pwa/data/chongci.json'
NOTES = ROOT / 'pwa/data/notes'


def build_index():
    """(科目, 节号) -> (章名, 节名, 小节名)；节级 -> (章名, 节名, 节名)。"""
    exact = {}
    for subj in ('ds', 'co', 'os', 'cn'):
        d = json.loads((NOTES / f'{subj}_notes.json').read_text(encoding='utf-8'))
        for ch in d['chapters']:
            for sec in ch['sections']:
                sec_no = (sec['section'].split() or [''])[0]
                exact[(subj, sec_no)] = (ch['chapter'], sec['section'], sec['section'])
                for sub in sec.get('subsections', []):
                    sub_no = (sub['section'].split() or [''])[0]
                    exact[(subj, sub_no)] = (ch['chapter'], sec['section'], sub['section'])
    return exact


def main():
    idx = build_index()
    d = json.loads(DATA.read_text(encoding='utf-8'))
    changed = []
    for q in d['questions']:
        n = q['number']
        if n not in BY_NUMBER:
            raise SystemExit(f'题号 {n} 无小节映射')
        subj, code = BY_NUMBER[n]
        if q.get('origin_subject') != subj:
            raise SystemExit(f'Q{n} 科目不一致: 数据={q.get("origin_subject")} 映射={subj}')
        key = (subj, code)
        if key not in idx:
            raise SystemExit(f'Q{n} 小节 {code} 在 {subj} 笔记中不存在')
        ch, sec, sub = idx[key]
        trio = (ch, sec, sub)
        old = (q.get('chapter'), q.get('section'), q.get('subsection'))
        if old != trio:
            changed.append((n, old, trio))
        q['chapter'], q['section'], q['subsection'] = ch, sec, sub

    DATA.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n',
                    encoding='utf-8', newline='\n')
    print(f'questions={len(d["questions"])} changed={len(changed)}')
    for n, old, new in changed[:40]:
        print(f'Q{n}: {old[1]} | {old[2]}  ->  {new[1]} | {new[2]}')
    if len(changed) > 40:
        print(f'... 另有 {len(changed)-40} 题')


if __name__ == '__main__':
    main()
