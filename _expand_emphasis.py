"""为 104 张专题表扩充双色重点词：蓝 emphasis（要记住的术语）+ 红 warn（易错/陷阱）。
规则保守：只提取短术语（2-18字），排除长句；红词优先从错答/常错列抽否定短语。
保持 compare_extra.json indent2+LF+尾换行。"""
import json, re

P = 'pwa/data/compare_extra.json'
data = json.load(open(P, 'r', encoding='utf-8'))

# 蓝色重点：高频考试术语白名单（跨表通用）
BLUE_TERMS = [
    'MMU', 'TLB', 'OS', 'RAW', 'WAR', 'WAW', 'Cache', 'RAM', 'ROM', 'CPU', 'I/O', 'DMA',
    'FCB', 'inode', 'FAT', 'PCB', 'PSW', 'SPOOLing', 'CSMA/CD', 'CIDR', 'NAT', 'OSPF', 'RIP', 'BGP',
    'AOV', 'AOE', 'B+', 'KMP', 'VLIW', 'RISC', 'CISC', 'ISA',
    '页表项', '页表', '缺页', '异常', '中断', '陷阱', '自陷', '系统调用', '地址转换', '有效位',
    '物理块号', '逻辑地址', '物理地址', '虚拟地址', '快表', '重执行', '断点', '现场',
    '数据旁路', '转发', '分支预测', '气泡', '停顿', '阻塞', '结构相关', '数据相关', '控制相关',
    '目录项', '索引节点', '数据块', '访盘', '访存', '文件路径', '当前目录',
    '临界区', '死锁', '饥饿', '抖动', '工作集', '置换', '调度', '同步', '互斥',
    '信号量', '管程', '时间片', '响应比', '周转时间', '带权周转',
    '邻接表', '邻接矩阵', '败者树', '并查集', '红黑树', '拓扑排序', '哈夫曼', '堆排序',
    '稳定排序', '时间复杂度', '空间复杂度', '散列', '冲突处理',
    '拥塞控制', '流量控制', '滑动窗口', '慢开始', '拥塞避免', '快重传', '快恢复',
    '三次握手', '四次挥手', '子网划分', '分片', 'MTU', '检验和', '确认号', '序号',
    '数据帧', '冲突域', '广播域', '争用期', '最短帧长',
    '微程序', '微指令', '微命令', '控制存储器', '硬布线', '数据通路', '总线', '控制总线', '数据总线',
    '指令周期', '机器周期', '时钟周期', '寻址方式', '立即数', '符号扩展', '溢出',
    '中断向量', '中断响应', '中断处理', '优先级', '设备独立性', '驱动程序',
]

# 红色易错：陷阱/否定固定短语
RED_TERMS = [
    '不等于', '并不是', '并非', '不属于', '不由', '不是', '别以为', '错误', '错在', '误区',
    '注意', '陷阱', '易错', '常错', '只有当', '才能', '先后', '颠倒', '越权', '无效',
    '不会', '不能', '无需', '不必', '只解', '不适用', '相反', '混淆', '别混',
    '误判', '误认', '误当', '多算', '少算', '错在', '常错', '关键', '唯一', '必须',
]


def clean(s):
    return str(s or '').strip()


def has(text, word):
    return word in text


def expand(t):
    rows = t.get('rows') or []
    heads = t.get('headers') or []
    cells = [clean(c) for r in rows for c in r]
    all_text = ' '.join(cells)
    blue = set(t.get('emphasis') or [])
    red = set(t.get('warn') or [])

    # 1) 白名单术语：正文出现即纳入
    for term in BLUE_TERMS:
        if has(all_text, term) and len(term) >= 2:
            blue.add(term)
    # 2) 红词：固定易错短语
    for term in RED_TERMS:
        if has(all_text, term):
            red.add(term)
    # 3) 每个"考点/事项/动作"列的行首词（短词条）纳入蓝词
    for r in rows:
        if not r:
            continue
        first = clean(r[0])
        if 2 <= len(first) <= 16 and not re.search(r'[，。；：？（）\n]', first):
            blue.add(first)

    # 去重：红词优先，蓝词里与红词重复的删掉
    blue -= red
    # 过滤过长或含换行的词
    blue = {w for w in blue if 2 <= len(w) <= 18 and '\n' not in w}
    short_ok = {'比', '先', '后', '≠'}
    red = {w for w in red if (1 <= len(w) <= 12) and (len(w) >= 2 or w in short_ok)}

    # 4) 易错表额外标红"对比/差异"信号词，照用户截图（"比""不等于"标红）
    if t.get('tag') == '易错':
        for term in ('比', '多于', '少于', '多一次', '少一次', '先', '后', '≠', '并非',
                     '前提', '否则', '只在', '仅限', '一旦', '仍然'):
            if has(all_text, term) and len(term) >= 1:
                red.add(term)

    t['emphasis'] = sorted(blue, key=lambda x: (-len(x), x))
    t['warn'] = sorted(red, key=lambda x: (-len(x), x))


for t in data['tables']:
    expand(t)

out = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
open(P, 'w', encoding='utf-8', newline='\n').write(out)

n_b = sum(len(t['emphasis']) for t in data['tables'])
n_r = sum(len(t['warn']) for t in data['tables'])
print('表数', len(data['tables']), '蓝词', n_b, '红词', n_r)
print('平均蓝', round(n_b / len(data['tables']), 1), '平均红', round(n_r / len(data['tables']), 1))
for tid in ('co_pipeline_hazard', 'cn_layer_device', 'os_vmem_responsibility'):
    t = next(x for x in data['tables'] if x['id'] == tid)
    print(tid, '蓝', len(t['emphasis']), '红', len(t['warn']), t['warn'])
