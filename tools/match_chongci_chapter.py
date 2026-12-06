"""用字符二元组 TF-IDF 给冲刺题匹配最相近的既有题，借用其章节。
输出 _chongci_matched.json（供人工复核），不直接落库。
"""
import json, re, math, collections
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / '_chongci_raw.json'
OUT = ROOT / '_chongci_matched.json'
STOP = set('的了是在和与及对为不是可以下列叙述中正确的有个其而使则但或通过对于所示若均并如从到')


def toks(s):
    s = re.sub(r'\s+', '', str(s or ''))
    s = re.sub(r'[，。、；：（）()【】\[\]“”"\'？?！!]', '', s)
    grams = []
    for i in range(len(s) - 1):
        g = s[i:i + 2]
        if g[0] in STOP and g[1] in STOP:
            continue
        grams.append(g)
    return grams


def build(docs):
    df = collections.Counter()
    for d in docs:
        df.update(set(toks(d)))
    n = len(docs)
    return df, n


def vec(s, df, n):
    tf = collections.Counter(toks(s))
    v = {}
    for g, c in tf.items():
        idf = math.log((n + 1) / (df.get(g, 0) + 1)) + 1
        v[g] = (1 + math.log(c)) * idf
    norm = math.sqrt(sum(x * x for x in v.values())) or 1
    return {g: x / norm for g, x in v.items()}


def cos(a, b):
    if len(a) > len(b):
        a, b = b, a
    return sum(x * b.get(g, 0) for g, x in a.items())


def main():
    raw = json.loads(RAW.read_text(encoding='utf-8'))
    banks = {}
    for s in ['ds', 'co', 'os', 'cn']:
        d = json.loads((ROOT / 'pwa' / 'data' / f'{s}.json').read_text(encoding='utf-8'))
        banks[s] = d['questions']
    # 每科单独建索引
    idx = {}
    for s, qs in banks.items():
        docs = [(q.get('content', '') + ' ' + q.get('title', '') + ' ' +
                 ' '.join(q.get('options', {}).values()) + ' ' + str(q.get('explanation', ''))) for q in qs]
        df, n = build(docs)
        idx[s] = ([vec(d, df, n) for d in docs], df, n)
    out = []
    for q in raw['questions']:
        s = q['subject']
        src = q['content'] + ' ' + q['title'] + ' ' + ' '.join(q['options'].values())
        df, n = idx[s][1], idx[s][2]
        v = vec(src, df, n)
        best, score = None, 0
        for bq, bv in zip(banks[s], idx[s][0]):
            sc = cos(v, bv)
            if sc > score:
                best, score = bq, sc
        out.append({**q,
                    'chapter': best.get('chapter', '') if best else '',
                    'section': best.get('section', '') if best else '',
                    'match_id': best.get('id', '') if best else '',
                    'match_score': round(score, 3)})
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    for q in out:
        print(f"{q['number']:3d} {q['subject']} {q['match_score']:.3f} "
              f"{q['chapter'][:14]:14s} {q['section'][:24]:24s} | {q['title'][:30]}")


if __name__ == '__main__':
    main()
