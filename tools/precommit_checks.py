#!/usr/bin/env python3
"""pre-commit 静态快检（不跑测试，目标 1 秒内）。

只拦截「机器能百分百判断、却一直在靠文字规则提醒 AI」的三类错误：
  1. 新增备份文件（文件名含 .bak，如 ds.bak_rename.json）
  2. 本次暂存改动的 JS/CSS【工作区文件】含 CRLF —— jsdom 测试读的是工作区，
     而仓库 .gitattributes 强制 eol=lf 会在 git add 时把 CRLF 归一成 LF，
     所以查暂存 blob 查不出，必须查工作区（sw.js 工作区本就 CRLF，豁免）。
  3. 暂存区 JSON 语法非法，或与 HEAD 中同文件的格式签名不一致
     （缩进宽度 / 换行 / 末尾有无换行 —— 防整文件被静默重写格式；
       因 eol=lf 归一，HEAD 与暂存 blob 可直接比对换行签名）

自测：python tools/precommit_checks.py --self-test （不触碰 git 暂存区）
"""
import json
import os
import subprocess
import sys

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")


def git_bytes(args):
    return subprocess.run(
        ["git"] + args, capture_output=True, check=True
    ).stdout


def cat_blobs(sha_list):
    """批量取 git blob 内容，返回 sha -> bytes。"""
    sha_list = [s for s in dict.fromkeys(sha_list) if s]
    if not sha_list:
        return {}
    payload = "".join(s + "\n" for s in sha_list).encode("ascii")
    out = subprocess.run(
        ["git", "cat-file", "--batch"], input=payload, capture_output=True, check=True
    ).stdout
    result = {}
    pos = 0
    for sha in sha_list:
        end = out.find(b"\n", pos)
        header = out[pos:end].split()
        pos = end + 1
        size = int(header[2])
        result[sha] = out[pos:pos + size]
        pos += size + 1
    return result


def staged_files():
    raw = git_bytes(["ls-files", "--stage", "-z"])
    staged = {}
    for entry in raw.split(b"\x00"):
        if not entry:
            continue
        meta, path_b = entry.split(b"\t", 1)
        parts = meta.split()
        if parts[2] != b"0":  # 跳过冲突态
            continue
        path = path_b.decode("utf-8", errors="replace")
        staged[path] = parts[1].decode("ascii")
    return staged


def head_files():
    r = subprocess.run(
        ["git", "rev-parse", "--verify", "HEAD"], capture_output=True
    )
    if r.returncode != 0:
        return {}
    raw = git_bytes(["ls-tree", "-r", "-z", "HEAD"])
    head = {}
    for entry in raw.split(b"\x00"):
        if not entry:
            continue
        meta, path_b = entry.split(b"\t", 1)
        parts = meta.split()
        if parts[1] != b"blob":
            continue
        head[path_b.decode("utf-8", errors="replace")] = parts[2].decode("ascii")
    return head


def added_paths():
    out = git_bytes(
        ["diff", "--cached", "--name-only", "--diff-filter=A", "-z"]
    )
    return {p.decode("utf-8", errors="replace") for p in out.split(b"\x00") if p}


def json_signature(raw):
    text = raw.decode("utf-8-sig")
    nl = raw.count(b"\n")
    crlf = raw.count(b"\r\n")
    if crlf and crlf == nl:
        newline_kind = "CRLF"
    elif not crlf and nl:
        newline_kind = "LF"
    elif not nl:
        newline_kind = "single-line"
    else:
        newline_kind = "mixed"
    # 单位缩进 = 所有非空行前导空格的最小正值（第 1 层必以 1 个单位缩进；
    # 不能取众数：深层嵌套行多会把众数拉成 5~7）。
    widths = []
    for line in text.splitlines()[1:]:
        if not line.strip():
            continue
        n = len(line) - len(line.lstrip(" "))
        if n > 0:
            widths.append(n)
    indent = min(widths) if widths else 0
    trailing_lf = raw.endswith(b"\n")
    return (newline_kind, indent, trailing_lf)


def check_worktree_eol(path, wt_bytes):
    """工作区 JS/CSS 换行检查（jsdom 测试读工作区）；sw.js 豁免。"""
    low = path.lower()
    if low in ("pwa/sw.js", "sw.js"):
        return []
    if (low.endswith(".js") or low.endswith(".css")) and wt_bytes is not None and b"\r\n" in wt_bytes:
        return [
            "工作区文件含 CRLF 换行（jsdom 测试按 \\n 匹配会挂，git add 归一 LF 掩盖了它）。"
            "请改用 Edit 工具写入，或 open(..., newline='\\n') 重存"
        ]
    return []


