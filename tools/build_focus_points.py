#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成「集合考点」数据：用户标记的薄弱考点 + 从四科笔记补全的讲义原文。

真源：
- 考点清单/薄弱原句：deepseek_markdown_20261209_f66574.md（用户手工提取）
- 补全内容：pwa/data/notes/<subj>_notes.json 里 source 对应的小节 html

用法：
    D:/python/python.exe tools/build_focus_points.py [--dry-run]
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NOTES = ROOT / 'pwa/data/notes'
OUT = ROOT / 'pwa/data/focus_points.json'

SUBJ_NAME = {'os': '操作系统', 'co': '计算机组成原理', 'cn': '计算机网络', 'ds': '数据结构'}

# 格式：subject | chapter | source（笔记中真实节/小节名） | 考点标题 | 薄弱原句
RAW = r'''
os|第1章 操作系统概述|1.3.2 处理机的双重工作模式|CPU 运行模式|
os|第1章 操作系统概述|1.3.3 中断和异常的概念|中断与异常|中断为外中断（异步，断点为下一条指令）；异常为内中断（同步，如缺页、系统调用）。
os|第1章 操作系统概述|1.3.4 系统调用|系统调用|用户态程序请求内核服务的唯一合法入口，会触发内中断陷入内核。
os|第1章 操作系统概述|1.3 操作系统的运行环境|程序的链接与装入|装入：绝对装入、可重定位装入（静态）、动态运行时装入（现代OS标配）；链接：静态链接、装入时动态链接、运行时动态链接。
os|第1章 操作系统概述|1.4 操作系统结构|操作系统结构|分层、模块化、宏内核（性能好，如Linux）、微内核（极稳定，性能差）、外核。核心概念：机制与策略分离。
os|第1章 操作系统概述|1.5 操作系统引导|操作系统引导|BIOS自检 → 读主引导记录（MBR，0号扇区）→ 找活动分区 → 加载引导程序 → 加载OS内核。
os|第1章 操作系统概述|1.6.1 虚拟机的基本概念|虚拟机|第一类（裸金属）、第二类（宿主架构）。核心机制：特权指令被 Hypervisor 拦截并陷入-模拟执行。
os|第2章 进程与线程|2.1.3 进程的内存映像|程序运行时内存映像与地址空间|从低到高：代码段(Text) → 数据段(Data) → BSS段 → 堆(Heap,向高地址长) → 共享库 → 栈(Stack,向低地址长) → 内核空间。
os|第2章 进程与线程|2.1.7 线程和多线程模型|线程的实现|KLT：内核可见，可多核并行，一个阻塞不影响其他，切换开销大；ULT：内核不可见，一阻塞全阻塞，无法多核并行，切换极快。
os|第2章 进程与线程|2.1.2 进程的组成|进程与线程的组织与控制|进程用PCB，线程用TCB。控制包括：创建、终止、阻塞、唤醒（均为系统调用）。
os|第2章 进程与线程|2.1.6 进程的通信|进程间通信|共享内存最快需配信号量；消息传递由内核转发适合跨网；管道半双工用内核缓冲区；信号异步通知仅传代号不传数据。
os|第2章 进程与线程|2.2.2 进程调度|调度的实现|调度程序、调度时机与调度方式（抢占式/非抢占式）；闲逛进程在就绪队列为空时运行，优先级为0；KLT由内核调度，ULT由库调度。
os|第2章 进程与线程|2.2.5 CPU调度算法|CPU调度算法|FCFS、SJF、SRTN、优先级、时间片轮转(RR)、多级反馈队列(MLFQ)。
os|第2章 进程与线程|2.2.6 多处理机调度|多处理机调度|负载均衡，处理器亲和性（软亲和/硬亲和）。
os|第2章 进程与线程|2.2.4 进程切换|上下文及其切换机制|保存现场、更新PCB、移入队列、选新进程、恢复现场。最大隐形开销是 Cache 和 TLB 失效。
os|第2章 进程与线程|2.3.2 实现临界区互斥的基本方法|同步互斥：软件与硬件实现|软件方法（Peterson等）、硬件方法（TestAndSet等）。
os|第2章 进程与线程|2.3.3 互斥锁|锁：自旋锁与互斥锁|自旋锁忙等待；互斥锁阻塞。
os|第2章 进程与线程|2.3.4 信号量|信号量 P/V 操作|P/V 操作既能互斥又能同步。
os|第2章 进程与线程|2.3.6 管程|条件变量|条件变量解决同步，必须配合锁使用，无记忆性（需用 while 防虚假唤醒）。
os|第3章 内存管理|3.1.1 内存管理的基本原理和要求|内存管理基本概念|逻辑地址空间与物理地址空间、地址变换（静态/动态重定位）、内存共享（共享可重入代码）、内存保护（上下界寄存器，硬件查）、内存分配与回收。
os|第3章 内存管理|3.1.2 连续分配管理方式|连续分配管理|单一连续分配、固定分区分配（内部碎片）、动态分区分配（外部碎片，需紧凑技术）。
os|第3章 内存管理|3.2.3 页框分配|页框分配与回收|分配策略：固定/可变分配；局部/全局置换。现代OS：可变+全局。
os|第3章 内存管理|3.2.4 页面置换算法|页置换算法|OPT（理想）、FIFO（Belady异常）、LRU（最近最久未使用）、CLOCK（最常用近似）、改进型CLOCK（优先淘汰A=0,M=0）。
os|第3章 内存管理|3.2.7 内存映射文件|内存映射文件 (mmap)|mmap，少一次拷贝，支持共享，按需调页。
os|第3章 内存管理|3.2.8 虚拟存储器性能影响因素|虚拟存储器性能|影响因素：缺页率、页面大小、物理页框数（防抖动）；改进：TLB、多级页表、写时复制。
os|第4章 文件管理|4.1.1 文件的基本概念|文件的基本概念|按名存取，数据+元数据。
os|第4章 文件管理|4.2.2 文件控制块和索引节点|文件元数据与索引节点 inode|inode记录属性（不含文件名）；目录项包含(文件名, inode号)。
os|第4章 文件管理|4.2.7 文件的操作|文件的操作|建立、删除、打开（将inode调入内存，不读数据）、关闭、读、写。
os|第4章 文件管理|4.2.9 文件保护|文件的保护|ACL 访问控制列表。
os|第4章 文件管理|4.1.3 文件的逻辑结构|文件的逻辑结构|无结构（流式）、有结构（顺序、索引、索引顺序）。
os|第4章 文件管理|4.2.6 文件的物理结构|文件的物理结构|连续分配（快，有碎片）、隐式链接（只支持顺序）、显式链接（FAT表，支持随机访问，耗内存）、索引分配（支持随机，多级索引）。
os|第4章 文件管理|4.2.1 目录的基本概念|目录的基本概念|目录也是文件。
os|第4章 文件管理|4.2.3 目录结构|树形目录|绝对路径、相对路径。
os|第4章 文件管理|4.2.4 目录的操作|目录的操作|创建、删除、查找（系统调用）。
os|第4章 文件管理|4.3.1 文件系统布局|文件系统的全局结构 (layout)|外存：引导块、超级块、inode区、数据区；内存：挂载表、打开文件表等。
os|第4章 文件管理|4.3.2 文件存储空间管理|外存空闲空间管理|空闲表法、空闲链表法、位示图法（常考计算）、成组链接法。
os|第4章 文件管理|4.3.3 虚拟文件系统（VFS）|虚拟文件系统 (VFS)|屏蔽底层差异，提供统一接口（4大对象）。
os|第4章 文件管理|4.3.4 文件系统挂载（mounting）|文件系统挂载 (mounting)|挂载到空目录，内存挂载表增加记录。
os|第5章 输入/输出管理|5.1.4 应用程序I/O接口|输入/输出应用程序接口|字符设备接口（按字节）、块设备接口（按块）、网络设备接口（Socket）、阻塞/非阻塞 I/O。
os|第5章 输入/输出管理|5.2.2 高速缓存与缓冲区|缓冲区管理|单缓冲、双缓冲、缓冲池。
os|第5章 输入/输出管理|5.2.3 设备分配与回收|设备分配与回收|静态分配、动态分配。
os|第5章 输入/输出管理|5.2.4 SPOOLing技术（假脱机技术）|假脱机技术 SPOOLing|用磁盘模拟独占设备为共享设备（如打印机）。
os|第5章 输入/输出管理|5.2.5 设备驱动程序接口|设备驱动程序接口|统一标准。
os|第5章 输入/输出管理|5.3.3 磁盘调度算法|磁盘结构与调度方法|FCFS、SSTF、SCAN（电梯）、C-SCAN（单向扫描）。磁盘包含磁道、扇区、柱面。
os|第5章 输入/输出管理|5.1.2 I/O控制方式|I/O 方式（查询/中断/DMA）|程序查询死等CPU100%；程序中断（硬件隐指令响应+处理+多重中断与屏蔽字）；DMA（周期挪用、停止CPU访存、交替访存）。
co|第3章 存储系统|3.2.2 非易失性存储器|Flash 存储器|非易失性，写前必须擦除整块。
co|第3章 存储系统|3.2.1 半导体随机存取存储器|SRAM / DRAM|SRAM快、不用刷新、用作Cache；DRAM集成度高、必须地址复用、用作主存。
co|第3章 存储系统|3.2.3 多模块存储器|多模块存储器|低位交叉编址（连续地址分布在多个模块，支持并行读取，看最低位/末位）。
co|第3章 存储系统|3.3.2 主存容量的扩展|主存和CPU之间的连接|位扩展、字扩展。
co|第3章 存储系统|3.5.5 Cache的一致性问题|Cache 写策略|全写法(Write Through)搭配非写分配(Not Write Allocate)；回写法(Write Back)搭配写分配(Write Allocate)。
co|第3章 存储系统|3.4.1 磁盘存储器|磁盘存储器|寻道时间 > 旋转延迟 > 传输时间。
co|第3章 存储系统|3.4.2 固态硬盘（SSD）|固态硬盘 (SSD)|无机械部件，快，有寿命限制。
co|第1章 计算机系统概述|1.2.4 计算机系统的层次结构与编程语言|编译器/汇编器/链接器|预处理 → 编译 → 汇编 → 链接。
co|第4章 指令系统|4.3.2 选择语句的机器级表示|选择结构的机器级表示|条件转移。
co|第4章 指令系统|4.3.3 循环语句的机器级表示|循环结构的机器级表示|往回跳。
co|第4章 指令系统|4.3.4 过程调用的机器级表示|过程（函数）调用的机器级表示|栈帧。
co|第5章 中央处理器|5.1.2 CPU的基本结构|CPU 的功能和基本结构|运算器+控制器+寄存器组。
co|第5章 中央处理器|5.2.1 指令执行的一般流程|指令执行过程|取指、译码、执行、访存、写回。
co|第5章 中央处理器|5.3.2 数据通路的组成|数据通路的功能和基本结构|操作元件（ALU等，无记忆）、状态元件（寄存器、PC等，有时钟）。
co|第5章 中央处理器|5.4.1 控制器的结构和功能|控制器的功能和工作原理|硬布线（快，RISC）、微程序（慢，CISC）。
co|第5章 中央处理器|5.5.2 异常和中断的分类|异常和中断机制|Fault、Trap、Abort，检测与响应断点位置差异。
co|第5章 中央处理器|5.6.4 流水线的冒险与处理|流水线冒险|结构、数据、控制冒险；Load-use 必须停顿1拍。
co|第5章 中央处理器|5.6.5 高级流水线技术|超标量和动态流水线|超标量、动态流水线。
co|第5章 中央处理器|5.7.1 SISD、SIMD、MIMD的基本概念|多处理器基本概念|SISD、SIMD、MIMD、向量处理器、硬件多线程、多核、共享内存多处理器(SMP)。
co|第6章 总线|6.1.3 总线的性能指标|总线性能指标|总线带宽。
co|第6章 总线|6.2.2 总线定时|总线事务和定时|同步定时/异步定时。
co|第7章 输入/输出系统|7.2.4 I/O端口及其编址|I/O 端口及其编址|统一编址看地址，独立编址看指令。
co|第7章 输入/输出系统|7.2.1 I/O接口的功能|I/O 接口（控制器）|功能和基本结构（无地址寄存器）。
cn|第1章 计算机网络体系结构|1.1.4 电路交换、报文交换与分组交换|数据报与虚电路|数据报与虚电路。
cn|第2章 物理层|2.1.1 基本概念|信道、信号、带宽、码元、波特、速率|比特率 = 波特率 × log₂(N)。
cn|第2章 物理层|2.1.3 编码与调制|编码与调制|曼彻斯特编码、QAM等。
cn|第2章 物理层|2.2.1 双绞线、同轴电缆、光纤与无线传输介质|传输介质|双绞线、同轴电缆、光纤与无线传输介质。
cn|第2章 物理层|2.2.2 物理层接口的特性|物理层接口的特性|机械、电气、功能、过程。
cn|第3章 数据链路层|3.3.1 检错编码|检错编码|奇偶校验、CRC。
cn|第3章 数据链路层|3.3.2 纠错编码|纠错编码（海明码）|2^k >= n+k+1。
cn|第3章 数据链路层|3.5.1 信道划分介质访问控制|信道划分|频分、时分、波分、码分多路复用（CDM）。
cn|第3章 数据链路层|3.5.2 随机访问介质访问控制|随机访问|ALOHA、CSMA、CSMA/CD（有线，最小帧长计算）、CSMA/CA（无线，解决隐藏站）。
cn|第3章 数据链路层|3.5.3 轮询访问：令牌传递协议|轮询访问：令牌传递|令牌传递协议。
cn|第3章 数据链路层|3.6.3 IEEE 802.11无线局域网|IEEE 802.11 无线局域网|802.11。
cn|第3章 数据链路层|3.6.4 VLAN基本概念与基本原理|VLAN|隔离广播域，跨VLAN需路由。
cn|第4章 网络层|4.1.1 异构网络互连|异构网络互联|异构网络互联。
cn|第4章 网络层|4.1.4 SDN的基本概念|SDN|控制平面与数据平面分离。
cn|第4章 网络层|4.4.1 路由算法|静态路由与动态路由|静态与动态。
cn|第4章 网络层|4.4.3 路由信息协议|RIP|只听邻居的（距离-向量）。
cn|第4章 网络层|4.4.4 开放最短路径优先协议|OSPF|绘制全图（链路状态）。
cn|第4章 网络层|4.4.5 边界网关协议|BGP|AS内部与AS之间。
cn|第4章 网络层|4.3.1 IPv6的特点|IPv6 的主要特点|128位，路由器不分片。
cn|第4章 网络层|4.3.3 IPv6地址|IPv6 地址|冒号十六进制。
cn|第4章 网络层|4.5.1 多播的概念|IP 组播|D类地址。
cn|第4章 网络层|4.6.2 移动IP通信过程|移动 IP 通信过程|归属代理、外地代理、隧道技术。
cn|第4章 网络层|4.7.3 路由表与分组转发|路由表与分组转发|最长前缀匹配原则。
cn|第5章 传输层|5.1.2 传输层的寻址与端口|传输层寻址与端口|端口号、套接字 (IP:Port)。
cn|第5章 传输层|5.1.3 无连接服务与面向连接服务|UDP vs TCP|UDP（数据报，不可靠） vs TCP（字节流，可靠）。
cn|第6章 应用层|6.1.1 客户/服务器模型（C/S）|网络应用模型 C/S 与 P2P|客户/服务器(C/S)模型、对等(P2P)模型。
cn|第6章 应用层|6.3.1 FTP工作原理|FTP 协议的工作原理|控制21贯穿全程，数据20临时。
cn|第6章 应用层|6.4.1 电子邮件系统的组成结构|电子邮件系统|发送用SMTP，接收用POP3/IMAP。
cn|第6章 应用层|6.5.2 HTTP协议|HTTP 协议|持续连接/非持续连接、流水线/非流水线。
ds|第7章 查找|7.4.2 B+树的基本概念|B+ 树的基本概念|数据全在叶子节点，叶子节点连成链表，支持极速范围查询；非叶子节点只存索引。
ds|第6章 图|6.2.3 十字链表|十字链表|专治有向图（入度出度）。
ds|第6章 图|6.2.4 邻接多重表|邻接多重表|专治无向图（一条边只存一次，防冗余）。
'''

