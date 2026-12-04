"""给 OS/CN/DS/CO 中多主题长小节补虚拟三级目录锚点。

只加 tocAnchors 元数据，不改正文、不改节号、不加 .notes-sub。
各科目 notes JSON 的换行/尾换行约定不同，写前逐字节回比，确保无无关 diff。
"""
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# subject -> section 前缀 -> [{label, match}]，match 为正文标题的唯一前缀
ANCHORS = {
    'os': {
        '2.2.5 CPU调度算法': [
            {'label': '① FCFS / SJF / HRRN', 'match': '六、先来先服务（FCFS）调度算法'},
            {'label': '② RR / 优先级', 'match': '九、时间片轮转（RR）调度算法'},
            {'label': '③ 多级队列与反馈', 'match': '十一、多级队列与多级反馈队列调度算法'},
            {'label': '④ 算法总对比', 'match': '十三、算法特性总对比表'},
        ],
        '3.2.2 请求分页管理方式': [
            {'label': '① 页表机制', 'match': '1.页表机制（新增四个字段）'},
            {'label': '② 缺页中断', 'match': '2.缺页中断机构'},
            {'label': '③ 地址变换', 'match': '3.请求分页地址变换过程（完整步骤，重点）'},
            {'label': '④ 缺页处理流程', 'match': '4.缺页处理完整流程（重点）'},
        ],
        '3.2.4 页面置换算法': [
            {'label': '① OPT / FIFO', 'match': '1.OPT最佳置换算法'},
            {'label': '② LRU', 'match': '3.LRU最近最久未使用算法'},
            {'label': '③ CLOCK', 'match': '4.CLOCK（时钟）算法（NRU算法）'},
            {'label': '④ 手算典例', 'match': '四、手算典例：引用串7,0,1,2,0,3,0,4,2,3,0,3,2（物理块3）'},
        ],
        '4.3.2 文件存储空间管理': [
            {'label': '① 空闲表 / 空闲链表', 'match': '五、空闲表法与空闲链表法'},
            {'label': '② 位示图', 'match': '六、位示图法（重点）'},
            {'label': '③ 成组链接', 'match': '七、成组链接法（UNIX，重点）'},
        ],
        '5.3.3 磁盘调度算法': [
            {'label': '① FCFS / SSTF', 'match': '五、磁盘调度算法总览与FCFS、SSTF算法（必考手算）'},
            {'label': '② SCAN / LOOK', 'match': '六、SCAN（电梯）算法与LOOK算法（必考手算）'},
            {'label': '③ C-SCAN / C-LOOK', 'match': '七、C-SCAN、C-LOOK算法、五算法对比与综合真题（必考手算）'},
            {'label': '④ 减少旋转延迟', 'match': '八、减少旋转延迟与提高磁盘I/O速度的措施'},
        ],
    },
    'cn': {
        '3.4.1 流量控制与滑动窗口机制': [
            {'label': '① 流量控制', 'match': '流量控制'},
            {'label': '② 滑动窗口', 'match': '滑动窗口'},
            {'label': '③ GBN / SR', 'match': 'GBN 细节'},
            {'label': '④ 协议对比', 'match': '三种可靠传输协议对比（必背表格）'},
            {'label': '⑤ 窗口上限 / 利用率', 'match': '窗口上限（原理，必考）'},
        ],
        '5.3.3 TCP连接管理': [
            {'label': '① 三次握手', 'match': '三次握手'},
            {'label': '② 四次挥手', 'match': '四次挥手'},
            {'label': '③ 四种计时器', 'match': 'TCP 四种计时器（对比记忆）'},
        ],
        '6.5.2 HTTP协议': [
            {'label': '① 报文 / 方法', 'match': 'HTTP 报文'},
            {'label': '② 状态码', 'match': '状态码'},
            {'label': '③ Cookie / Session', 'match': '无状态与 Cookie/Session'},
            {'label': '④ 代理与缓存', 'match': '代理服务器与缓存'},
            {'label': '⑤ 版本演进 / RTT', 'match': 'HTTP 版本演进'},
        ],
    },
    'ds': {
        '8.6.1 内部排序算法的比较': [
            {'label': '① 核心指标对比', 'match': '二、核心指标精细对比：关键字比较次数与元素移动次数'},
            {'label': '② 比较次数推算', 'match': '二·补：比较次数逐条推算（考试按这个口径给数）'},
            {'label': '③ 结论速查', 'match': '关键结论速查'},
        ],
    },
    'co': {
        '5.6.4 流水线的冒险与处理': [
            {'label': '① 结构冒险', 'match': '① 结构冒险（资源冲突）'},
            {'label': '② 数据冒险', 'match': '② 数据冒险（数据相关）'},
            {'label': '③ 控制冒险', 'match': '③ 控制冒险（控制冲突）'},
        ],
    },
}

HEAD_RE = re.compile(r'<(h[1-5])[^>]*>(.*?)</\1>', re.S)
ADV_RE = re.compile(r'<p class="adv-h"[^>]*>(.*?)</p>', re.S)


def norm(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', s or ''))).strip()


def serialize(data, crlf, tail):
    s = json.dumps(data, ensure_ascii=False, indent=1)
    if crlf:
        s = s.replace('\n', '\r\n')
    if tail:
        s += '\r\n' if crlf else '\n'
    return s.encode('utf-8')


def main():
    for subject, mapping in ANCHORS.items():
        path = os.path.join(ROOT, 'pwa', 'data', 'notes', subject + '_notes.json')
        raw = open(path, 'rb').read()
        crlf = b'\r\n' in raw
        tail = raw.endswith(b'\r\n') if crlf else raw.endswith(b'\n')
        data = json.loads(raw.decode('utf-8'))
        assert serialize(data, crlf, tail) == raw, subject + ' 序列化回比失败'

        hit = set()
        for ch in data['chapters']:
            for sec in ch.get('sections', []):
                for sub in sec.get('subsections', []):
                    name = sub.get('section', '')
                    for prefix, anchors in mapping.items():
                        if not name.startswith(prefix):
                            continue
                        assert name not in hit, subject + ' 目标重复 ' + name
                        hit.add(name)
                        src = sub.get('html', '')
                        hs = [norm(m.group(2)) for m in HEAD_RE.finditer(src)]
                        hs += [norm(m.group(1)) for m in ADV_RE.finditer(src)]
                        for a in anchors:
                            assert any(h.startswith(a['match']) for h in hs), \
                                subject + ' ' + name + ' 锚点未命中: ' + a['match']
                        sub['tocAnchors'] = [
                            {'label': x['label'], 'match': x['match']} for x in anchors
                        ]
        assert hit == set(mapping), subject + ' 目标小节缺失: ' + str(set(mapping) - hit)

        out = serialize(data, crlf, tail)
        if out == raw:
            print('SKIP', subject, '已写入')
            continue
        open(path, 'wb').write(out)
        assert open(path, 'rb').read() == out, subject + ' 写盘回比失败'
        print('OK', subject, len(raw), '->', len(out), 'sections', len(hit),
              'anchors', sum(len(v) for v in mapping.values()),
              'CRLF' if crlf else 'LF', 'tail' if tail else 'no-tail')


if __name__ == '__main__':
    main()
