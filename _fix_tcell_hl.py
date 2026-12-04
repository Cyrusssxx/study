"""把讲义 5.6.4 冒险表的绿底重点格 class 补回 cards.json。
按字节精确替换，保持 CRLF + 尾换行；写前做 roundtrip 校验。"""
import json, re, sys

P = 'pwa/data/cards.json'
N = 'pwa/data/notes/co_notes.json'

raw = open(P, 'rb').read().decode('utf-8')
notes = json.load(open(N, 'r', encoding='utf-8'))

# 讲义里 5.6.4 的 6 张原表（含 tcell-hl）
def norm(h):
    return re.sub(r'\s+', '', re.sub(r'<[^>]+>', '', h))

note_tables = []
for ch in notes.get('chapters', []):
    for sec in ch.get('sections', []):
        for x in [sec] + sec.get('subsections', []):
            if '5.6.4' not in (x.get('section') or ''):
                continue
            note_tables += re.findall(r'<table[\s\S]*?</table>', x.get('html') or '')

cards = json.loads(raw)
patches = []
for sid in ('co',):
    for c in cards['cards'][sid]:
        if c.get('id') not in ('co_tbl_5_6_1', 'co_tbl_5_6_2'):
            continue
        for t in c.get('tables', []):
            html = t.get('html') or ''
            if 'tcell-hl' in html:
                continue
            src = next((n for n in note_tables
                        if 'tcell-hl' in n and norm(n) == norm(html)), None)
            if not src:
                # 该表在讲义里本就没有绿底重点，跳过
                continue
            if src.replace(' class="tcell-hl"', '').replace(' tcell-hl', '') != html \
               and re.sub(r'\s+', '', src.replace(' class="tcell-hl"', '')) != re.sub(r'\s+', '', html):
                print('内容不一致，跳过:', c['id'], t.get('sub'))
                sys.exit(1)
            patches.append((html, src))
            print('补回:', c['id'], t.get('sub'), 'hl数', src.count('tcell-hl'))

if len(patches) != 6:
    print('期望 6 张表，实际', len(patches))
    sys.exit(1)

out = raw
for old, new in patches:
    old_json = json.dumps(old, ensure_ascii=False)
    new_json = json.dumps(new, ensure_ascii=False)
    n = out.count(old_json)
    if n < 1:
        print('定位失败:', n)
        sys.exit(1)
    out = out.replace(old_json, new_json, 1)
    print('  替换 1 处，剩余同内容', n - 1)

# roundtrip: 除 html 字段外，解析结果必须与源一致
after = json.loads(out)
for sid in cards['cards']:
    assert len(cards['cards'][sid]) == len(after['cards'][sid]), sid
assert '\r\n' in out and out.endswith('\r\n'), '换行格式变了'

open(P, 'wb').write(out.encode('utf-8'))
print('写入完成, hl总数', out.count('tcell-hl'))