def load_index():
    """source 名 → (subj, chapter, section, html)"""
    idx = {}
    for subj in SUBJ_NAME:
        d = json.loads((NOTES / f'{subj}_notes.json').read_text(encoding='utf-8'))
        for ch in d['chapters']:
            for s in ch['sections']:
                if s['section'] not in idx:
                    idx[s['section']] = (subj, ch['chapter'], s['section'], s.get('html', '') or '')
                for ss in s.get('subsections', []):
                    idx[ss['section']] = (subj, ch['chapter'], s['section'], ss.get('html', '') or '')
    return idx


def parse_rows():
    rows = []
    for line in RAW.strip().splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        parts = line.split('|')
        if len(parts) != 5:
            raise ValueError(f'字段数错误({len(parts)}): {line}')
        subj, chapter, source, title, weak = [p.strip() for p in parts]
        rows.append((subj, chapter, source, title, weak))
    return rows


def clean_html(html):
    """去掉真题引用块（页面另给出处入口），保留讲义原文与配图。"""
    html = re.sub(r'<div class="zt-ref">.*?</div>', '', html, flags=re.S)
    html = re.sub(r'\s{2,}', ' ', html)
    return html.strip()


def key_points(html):
    """从讲义原文的加粗重点里取前 4 条；无加粗的小节改取段落分句，保证每张卡片都有速记。"""
    out, seen = [], set()
    for raw in re.findall(r'<b>(.*?)</b>', html, flags=re.S):
        t = re.sub(r'<[^>]+>', '', raw)
        t = re.sub(r'\s+', ' ', t).strip(' ；;：:。，,')
        if not (6 <= len(t) <= 80) or t in seen:
            continue
        if re.match(r'^(图|表)[：:]', t) or re.search(r'\d{2,}', t) and len(t) < 15:
            continue
        if re.fullmatch(r'[\d\s一二三四五六七八九十①②③④⑤⑥⑦⑧⑨⑩]+', t):
            continue
        seen.add(t)
        out.append(t)
        if len(out) == 4:
            break
    if out:
        return out
    # 少数小节讲义没有加粗：按句拆段落，优先短句，仍然全部来自讲义原文。
    plain = re.sub(r'<[^>]+>', ' ', html)
    plain = re.sub(r'&nbsp;', ' ', plain)
    plain = re.sub(r'\s+', ' ', plain).strip()
    segs = [s.strip(' ；;：:，,') for s in re.split(r'[。；！？]', plain)]
    short = [s for s in segs if 8 <= len(s) <= 60 and s not in seen]
    long = [s[:60].rstrip('，,、 ') + '…' for s in segs if len(s) > 60]
    for s in (short + long):
        if s in seen:
            continue
        seen.add(s)
        out.append(s)
        if len(out) == 4:
            break
    return out


