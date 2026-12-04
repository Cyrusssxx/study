# -*- coding: utf-8 -*-
"""按官方 PDF 原文修正 2026 真题题干；只改指定题号的 q 字段。"""
import json, sys

PATH = 'pwa/data/zt/zt_2026.json'
# 官方原文转录（题号 -> 新 q）
FIX = {
 1: '<p>线性表 L 含有 n(n≥3) 个元素，采用顺序存储方式保存。在 L 中原有元素相对次序保持不变且仍有空闲存储空间的情况下，下列操作中，一定会移动多个元素的是（ ）。</p>\n<p>Ⅰ. 表头插入一个元素　　Ⅱ. 表头删除一个元素<br/>Ⅲ. 表尾插入一个元素　　Ⅳ. 表尾删除一个元素</p>',
 2: '<p>已知带头结点的双向链表 L 中含有 n(n≥3) 个元素，结点结构为 <code>[p2 | d | p1]</code>，其中 p2 和 p1 分别是指向其直接前驱和直接后继结点的指针，指针 head 指向头结点，指针 cu=head。现要将 L 各结点中的 p2 指针修改为指向 p1 所指结点的直接后继结点。当指针指向的结点不存在时，相应的指针值为 NULL。下列选项中，可以完成修改功能的是（ ）。</p>',
 3: '<p>若二叉树 T 的中序遍历序列为 b，e，d，f，c，a，g，层次遍历序列为 a，b，g，c，d，e，f，则 T 的后序遍历序列是（ ）。</p>',
 4: '<p>已知由 5 棵树组成的森林 F 中各棵树所含的结点个数分别是 2,3,4,5,7。若 F 中各棵树的排列次序任意，则与 F 对应的二叉树的高度至少是（ ）。</p>',
}

def main():
    raw = open(PATH, encoding='utf-8').read()
    d = json.loads(raw)
    want = set(int(x) for x in sys.argv[1:]) if len(sys.argv) > 1 else set(FIX)
    for it in d['items']:
        n = it['i']
        if n in want and n in FIX:
            it['q'] = FIX[n]
            print('FIX', n)
    out = json.dumps(d, ensure_ascii=False, indent=1, separators=(',', ': '))
    assert out != raw, 'no change'
    open(PATH, 'w', encoding='utf-8', newline='').write(out)
    assert open(PATH, encoding='utf-8').read() == out, 'writeback mismatch'
    print('written', len(raw), '->', len(out))

if __name__ == '__main__':
    main()
