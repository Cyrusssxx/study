"""给 OS 4.2.6 / 4.2.10 两个超长小节加虚拟目录锚点。

只加 tocAnchors 元数据，不改正文 HTML、不改节号、不增删行。
锚点 label 展示在侧栏第三级；match 是正文 h4 的唯一前缀，运行时按前缀定位。
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, 'pwa', 'data', 'notes', 'os_notes.json')

ANCHORS = {
    '4.2.6 文件的物理结构': [
        {'label': '① 总览 / 三种分配对比', 'match': '六、文件物理结构总览与三种分配方式对比'},
        {'label': '② 连续分配', 'match': '七、连续分配'},
        {'label': '③ 链接分配：隐式 / FAT', 'match': '八、链接分配：隐式链接与显式链接（FAT）'},
        {'label': '④ 索引 / 多级 / 混合 + inode', 'match': '九、索引分配：单级、多级与混合索引'},
    ],
    '4.2.10 文件物理结构 · 十五维深度总结（重点）': [
        {'label': '① 三种分配 / 定位过程', 'match': '一、三种分配方式总览（常考对比，务必背熟）'},
        {'label': '② 插删访盘 / FCB 与 FAT', 'match': '二、插入 / 删除操作访问磁盘块次数（最少 / 最多）—— 必考计算'},
        {'label': '③ 最大长度计算', 'match': '四、文件最大长度的区别'},
        {'label': '④ 簇 / 位示图 / 综合题', 'match': '十三、空闲空间管理：位示图及其他方法'},
    ],
}


def main():
    raw = open(PATH, 'rb').read()
    data = json.loads(raw.decode('utf-8'))
    hit = 0
    for ch in data['chapters']:
        for sec in ch.get('sections', []):
            for sub in sec.get('subsections', []):
                name = sub.get('section', '')
                if name in ANCHORS:
                    sub['tocAnchors'] = [
                        {'label': a['label'], 'match': a['match']} for a in ANCHORS[name]
                    ]
                    hit += 1
    assert hit == len(ANCHORS), '目标小节数不符: %d' % hit

    out = (json.dumps(data, ensure_ascii=False, indent=1) + '\n').encode('utf-8')
    # 只改元数据：结构其余部分必须逐字节一致（除新增的 tocAnchors 片段）
    before = raw.decode('utf-8')
    after = out.decode('utf-8')
    assert before.count('"tocAnchors"') == 0
    assert after.count('"tocAnchors"') == 2
    for k in ('"section": "4.2.6 文件的物理结构"', '"section": "4.2.10 文件物理结构 · 十五维深度总结（重点）"'):
        assert before.count(k) == after.count(k) == 1
    open(PATH, 'wb').write(out)
    reread = open(PATH, 'rb').read()
    assert reread == out, '写盘字节回比失败'
    print('OK', len(raw), '->', len(out), 'anchors', hit)


if __name__ == '__main__':
    main()