def build(dry=False):
    idx = load_index()
    rows = parse_rows()
    bad = [(r[2], r[3]) for r in rows if r[2] not in idx]
    if bad:
        for src, title in bad:
            print(f'[错误] 小节不存在: {src}  ({title})')
        sys.exit(1)
    wrong = [(r[0], r[2], idx[r[2]][0]) for r in rows if idx[r[2]][0] != r[0]]
    if wrong:
        for subj, src, real in wrong:
            print(f'[错误] 科目不符: {subj} / {src} 实为 {real}')
        sys.exit(1)

    subjects = []
    for subj in ('os', 'co', 'ds', 'cn'):
        srows = [r for r in rows if r[0] == subj]
        groups = []
        for r in srows:
            chapter = r[1]
            if not groups or groups[-1]['chapter'] != chapter:
                groups.append({'chapter': chapter, 'points': []})
            _, real_chapter, section, html = idx[r[2]]
            n = len(groups[-1]['points']) + 1
            body = clean_html(html)
            groups[-1]['points'].append({
                'id': f'{subj}-{len(groups)-1:02d}-{n:02d}',
                'title': r[3],
                'weak': r[4],
                'source': r[2],
                'section': section,
                'chapterReal': real_chapter,
                'keyPoints': key_points(body),
                'html': body,
            })
        subjects.append({'key': subj, 'name': SUBJ_NAME[subj], 'groups': groups})

    data = {
        'meta': {
            'title': '集合考点',
            'source': 'deepseek_markdown_20261209_f66574.md',
            'desc': '用户标记的薄弱考点；补全内容取自四科讲义原文，来源小节可点开核对。',
            'count': len(rows),
        },
        'subjects': subjects,
    }
    if dry:
        print(f'[dry-run] {len(rows)} 条考点，映射全部命中；四科分组 ' +
              ', '.join(f"{s['key']}={sum(len(g['points']) for g in s['groups'])}" for s in subjects))
        return
    text = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    OUT.write_bytes(text.encode('utf-8'))
    print(f'[完成] {OUT.relative_to(ROOT)}  {len(rows)} 条  {len(text.encode("utf-8"))} bytes')


if __name__ == '__main__':
    build('--dry-run' in sys.argv)