def check_blob(path, new_bytes, old_bytes, is_added):
    """纯函数：返回错误信息列表（空 = 通过）。"""
    errs = []
    low = path.lower()
    base = path.rsplit("/", 1)[-1]

    if is_added and ".bak" in base.lower():
        errs.append("新增备份文件不应入库（请显式列文件名 git add，勿用通配符）")

    if low.endswith(".json"):
        try:
            json.loads(new_bytes.decode("utf-8-sig"))
        except Exception as e:
            errs.append(f"JSON 语法非法：{e}")
            return errs
        if old_bytes is not None:
            try:
                s_old = json_signature(old_bytes)
                s_new = json_signature(new_bytes)
            except Exception:
                s_old = s_new = None
            if s_old and s_new and s_old != s_new:
                errs.append(
                    f"JSON 格式签名与 HEAD 不一致：HEAD={s_old[0]}/indent{s_old[1]}"
                    f"/尾换行{s_old[2]} -> 本次={s_new[0]}/indent{s_new[1]}/尾换行{s_new[2]}"
                    "（疑似整文件被重写格式；请按原格式重写）"
                )
    return errs


def run():
    staged = staged_files()
    head = head_files()
    added = added_paths()

    # 只检查本次有变化的文件（内容 sha 与 HEAD 不同，或新增）
    changed = [p for p, sha in staged.items() if head.get(p) != sha]
    interesting = [
        p for p in changed
        if p.lower().endswith((".json", ".js", ".css")) or ".bak" in p.rsplit("/", 1)[-1].lower()
    ]
    if not interesting:
        print("[precommit-checks] 无需检查的文件，通过")
        return 0

    shas = [staged[p] for p in interesting] + [head[p] for p in interesting if p in head]
    blobs = cat_blobs(shas)

    all_errs = {}
    for p in interesting:
        wt_bytes = None
        try:
            if os.path.isfile(p):
                with open(p, "rb") as f:
                    wt_bytes = f.read()
        except OSError:
            wt_bytes = None
        e = check_blob(
            p,
            blobs.get(staged[p], b""),
            blobs.get(head[p]) if p in head else None,
            p in added,
        ) + check_worktree_eol(p, wt_bytes)
        if e:
            all_errs[p] = e

    if all_errs:
        print("[precommit-checks] 拦截：暂存内容违反基础格式约束")
        for p, es in all_errs.items():
            for e in es:
                print(f"  - {p}: {e}")
        return 1
    print(f"[precommit-checks] {len(interesting)} 个文件通过")
    return 0


def self_test():
    lf_json = b'{\n  "a": 1,\n  "b": 2\n}\n'
    crlf_json = lf_json.replace(b"\n", b"\r\n")
    cases = [
        ("新增 .bak 应拦截", check_blob("pwa/data/x.bak_rename.json", lf_json, None, True), True),
        ("新增 LF 单行 JSON 应通过", check_blob("pwa/data/new.json", b'{"a":1}', None, True), False),
        ("JSON 格式一致应通过", check_blob("a.json", b'{\n  "a": 3\n}\n', lf_json, False), False),
        ("JSON LF 变 CRLF 应拦截", check_blob("a.json", crlf_json, lf_json, False), True),
        ("JSON 缩进被改应拦截", check_blob("a.json", b'{\n    "a": 3\n}\n', lf_json, False), True),
        ("JSON 语法坏应拦截", check_blob("a.json", b'{"a": ', None, True), True),
        ("工作区 JS CRLF 应拦截", check_worktree_eol("pwa/js/a.js", b"const a = 1;\r\n"), True),
        ("工作区 JS LF 应通过", check_worktree_eol("pwa/js/a.js", b"const a = 1;\n"), False),
        ("工作区 sw.js CRLF 豁免", check_worktree_eol("pwa/sw.js", b"const a = 1;\r\n"), False),
        ("已有 .bak 非新增不拦", check_blob("archive/b.json.bak_0901", lf_json, lf_json, False), False),
    ]
    failed = 0
    for name, errs, expect_fail in cases:
        ok = bool(errs) == expect_fail
        print(("PASS " if ok else "FAIL ") + name + (f"  -> {errs}" if errs else ""))
        failed += 0 if ok else 1
    print(f"self-test: {len(cases) - failed}/{len(cases)}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(self_test() if "--self-test" in sys.argv else run())
