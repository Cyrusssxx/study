#!/usr/bin/env python3
"""UI 改动交付前自证：AI 先跑一次，把横向溢出 / 元素缺失抓完再交给用户截图确认。

用法（用 D:/python/python.exe，已装 playwright）：
  D:/python/python.exe tools/ui_selfcheck.py --paths quiz.html index.html
  D:/python/python.exe tools/ui_selfcheck.py --paths quiz.html --viewport 390x844
  D:/python/python.exe tools/ui_selfcheck.py --paths quiz.html --expect "quiz.html::#questionCard"

说明：
  - 自动起本地静态服务（根目录 pwa/，随机端口，跑完即关）。
  - 硬失败判定：横向溢出（scrollWidth - clientWidth > 1）、--expect 指定选择器未出现。
    JS 未捕获异常（pageerror）如实列出，默认可选 --strict-errors 才算失败。
  - 截图与 report.json 落在 archive/ui_selfcheck/<时间戳>/（已 gitignore），AI 应用 Read/ViewImage 自查截图。
  - 本脚本不替代用户用内置浏览器预览效果（12-04 规则不变），只减少低级返工。
"""
import argparse
import functools
import http.server
import json
import os
import sys
import threading
import time

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PWA_DIR = os.path.join(ROOT, "pwa")
CHROME_EXE = r"E:\deps_cache\ms-playwright\chromium-1223\chrome-win64\chrome.exe"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def parse_viewport(s):
    w, h = s.lower().split("x")
    return int(w), int(h)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--paths", nargs="+", default=["index.html", "quiz.html", "exam.html"],
                    help="相对 pwa/ 的页面路径，可带 query")
    ap.add_argument("--viewports", nargs="+", default=["1440x900"],
                    help="如 1440x900 390x844")
    ap.add_argument("--expect", nargs="*", default=[],
                    help="可选断言：page.html::css_selector（页面 URL 包含 page.html 时要求该选择器出现）")
    ap.add_argument("--settle", type=int, default=1200, help="加载后额外等待毫秒")
    ap.add_argument("--strict-errors", action="store_true", help="把 pageerror 也计为失败")
    args = ap.parse_args()

    handler = functools.partial(QuietHandler, directory=PWA_DIR)
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()

    out_dir = os.path.join(ROOT, "archive", "ui_selfcheck", time.strftime("%Y%m%d_%H%M%S"))
    os.makedirs(out_dir, exist_ok=True)

    from playwright.sync_api import sync_playwright

    results = []
    try:
        with sync_playwright() as p:
            kw = {"headless": True}
            if os.path.exists(CHROME_EXE):
                kw["executable_path"] = CHROME_EXE
            browser = p.chromium.launch(**kw)
            for vp in args.viewports:
                w, h = parse_viewport(vp)
                context = browser.new_context(viewport={"width": w, "height": h})
                for path in args.paths:
                    url = f"http://127.0.0.1:{port}/{path.lstrip('/')}"
                    page = context.new_page()
                    page_errors = []
                    page.on("pageerror", lambda e, lst=page_errors: lst.append(str(e)))
                    status = None
                    load_err = None
                    try:
                        resp = page.goto(url, wait_until="domcontentloaded", timeout=20000)
                        status = resp.status if resp else None
                        page.wait_for_timeout(args.settle)
                    except Exception as e:
                        load_err = str(e)

                    overflow = None
                    if not load_err:
                        try:
                            overflow = page.evaluate(
                                "document.documentElement.scrollWidth - document.documentElement.clientWidth"
                            )
                        except Exception as e:
                            load_err = f"measure failed: {e}"

                    missing = []
                    for rule in args.expect:
                        if "::" not in rule:
                            continue
                        key, sel = rule.split("::", 1)
                        if key in path and page.locator(sel).count() == 0:
                            missing.append(sel)

                    safe_name = "".join(c if c.isalnum() else "_" for c in path)[:40] or "index"
                    shot = os.path.join(out_dir, f"{safe_name}_{w}x{h}.png")
                    try:
                        page.screenshot(path=shot, full_page=False)
                    except Exception:
                        shot = None

                    fails = []
                    if load_err:
                        fails.append(f"加载异常: {load_err}")
                    if status and status >= 400:
                        fails.append(f"HTTP {status}")
                    if overflow is not None and overflow > 1:
                        fails.append(f"横向溢出 {overflow}px")
                    if missing:
                        fails.append(f"缺少元素: {missing}")
                    if args.strict_errors and page_errors:
                        fails.append(f"JS 异常: {page_errors[:2]}")

                    results.append({
                        "path": path, "viewport": f"{w}x{h}", "status": status,
                        "overflow_px": overflow, "page_errors": page_errors,
                        "missing": missing, "fails": fails, "screenshot": shot,
                    })
                    mark = "PASS" if not fails else "FAIL"
                    print(f"{mark} [{w}x{h}] {path} status={status} overflow={overflow}px"
                          f" page_errors={len(page_errors)} -> {shot}")
                    for f in fails:
                        print(f"     - {f}")
                    for pe in page_errors[:3]:
                        print(f"     ! pageerror: {pe}")
                    page.close()
                context.close()
            browser.close()
    finally:
        httpd.shutdown()

    with open(os.path.join(out_dir, "report.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    n_fail = sum(1 for r in results if r["fails"])
    print(f"\n汇总: {len(results) - n_fail}/{len(results)} 通过，报告与截图目录: {out_dir}")
    return 1 if n_fail else 0


if __name__ == "__main__":
    sys.exit(main())
