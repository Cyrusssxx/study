# -*- coding: utf-8 -*-
"""对照官方 PDF OCR 文本，扫描 zt_2026.json 题干差异候选。只读，不改数据。"""
import json, re, html

ROOT = 'D:/_pdf26'
ocr = json.load(open(ROOT + '/ocr.json', encoding='utf-8'))
# 按题号聚合试卷页 OCR 文本
lines = []
for p in range(3, 17):
    lines.extend(ocr.get(str(p), {}).get('texts', []))
blob = '\n'.join(lines)

def norm(s):
    s = re.sub(r'<[^>]+>', ' ', s or '')
    s = html.unescape(s)
    s = re.sub(r'[\s\u200b\u200c\u200d\ufeff]', '', s)
    s = re.sub(r'[（）()【】\[\]，,。．.、；;：:？?！!“”"\'\-—_～~]', '', s)
    return s.lower()

nb = norm(blob)
bank = json.load(open('pwa/data/zt/zt_2026.json', encoding='utf-8'))
for x in bank['items']:
    q = norm(x.get('q', ''))
    if len(q) < 8: continue
    # 取题干首 20 字做锚点
    anchor = q[:18]
    hit = anchor in nb
    # 逐 6 字滑窗命中率
    grams = [q[i:i+6] for i in range(0, max(1, len(q)-6), 6)]
    cov = sum(1 for g in grams if g in nb) / len(grams) if grams else 0
    flag = 'OK  ' if cov > .8 else ('??? ' if cov > .4 else 'DIFF')
    print(f'{flag} {x["i"]:2d} cov={cov:.2f} anchor={hit} len={len(q):4d}')
