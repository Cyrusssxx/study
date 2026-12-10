#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 os_notes.json 抽取精选流程/步骤配图，生成 OS 流程图专页数据 os_flow.json。

设计要点：
- 精选清单按「主题分组」组织，每条 = (图标识, 标题, 一句话顺序, 跳转节号)。
  图标识两种：'img/xxx.svg'(独立配图，直接引用路径) 或 'sec=2.2.4#0'(该节第 N 个内联 figure)。
- 独立图只存路径；内联图抽 <figure>…</figure> 原文存入 inline 字段——map.html 直接
  innerHTML 注入，复用 style.css 的 .struct-fig/.ctxsw-fig 着色与 lightbox 的放大委托，
  不生成任何新图片文件（SW 图片清单、fig 图集基线 259 均不受影响）。
- 写盘口径与 os_notes 一致：indent=1 / LF / 尾换行。
"""
import json
import re
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'pwa', 'data', 'notes', 'os_notes.json')
OUT = os.path.join(ROOT, 'pwa', 'data', 'os_flow.json')

# 精选清单：分组 -> [(图标识, 标题, 一句话顺序/用途, 跳转节号)]
GROUPS = [
    # 置顶贯通组：open 八步 → read/write 全链路 → close 十步 → 权限六问 → 两张贯通图
    ("0 · 贯通全链路：open → mmap → 缺页 → 落盘", [
        {"n": 'open() 八步完整流程（权限版 · 王道口径）', "order": 'trap 入核 → 逐级查目录 → 取 inode 号 → 定位磁盘 inode → 检查内存 inode 并按需读入 → 权限/类型检查 → 建/引用系统表项 → 建进程表项 → 返回 fd', "sec": "4.2.7", "body": '<ol class="fl-steps"><li><b>① 用户进程调用 open()</b>：trap 指令陷入内核，CPU 由用户态 → 内核态。</li><li><b>② 逐级查目录</b>：从根目录（或当前目录）开始逐级查目录项；目录项保存「文件名 → inode 号」。</li><li><b>③ 取 inode 号</b>：从目标目录项里取出索引节点号。</li><li><b>④ 定位磁盘 inode</b>：由 inode 号算出该文件在磁盘 inode 区的位置。</li><li><b>⑤ 检查内存 inode</b>：内存没有 → 把磁盘 inode 读入内存建立内存 inode；已有 → 直接复用并增加<b>内存 inode 引用计数 i_count</b>。它和系统表的「打开计数」是两个计数。</li><li><b>⑥ 检查权限 / 文件类型</b>：按 inode 的权限位 + open 传入的打开方式（只读 / 写入 / 读写）判断是否允许打开；不满足就直接失败返回，不建表项。</li><li><b>⑦ 建 / 引用系统打开文件表项</b>：全系统一张，存磁盘位置、文件大小、访问时间、<b>打开计数</b>；未找到则建项置 1，已存在则 +1。</li><li><b>⑧ 建进程表项并返回 fd</b>：进程表项存读/写指针、访问模式并指向系统表项；返回该项索引，即文件描述符 fd。</li></ol><p class="fl-tip">王道口径：<b>当前读/写指针、打开方式属于进程表项（每进程私有）</b>，不放系统表项。open 只把 FCB/inode 元信息调入内存，不读文件数据块；文件名不进打开文件表，打开后 read/write/lseek/close 全靠 fd。别和 I/O 软件层的「检查合法性」混：那里查请求本身能否执行，这里是进程的文件访问权限。另：有些辅导讲义把「文件偏移量 / 打开方式」画进系统表项，属另一套口径；王道教材把读/写指针与访问模式放进程表项，考试按王道记。</p>'},
        ("img/os_fig_read_write_chain.svg", "read()/write() 全链路：系统调用 → inode 块指针 → 页缓存 → 驱动 → 落盘", "trap 陷入内核 → 参数/权限检查 → fd 查两级打开文件表得 inode → 文件偏移换算逻辑块号 → inode 块指针得磁盘块号 → 查页缓存 → 设备独立性软件 → 驱动 → 控制器 → 磁盘 I/O → 中断唤醒 → 内核缓冲拷贝到用户 buf → 返回字节数；write 先改页缓存标脏再异步回写。", "5.2.6"),
        {"n": 'close() 十步完整流程（含 unlink 特例）', "order": 'trap 入核 → fd 查进程表 → 删进程表项 → 系统表引用计数−1 → 归零则释放系统表项 → 内存 inode 引用计数−1 → 必要时更新元数据 → 返回；已 unlink 仍打开的文件要等最后一个 close 才回收', "sec": "4.2.7", "body": '<ol class="fl-steps"><li><b>① 调用 close(fd)</b>：trap 入核，传入要关闭的文件描述符。</li><li><b>② 查进程打开文件表</b>：检查 fd 合法、文件处于打开状态，顺表项找到系统打开文件表项。</li><li><b>③ 删进程表项</b>：清除该 fd 对应项，<b>fd 被释放</b>，之后可重新分配。</li><li><b>④ 系统表项引用计数 −1</b>：一个系统表项可被多个 fd 共享。</li><li><b>⑤ 仍被引用则保留</b>：引用计数 &gt; 0 时保留系统表项及它指向的内存 inode。</li><li><b>⑥ 归零则释放系统表项</b>：释放其中保存的偏移量、打开方式，解除与内存 inode 的引用关系。</li><li><b>⑦ 内存 inode 引用计数 −1</b>：仍被引用就保留；无引用则释放，或继续留在 inode 缓存中。</li><li><b>⑧ 必要时更新元数据</b>：文件大小、时间、块信息等之后同步回磁盘；<b>close 本身不保证立即落盘</b>，要立即持久化用 fsync()。</li><li><b>⑨ 已 unlink 仍打开的文件</b>：链接计数虽已为 0，inode 与数据块仍保留；<b>最后一个进程 close 后才真正回收</b>。</li><li><b>⑩ 返回用户态</b>：close 成功返回，CPU 由内核态回到用户态。</li></ol><p class="fl-tip">三个计数别混：<b>系统表项引用计数</b>数的是「这次打开」被几个 fd 共享；<b>磁盘 inode 链接计数 count</b>数的是几个目录项指向它；<b>内存 inode i_count</b>数的是内核里还有多少结构在引用它。close 减系统表引用和 i_count，只有 unlink 才减链接计数。</p>'},
        {"n": '文件权限六问：纯内核软件机制，硬件不参与', "order": '存在 inode 权限位 → 内核创建时写入 → 内核每次 open/read/write 检查 → 内核态 → 必须走系统调用 → 硬件不参与', "sec": "4.2.7", "body": '<ol class="fl-steps"><li><b>权限存在哪？</b> inode 的权限位（Linux 里字段叫 i_mode；408 只要求知道 inode 存权限、类型等元数据）。</li><li><b>谁设置权限？</b> 内核——创建文件时按传入的 mode 参数写入 inode。</li><li><b>谁检查权限？</b> 内核——每次 open / read / write 时按权限位与打开方式检查。</li><li><b>运行在什么态？</b> 内核态；用户态程序碰不到 inode 本体。</li><li><b>需要系统调用吗？</b> 必须，用户程序无法绕过，只能经 trap 进入内核。</li><li><b>硬件参与吗？</b> <b>不参与</b>——文件权限是纯软件机制。</li></ol><p class="fl-tip">易混对照：内存保护由页表权限位交给 <b>MMU 硬件</b>检查；<b>文件访问权限由内核软件检查</b>。两者不在一个层。</p>'},
        ("img/os_fig_open_mmap_chain.svg", "从 open 到落盘：三层贯通全链路总览", "open 路径解析 → inode → fd；mmap 建 VMA、页表置空；首次访问缺页逐页调入；后续页表命中；脏页异步回写落盘。", "4.2.7"),
        ("img/os_fig_mmap_fault_seq.svg", "首次访问缺页：虚拟内存 + 文件系统 + 磁盘三层时序", "MMU 查页表未命中 → 查 VMA 算文件偏移 → inode 块指针定位盘块 → 页缓存 → 磁盘读入页帧 → 填页表 → 重写标脏。", "3.2.2"),
    ]),
    ("1 · 中断 · 异常 · 系统调用", [
        ("img/os_fig_dual_mode.svg", "用户态 ⇄ 内核态切换", "PSW 模式位唯一开关：系统调用/中断陷入内核，IRET 返回用户态", "1.3.2"),
        ("img/os_fig_int_type.svg", "中断/异常返回点", "故障回 i、自陷/外中断回 i+1、终止不返回", "1.3.3"),
        ("img/os_fig_syscall.svg", "系统调用四步", "传参 → Trap 陷入 → 查表执行 → IRET 返回", "1.3.4"),
        ("sec=1.5#0", "操作系统引导流程", "ROM BIOS → 磁盘引导块 → 装入 OS → 初始化 → 用户登录", "1.5"),
    ]),
    ("2 · 进程状态 · 创建撤销 · 调度切换", [
        ("img/os_fig_2_2_state.png", "进程五态转换", "创建→就绪→运行；运行↔就绪/阻塞；运行→终止（注意单向箭头）", "2.1.4"),
        ("img/os_fig_proc_ctrl.svg", "创建四步 / 撤销五步", "创建：申请PCB→分配资源→初始化→入就绪队列；撤销：检索→剥夺→释放→级联→回收PCB", "2.1.5"),
        ("sec=2.2.4#0", "进程切换六步", "保存PC/寄存器→更新PCB→选新进程→恢复上下文→切换地址空间→返回用户态", "2.2.4"),
        ("img/os_fig_mlfq.svg", "多级反馈队列", "新进程进1级；用完时间片未完则降级；高优先级可抢占低优先级", "2.2.5"),
        ("img/os_fig_sched_gantt.svg", "FCFS 与 SJF 甘特图", "同一组作业：先来先服务顺序 vs 短作业优先顺序，对照等待时间", "2.2.5"),
        ("sec=2.2.6#0", "多处理机调度", "单处理机队列 vs 多处理机：私有队列/公共队列、负载分配与亲和性", "2.2.6"),
        ("sec=2.2.6#1", "软亲和 vs 硬亲和", "软亲和＝调度器尽量保证（非强制、负载不均可换核）；硬亲和＝用户系统调用强制绑定（不可迁出绑定集合）", "2.2.6"),
    ]),
    ("3 · 同步互斥 · PV 经典问题", [
        ("img/os_fig_peterson.svg", "Peterson 算法", "flag[i]=true → turn=j → while(flag[j]&&turn==j) → 临界区 → flag[i]=false", "2.3.2"),
        ("img/os_fig_sem_state.svg", "信号量取值与排队", "wait 减1、signal 加1；S<0 时 |S| = 阻塞进程数", "2.3.4"),
        ("img/os_fig_pc_buffer.svg", "生产者-消费者", "empty=n、full=0、mutex=1；生产者 P(empty)→P(mutex)→放→V(mutex)→V(full)", "2.3.5"),
        ("img/os_fig_rw_count.svg", "读者-写者", "第一个读者 P(rw)、最后一个读者 V(rw)；mutex 保护 count", "2.3.5"),
        ("img/os_fig_precedence.svg", "前趋图转 PV", "一条边一个信号量：箭头尾执行完 V，箭头头开始前 P，初值 0", "2.4"),
    ]),
    ("4 · 死锁", [
        ("img/os_fig_deadlock_rag.svg", "资源分配图判死锁", "蓝实线=分配边、红虚线=请求边；单实例有环必死锁，多实例有环未必", "2.5.1"),
        ("img/os_fig_banker.svg", "银行家算法安全性检查", "Work=Available → 找 Need≤Work 的进程 → 收回其 Allocation → 循环至安全序列", "2.5.3"),
        ("img/os_fig_rag_reduce.svg", "资源分配图化简", "逐步消去只有分配边的进程节点，能全部消去则无死锁", "2.5.4"),
    ]),
    ("5 · 内存 · 地址变换 · 页面置换", [
        ("img/os_fig_3_8_paging.png", "基本分页地址变换", "页号查页表得块号 + 页内偏移；越界检查在查表前", "3.1.3"),
        ("img/os_fig_3_9_tlb.png", "快表 TLB 地址变换", "页号先查快表，命中直接拼物理地址；未命中查页表并写入快表", "3.1.3"),
        ("img/os_fig_3_18_segpaged.png", "段页式地址变换", "段号查段表得页表始址 → 页号查页表得块号 → 拼偏移（三次访存）", "3.1.4"),
        ("img/os_fig_3_20_pagereq.png", "请求分页地址变换", "查页表 → 缺页则中断 → 调页 → 更新页表 → 重访存", "3.2.2"),
        ("sec=3.2.2#0", "缺页处理流程", "查页表发现缺页 → 磁盘I/O调页 → 分配页框 → 修改页表 → 重新执行指令", "3.2.2"),
        ("img/os_fig_clock.svg", "CLOCK / NRU 置换", "环形扫描：A=1 清0放行（第二次机会），A=0 当场淘汰；改进型看修改位", "3.2.4"),
        ("img/os_fig_page_replace.svg", "页面置换手算过程", "按引用串逐格画页框状态，数缺页次数（FIFO/LRU/OPT 对照）", "3.2.4"),
    ]),
    ("7 · 文件与 I/O", [
        ("img/os_fig_fcb_inode.svg", "FCB 与索引节点", "目录项=文件名+inode号；inode 存元数据+数据块地址（加快目录检索）", "4.2.2"),
        ("img/os_fig_inode_lookup.svg", "查找 inode 全链路（五个细节合并）", "查找文件=查找目录项=查找FCB；目录项得inode号→读inode→地址项得盘块号→读数据块；地址项位数由磁盘总块数定；索引块≈页表；FAT目录项只存起始块号", "4.2.6"),
        ("img/os_fig_inode_flow.svg", "查找索引节点流程图（访存/访盘分界）", "查目录项得inode号是访存(0次读盘)；读inode本体是第1次读盘，地址项给盘块号；读数据块是第2次读盘。inode号≠inode本体，course在内存只省掉读目录块", "4.2.6"),
        ("img/os_fig_contig_alloc.svg", "连续分配", "目录项=起始块 b + 长度 n；第 i 块=b+i−1，1 次访盘；快但外部碎片 + 须预知长度", "4.2.6"),
        ("img/os_fig_implicit_link.svg", "隐式链接", "目录项=首块+末块；指针藏在盘块尾部，第 i 块要 i 次访盘；无外部碎片但只能顺序访问", "4.2.6"),
        ("img/os_fig_fat_alloc.svg", "显式链接 FAT", "目录项只给起始块；指针集中在内存 FAT，第 i 块内存循链 + 1 次读盘；FAT 大小=簇数×表项字节", "4.2.6"),
        ("img/os_fig_index_alloc.svg", "索引分配（单级/多级）", "目录项指向索引块；单级 2 次、每加一级多 1 次；最大文件=(块大小/块号字节)×块大小", "4.2.6"),
        ("img/os_fig_mixed_index.jpg", "混合索引分配", "目录项 → inode 的 10 个直接地址 + 一/二/三级间址 → 磁盘数据块；访问索引块本身也要访盘", "4.2.6"),
        ("sec=4.2.7#0", "open 打开文件五步（排序题高频）", "目录检索 → 提取 inode → 查/建系统表项 → 建进程表项 → 返回 fd；open 只把 FCB 调入内存，文件名不进打开文件表", "4.2.7"),
        ("sec=4.2.7#1", "两级打开文件表结构", "系统表（全局共享、存元数据+打开计数）↔ 进程表（私有读写指针/权限，指向系统表项）", "4.2.7"),
        {"n": '文件共享：硬链接 vs 符号链接', "order": '硬链接＝新目录项填同一 inode 号，count++；符号链接＝新 inode 存目标路径，count 不变', "sec": "4.2.8", "body": '<ol class="fl-steps"><li><b>硬链接</b>：在当前目录新建一个目录项（FCB），填入<b>同一个 inode 号</b>（例 67）；磁盘 inode 的<b>链接计数 count 由 1 变 2</b>。</li><li><b>硬链接删除</b>：删任一目录项 count−1；<b>count 归 0 且无进程打开</b>才回收 inode 和数据块。硬链接不能跨文件系统，普通用户不能对目录建硬链接。</li><li><b>符号链接</b>：新建一个<b>独立 inode</b>（例 20），文件类型是符号链接，内容只是目标路径（例 /home/bok/a.txt）；<b>目标 inode 的 count 不变</b>。</li><li><b>符号链接访问</b>：系统读出路径后再按路径解析一次；可跨文件系统、可对目录建；目标被删后链接悬空、访问失败。</li></ol><p class="fl-tip">一句话：<b>硬链接＝多个文件名指向同一 inode，count++；符号链接＝新 inode 存路径，count 不变</b>。它和 open 的系统表引用计数、内存 inode i_count 是三回事。</p>'},
        ("img/os_fig_group_link.svg", "成组链接法分配回收", "超级块存第一组栈；分配从栈顶取，取空时读入下一组索引块", "4.3.2"),
        ("img/os_fig_io_control.svg", "四种 I/O 控制方式", "程序直接控制(轮询)→中断驱动→DMA(块/不经CPU)→通道，CPU干预递减", "5.1.2"),
        ("img/os_fig_io_layer.svg", "I/O 软件四层", "用户层→设备独立性软件→设备驱动→中断处理；一次 write 下行、返回上行", "5.1.3"),
        ("img/os_fig_dev_alloc.svg", "设备分配寻访链", "SDT → DCT → COCT → CHCT，四张表逐级找到设备并建通道", "5.2.3"),
        ("img/os_fig_5_15_spool.png", "SPOOLing 假脱机", "输入井/输出井 + 输入/输出进程，把独占设备改造成虚拟共享设备", "5.2.4"),
        ("sec=5.2.6#0", "一次 I/O 操作举例", "用户请求→设备独立性软件→驱动写寄存器→设备完成→中断处理→返回", "5.2.6"),
    ]),
]


def load_nodes():
    d = json.load(open(SRC, encoding='utf-8'))
    # 返回 {节号前缀: [该节的 inline figure HTML 列表]}，节与子节都收
    by_sec = {}
    def walk(ch):
        for s in ch.get('sections', []):
            collect(s)
            for sub in s.get('subsections', []):
                collect(sub)
    def collect(s):
        sec = s.get('section', '')
        m = re.match(r'(\d+(?:\.\d+)*)', sec)
        if not m:
            return
        figs = re.findall(r'<figure class="struct-fig[^"]*"[^>]*>[\s\S]*?</figure>', s.get('html', ''))
        if figs:
            by_sec[m.group(1)] = figs
    for ch in d.get('chapters', []):
        walk(ch)
    return by_sec


def resolve(ident, by_sec):
    if ident.startswith('img/'):
        assert os.path.exists(os.path.join(ROOT, 'pwa', ident)), '缺图 ' + ident
        return {'src': ident}
    m = re.match(r'sec=([\d.]+)#(\d+)', ident)
    assert m, '无法识别图标识 ' + ident
    sec, idx = m.group(1), int(m.group(2))
    figs = by_sec.get(sec, [])
    assert idx < len(figs), '节 %s 没有第 %d 个内联图（共 %d）' % (sec, idx, len(figs))
    return {'inline': figs[idx]}


def main():
    by_sec = load_nodes()
    groups = []
    total = 0
    for gname, items in GROUPS:
        out_items = []
        for item in items:
            if isinstance(item, dict):
                one = dict(item)
            else:
                ident, title, order, sec = item
                one = {'n': title, 'order': order, 'sec': sec}
                one.update(resolve(ident, by_sec))
            out_items.append(one)
        total += len(out_items)
        groups.append({'name': gname, 'items': out_items})
    # 保留历史上手工追加的分组（如磁盘调度组）：不在精选清单里的原样带回，按旧顺序归并。
    if os.path.exists(OUT):
        with open(OUT, encoding='utf-8') as f:
            prev = json.load(f)
        names = {g['name'] for g in groups}
        groups += [g for g in prev.get('groups', []) if g['name'] not in names]
        prev_order = {g['name']: i for i, g in enumerate(prev.get('groups', []))}
        groups.sort(key=lambda g: prev_order.get(g['name'], 9999))
    total = sum(len(g['items']) for g in groups)  # 含手工保留分组
    data = {
        'title': '操作系统 · 流程图速查',
        'subtitle': '从讲义配图精选，按流程/顺序主题归类 · 共 %d 张 · 点图放大 / 点标题跳回讲义' % total,
        'groups': groups,
    }
    text = json.dumps(data, ensure_ascii=False, indent=1) + '\n'
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print('[完成] %s：%d 组 / %d 图 / %d 字节' % (OUT, len(groups), total, len(text.encode('utf-8'))))


if __name__ == '__main__':
    main()
