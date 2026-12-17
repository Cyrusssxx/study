#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""给冲刺题库里 CO/CN/OS 的「冷门考点」题打标。

口径：该三级小节在 2009-2026 统考真题选择题中出现 <= 1 次（含从未考过）→ cold=true。
真题来源：papers.json（2009-2025）+ zt_2026.json 配合 zt_choice_chapter.json['2026'] 映射。
写入字段：cold (bool)、cold_freq (int, 真题出现次数)。仅 CO/CN/OS 写；DS 不写。
可重复运行：每次重算覆盖 cold/cold_freq。

用法：python tools/build_cold_tags.py [--apply]
"""
import json
import re
import sys
from collections import Counter

ROOT = "pwa/data"
SUBJECTS = ("co", "cn", "os")
THRESHOLD = 1  # <=1 次算冷门


def sec_num(s):
    m = re.match(r"([\d.]+)", s or "")
    return m.group(1) if m else None


def build_freq():
    # 四科题库 id -> 三级小节号
    bank = {}
    for subj in SUBJECTS:
        arr = json.load(open(f"{ROOT}/{subj}.json", encoding="utf-8"))
        qs = arr if isinstance(arr, list) else arr["questions"]
        for q in qs:
            bank[q["id"]] = sec_num(q.get("subsection") or q.get("section", ""))

    cnt = {subj: Counter() for subj in SUBJECTS}
    # 2009-2025：papers.json
    papers = json.load(open(f"{ROOT}/papers.json", encoding="utf-8"))["papers"]
    for y, paper in papers.items():
        if not y.isdigit():
            continue
        for subj in SUBJECTS:
            for tid in paper.get("choice", {}).get(subj, []):
                ss = bank.get(tid)
                if ss:
                    cnt[subj][ss] += 1
    # 2026：zt_2026.json 的 sid + zt_choice_chapter.json['2026'] 题号映射
    z26 = json.load(open(f"{ROOT}/zt/zt_2026.json", encoding="utf-8"))
    m26 = json.load(open(f"{ROOT}/zt_choice_chapter.json", encoding="utf-8"))["2026"]
    for item in z26["items"]:
        subj = item.get("sid")
        if subj not in SUBJECTS:
            continue
        meta = m26.get(str(item["i"]))
        if not meta:
            continue
        ss = sec_num(meta.get("subsection") or meta.get("section"))
        if ss:
            cnt[subj][ss] += 1
    return cnt


def main():
    apply = "--apply" in sys.argv
    cnt = build_freq()
    path = f"{ROOT}/chongci.json"
    data = json.load(open(path, encoding="utf-8"))
    tagged = {subj: [] for subj in SUBJECTS}
    for q in data["questions"]:
        subj = q.get("origin_subject")
        if subj not in SUBJECTS:
            continue
        ss = sec_num(q.get("subsection") or q.get("section", ""))
        freq = cnt[subj].get(ss, 0) if ss else 0
        cold = freq <= THRESHOLD
        if apply:
            q["cold"] = cold
            q["cold_freq"] = freq
        if cold:
            tagged[subj].append((q["number"], ss, freq))

    for subj in SUBJECTS:
        print(f"{subj}: 冷门 {len(tagged[subj])} 题")
        print("  ", sorted(tagged[subj]))

    if apply:
        s = json.dumps(data, ensure_ascii=False, indent=2)
        with open(path, "wb") as f:
            f.write((s + "\n").encode("utf-8"))
        b = open(path, "rb").read()
        print("写盘完成: CRLF=%d 尾换行=%s" % (b.count(b"\r\n"), b[-1:] == b"\n"))
    else:
        print("(dry-run，加 --apply 写盘)")


if __name__ == "__main__":
    main()
