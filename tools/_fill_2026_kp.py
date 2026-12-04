"""把 2026 真题的考点分析（kp）补进卷面 item，字段结构与 mock1019 一致。

选择题：原样搬 data/zt_kp.json 现成的 <sid>_zt2026_<i> 文本（40 题）。
大题：按 1019 卷面「考点 + 易错点」格式新写（7 题），依据本题干与解析。
写盘：indent=1 / LF / 无尾换行（zt_*.json 既有格式）。
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ZPATH = ROOT / "pwa/data/zt/zt_2026.json"
KPPATH = ROOT / "pwa/data/zt_kp.json"

SEC = '<div class="kp-sec"><b>考点</b>'
TRAP = '<div class="kp-sec"><b>易错点</b><span class="kp-trap">'
END = '</span></div>'

BIGQ_KP = {
    41: SEC + '大题·二叉搜索树查找最近关键字：BST 中序遍历序列递增，边遍历边维护全局最小差 min 与候选数组；差更小则更新 min 并清空候选，差相等则追加（满足条件者最多两个，分列 K 两侧）；序列中一旦结点值大于 K 且差值不再变小即可剪枝。时间 O(n)，除递归栈外只需常数额外空间。</div>'
        + TRAP + '①题目要求输出所有结点，不能只输出一个；②差相等必须一并收集；③剪枝条件是「差值开始变大」，不能见 data>K 就停；④标志位只终止递归回溯，别在中序前提前返回漏掉左子树。</span></div>',
    42: SEC + '大题·栈合法出栈序列：1,2,…,n 依次入栈，合法出栈序列共第 n 个卡特兰数 Cₙ；非法序列必含 312 模式——存在 i&lt;j&lt;k 使 Pⱼ&lt;Pₖ&lt;Pᵢ（Pᵢ 先出后，较晚入栈的 Pₖ 压在 Pⱼ 之上）。n=k 时以 1 开头与以 2 开头均为 Cₖ₋₁=M，总数 Cₖ=2(2k−1)M/(k+1)。</div>'
        + TRAP + '①312 模式方向别写成 213；②n=4 以 2 开头是 5 个，别把 1 开头与 2 开头的数量相加；③以 2 开头后，栈底 1 与待入栈的 3,…,k 重编号才是一一对应；④判定序列要按入栈顺序模拟，不能只看局部三元组。</span></div>',
    43: SEC + '大题·指令格式与立即数：按字节编址⇒主存单元 8 位，通用寄存器须容纳一个字⇒16 位；OP1 与 OP2 处在不同字段可同码，OP2 与 OP3 共用字段则不可同码；R 型加法 R2=ABCDH+F001H=9BCEH（按 2¹⁶ 取模），R9 不变。y=16x−5 四步：M[R15]→R0，左移 4 位，加 −5 的 16 位补码 FFFBH，存回 M[R15+2]（x、y 连续各占 2 字节）。</div>'
        + TRAP + '①主存单元宽度≠通用寄存器宽度；②同码判定看字段位置而非操作类型；③加法溢出按模 2¹⁶ 截取低 16 位；④−5 要写补码 FFFBH，不能写 0005H；⑤y 的地址是 R15+2 而非 R15+1。</span></div>',
    44: SEC + '大题·控制器控制信号：①②均为多路选择器；扩展器要区分 imm8 符号扩展、imm8 零扩展、offset12 符号扩展，故 ExtOp 至少 2 位。取指周期 PC 经 ALU 加 2、不写寄存器堆：MARsrc=0、ALUAsrc=0、ALUBsrc=01、RegWr=0；左移执行周期移位量送 ALU 的 B 端、结果按 rt 写回：ALUBsrc=10、RegWsrc=1、RegDst=1、RegWr=1。移位位数取自 IR[7:4]，与低 12 位扩展无关，故 ExtOp 可与 M 型取值相同。</div>'
        + TRAP + '①取指周期别误写 RegWr=1；②PC 增量是 +2 不是 +1（定长 16 位指令、按字编址）；③ALUBsrc 与 RegWsrc 是不同字段的两路选择；④左移量与 imm 用不同位段，别被 ExtOp 迷惑。</span></div>',
    45: SEC + '大题·优先级＋时间片轮转：仅时钟中断（10 ms）触发抢占检查；时间片 50 ms 用完回队优先级减 1，被更高优先级抢占则保持不变，同级先到先调度。10~220 ms 共 22 次时钟中断、7 次调度；首次调度 P2@10、P4@20、P1@90、P3@140 ms。时间片改 100 ms 后时间片到而切换减少，调度次数减少；中断间隔改 1 ms 后中断处理与调度检查更频繁，开销增大。</div>'
        + TRAP + '①进程到达不等于立即运行，仍要等时钟中断检查；②抢占不降优先级，只有时间片耗尽才减 1；③P1 在 225 ms 完成，末尾不额外计中断；④同级按入队先后，别按进程号排。</span></div>',
    46: SEC + '大题·混合索引 inode 与删除元数据：每块 4 KB、inode 128 B⇒每块 32 个；inode 号 1000 位于盘块 100+⌊1000/32⌋=131。偏移 21460 对应逻辑块 ⌊21460/4096⌋=5，5 个直接地址项只管逻辑块 0~4，逻辑块 5 走一级间接：inode 已在内存，只需读间接块＋数据块共 2 块。inode 表共 4096×32=131072 个 inode，最多存 131072 个文件。删非空目录 dir1 要先递归删 file：释放其数据块与间接块、清磁盘位示图、清 inode 1000 位、删 dir1 中的目录项；再释放 dir1 目录块、清 inode 201 位、删父目录 dir 中的目录项。</div>'
        + TRAP + '①inode 号从 0 编，块内偏移用整除而非取余；②直接项只有 5 个，逻辑块 5 已进入一级间接；③inode 已在内存就不再读 inode 块；④删除先文件后目录，位示图 0 表示空闲；⑤目录本身也占 inode 和数据块。</span></div>',
    47: SEC + '大题·TCP 连接/释放与窗口：三次握手，SYN+ACK 的确认号为 C 的 ISN+1=1001；收到确认后 cwnd 从 2 MSS 增至 3 MSS=1500 B，发送窗口取 min(cwnd,rwnd)=1000 B。四次挥手，C 最后收到 Si 的 FIN+ACK：seq=2001、ack_seq=3002、FIN=1（FIN 消耗一个序号）。2000 B 受 rwnd=1000 B 限制每轮最多 2 MSS，4 个段分 3 批，确认依次在 5/10/15/20 ms 到达，故 20 ms 时 C 确认文件已被完整接收。</div>'
        + TRAP + '①确认号是期望收到的下一字节序号，不是已收字节数；②cwnd 尚未触及慢启动阈值 8 MSS；③发送窗口取 cwnd 与 rwnd 的较小者；④FIN 与 SYN 各消耗一个序号；⑤最后一次挥手是服务器发 FIN+ACK 给客户端，别写成客户端的确认段。</span></div>',
}


def main():
    src = ZPATH.read_bytes()
    assert b"\r\n" not in src and not src.endswith(b"\n"), "zt_2026.json 格式变了，先确认写盘约定"
    z = json.loads(src.decode("utf-8"))
    kp = json.loads(KPPATH.read_text(encoding="utf-8"))

    n_choice = n_bigq = 0
    for it in z["items"]:
        key = f"{it['sid']}_zt2026_{it['i']}"
        if it.get("t") == 1:
            assert key in kp, f"缺现成考点分析: {key}"
            it["kp"] = kp[key]
            n_choice += 1
        else:
            assert it["i"] in BIGQ_KP, f"缺大题考点分析: {it['i']}"
            it["kp"] = BIGQ_KP[it["i"]]
            n_bigq += 1

    assert (n_choice, n_bigq) == (40, 7), (n_choice, n_bigq)
    out = json.dumps(z, ensure_ascii=False, indent=1).encode("utf-8")
    ZPATH.write_bytes(out)
    # 字节回比
    assert ZPATH.read_bytes() == out
    print(f"OK choice={n_choice} bigq={n_bigq} bytes={len(out)}")


if __name__ == "__main__":
    main()
