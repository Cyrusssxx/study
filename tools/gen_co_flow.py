#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 co_notes.json + 自绘配图生成计组流程图专页数据 co_flow.json。

- ISA 说明卡置顶：讲清作用、边界、从源程序到执行的完整流程。
- 其余收录讲义全部 61 张独立配图 + 2 张内联 figure，按章分组。
- 图标题 / 一句话顺序优先取 SVG 里的首两行文字，个别图手工覆盖。
- 写盘口径与 os_flow.json 一致：indent=1 / LF / 尾换行。
"""
import glob
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'pwa', 'data', 'notes', 'co_notes.json')
IMG_DIR = os.path.join(ROOT, 'pwa', 'img')
OUT = os.path.join(ROOT, 'pwa', 'data', 'co_flow.json')

ISA_CARDS = [
    (
        '4.1.1',
        'ISA 是什么：软件看得见的机器契约',
        '<p class="fl-tip">ISA（Instruction Set Architecture，指令集体系结构）是<b>软件与硬件的分界线</b>：'
        '编译器、汇编程序、操作系统按它生成机器码，CPU 必须按它解释执行并保证结果一致。</p>'
        '<ol class="fl-steps">'
        '<li><b>对上（软件）</b>：约定指令格式、操作码、寻址方式、通用寄存器、数据类型、'
        '存储编址、异常/中断与 I/O 端口等程序员可见的属性。</li>'
        '<li><b>对下（硬件）</b>：只规定「执行结果是什么」，不规定「怎么做」——'
        '不规定时钟周期、控制信号、加法器进位方式、单总线还是专用通路、微程序还是硬布线。</li>'
        '<li><b>同一 ISA，多种实现</b>：同一套机器码可以跑在不同微体系结构上，速度不同但运行结果相同。</li>'
        '<li><b>易错</b>：MAR / MDR / IR、暂存器 Y / Z、Cache 行数属于微体系结构，不是 ISA 规定的内容。</li>'
        '</ol>'
    ),
    (
        '1.2.4',
        'ISA 管什么：六类可见约定',
        '<ol class="fl-steps">'
        '<li><b>指令格式</b>：指令字长、操作码长度、地址码个数、扩展操作码。</li>'
        '<li><b>寻址方式</b>：立即、寄存器、直接、间接、相对、基址/变址、堆栈等，以及有效地址怎么算。</li>'
        '<li><b>寄存器与数据类型</b>：通用寄存器个数/位数、PC、标志寄存器；定点、浮点、字符的编码与长度。</li>'
        '<li><b>存储编址</b>：按字节/按字编址、地址空间大小、大端/小端、边界对齐。</li>'
        '<li><b>异常与中断</b>：哪些异常要报告给软件、返回点在哪、中断向量与屏蔽规则。</li>'
        '<li><b>I/O 视角</b>：端口地址空间、I/O 指令或统一编址的访存方式。</li>'
        '</ol>'
        '<p class="fl-tip">口诀：<b>看不见的就不归 ISA 管</b>。汇编指令写不出名字的部件，属于实现细节。</p>'
    ),
    (
        '5.2.1',
        '完整流程：从源程序到机器执行',
        '<ol class="fl-steps">'
        '<li><b>编译</b>：高级语言 → 汇编语言；变量名、语句结构逐步变成 ISA 认得的指令与寻址方式。</li>'
        '<li><b>汇编</b>：汇编语言 → 机器码；操作码、寄存器号、形式地址按 ISA 的指令格式编码。</li>'
        '<li><b>链接 / 装载</b>：解析符号地址并重定位，OS 建进程、把代码和数据装入主存；'
        '这一步由 OS/工具链完成，<b>不是 ISA 本身</b>，但生成的机器码必须符合 ISA。</li>'
        '<li><b>取指</b>：PC → MAR → 主存 → MDR → IR，同时 PC 增量指向下一条。</li>'
        '<li><b>译码 / 取操作数</b>：IR 操作码送控制器，寻址方式决定有效地址，按地址取操作数。</li>'
        '<li><b>执行</b>：ALU 运算 / 移位 / 转移 / 访存，结果写回寄存器或主存，标志位置位。</li>'
        '<li><b>中断检测</b>：每条指令末尾检查中断/异常；有则保护断点、转中断服务程序，返回后继续下一条。</li>'
        '</ol>'
        '<p class="fl-tip">ISA 卡在第 2 步与第 4 步之间：<b>机器码是 ISA 的语言，取指执行是 ISA 规定的行为</b>。</p>'
    ),
    (
        '5.3.4',
        '一条指令的硬件全流程：取指 → 间址 → 执行 → 中断',
        '<ol class="fl-steps">'
        '<li><b>取指周期（必有）</b>：PCout → MARin；发读命令；MDRout → IRin；PC 增量。</li>'
        '<li><b>间址周期（按需）</b>：若指令含间接寻址，按形式地址再次访存取出真实操作数地址。</li>'
        '<li><b>执行周期（必有）</b>：取操作数 → ALU/移位/比较 → 写回；控制信号由 IR 操作码 + 时序 + 标志共同决定。</li>'
        '<li><b>中断周期（按需）</b>：中断隐指令由硬件关中断、保存断点、转中断向量；软件再保存通用寄存器。</li>'
        '</ol>'
        '<p class="fl-tip">单总线里所有 <b>Xout / Xin 成对出现</b>，一拍只能送一个数；'
        'ALU 输入先锁 Y、输出先锁 Z。时钟周期 = 状态 → 组合逻辑 → 状态三段延迟之和。</p>'
    ),
]

CHAPTER_GROUPS = [
    ('1', '1 · 计算机系统概述'),
    ('2', '2 · 数据的表示与运算'),
    ('3', '3 · 存储系统'),
    ('4', '4 · 指令系统'),
    ('5', '5 · 中央处理器'),
    ('6', '6 · 总线'),
    ('7', '7 · 输入/输出系统'),
]

TITLE_OVERRIDE = {
    'img/co_fig_von_neumann.svg': '冯·诺依曼结构五大部件',
    'img/co_fig_mem_hierarchy.svg': '存储层次结构',
    'img/co_fig_cache_map.svg': 'Cache 三种映射方式',
    'img/co_fig_pipeline.svg': '五段流水线时空图',
    'img/co_fig_single_bus.svg': '单总线数据通路 · 部件与控制信号',
}

ORDER_OVERRIDE = {
    'img/co_fig_von_neumann.svg':
        '输入设备 → 存储器（程序与数据同存） → 运算器 / 控制器 → 输出设备；按地址顺序执行',
    'img/co_fig_pipeline.svg':
        'IF → ID → EX → MEM → WB 五段重叠；k 段流水 n 条指令共 k+n−1 个时钟周期',
    'img/co_fig_single_bus.svg':
        'PC/MAR/MDR/IR/GPRs/Y/Z 经三态门挂同一总线；Xout/Xin 成对，一拍只传一个数',
}


def sec_key(sec):
    return tuple(int(x) for x in sec.split('.'))


def load_notes():
    d = json.load(open(SRC, encoding='utf-8'))
    by_img = {}
    inline_by_sec = {}
    for ch in d.get('chapters', []):
        for s in ch.get('sections', []):
            for node in [s] + s.get('subsections', []):
                m = re.match(r'(\d+(?:\.\d+)*)', node.get('section', ''))
                if not m:
                    continue
                sec = m.group(1)
                h = node.get('html', '')
                for src in re.findall(r'<img[^>]*src="(img/co_[^"]+)"', h):
                    by_img.setdefault(src, sec)
                figs = re.findall(
                    r'<figure class="struct-fig[^"]*"[^>]*>[\s\S]*?</figure>', h)
                if figs:
                    inline_by_sec.setdefault(sec, []).extend(figs)
    return by_img, inline_by_sec


def svg_texts(path):
    s = open(path, encoding='utf-8').read()
    texts = []
    for t in re.findall(r'<text[^>]*>([\s\S]*?)</text>', s):
        t = html.unescape(re.sub(r'<[^>]+>', ' ', t))
        t = re.sub(r'\s+', ' ', t).strip()
        if t:
            texts.append(t)
    return texts


def image_item(src, sec):
    texts = svg_texts(os.path.join(ROOT, 'pwa', src))
    return {
        'n': TITLE_OVERRIDE.get(src) or (texts[0] if texts else os.path.basename(src)),
        'order': ORDER_OVERRIDE.get(src) or (texts[1] if len(texts) > 1 else ''),
        'sec': sec,
        'src': src,
    }


def main():
    by_img, inline_by_sec = load_notes()
    all_imgs = {'img/' + os.path.basename(p)
                for p in glob.glob(os.path.join(IMG_DIR, 'co_*'))}
    assert set(by_img) == all_imgs, (
        '配图与讲义引用不一致：缺 %s / 多 %s'
        % (sorted(all_imgs - set(by_img)), sorted(set(by_img) - all_imgs)))

    groups = [{'name': '0 · ISA：作用与完整执行流程', 'items': [
        {'n': title, 'order': 'ISA 说明卡 · 点节号跳回讲义', 'sec': sec, 'body': body}
        for sec, title, body in ISA_CARDS
    ]}]

    for prefix, gname in CHAPTER_GROUPS:
        items = [image_item(src, sec) for src, sec in by_img.items()
                 if sec.split('.')[0] == prefix]
        for sec, figs in inline_by_sec.items():
            if sec.split('.')[0] != prefix:
                continue
            for idx, fig in enumerate(figs):
                texts = [html.unescape(re.sub(r'<[^>]+>', ' ', t))
                         for t in re.findall(r'<text[^>]*>([\s\S]*?)</text>', fig)]
                texts = [re.sub(r'\s+', ' ', t).strip() for t in texts if t.strip()]
                items.append({
                    'n': (texts[0] if texts else sec + ' 内联流程图'),
                    'order': (texts[1] if len(texts) > 1 else '讲义内联流程图，点图放大'),
                    'sec': sec,
                    'inline': fig,
                })
        items.sort(key=lambda it: (sec_key(it['sec']), it['src'] if 'src' in it else ''))
        groups.append({'name': gname, 'items': items})

    n_img = sum(1 for g in groups for it in g['items'] if 'src' in it or 'inline' in it)
    n_body = sum(1 for g in groups for it in g['items'] if 'body' in it)
    data = {
        'title': '计算机组成原理 · 流程图速查',
        'subtitle': ('ISA 作用与全流程置顶 · 全部 %d 张讲义图解 + %d 张 ISA 说明卡'
                     ' · 按章归类 · 点图放大 / 点节号跳回讲义' % (n_img, n_body)),
        'groups': groups,
    }
    text = json.dumps(data, ensure_ascii=False, indent=1) + '\n'
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print('[完成] %s：%d 组 / %d 图 + %d 说明卡 / %d 字节'
          % (OUT, len(groups), n_img, n_body, len(text.encode('utf-8'))))


if __name__ == '__main__':
    main()
