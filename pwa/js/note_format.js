/* 笔记正文格式化：序号分行 / 例题卡片 / 长段分句。
 * 从 notes.html 抽出为共享脚本，notes 与 focus 共用同一套排版口径。
 * 纯展示层：不改 JSON、不改行号锚点所需的 data-fig。
 */
(function () {
    'use strict';

    // ---------- 笔记排版优化：序号分行 / 例题卡片 ----------
    const ENUM_MARK = '[①②③④⑤⑥⑦⑧⑨⑩⑪⑫]';
    const SPLIT_RE = new RegExp(
        '^(?=' + ENUM_MARK + ')|' +
        '(?<=^|[\\s\\u3000：；。，、！？:;])' +
        '(?=' + ENUM_MARK + '|（\\d+）|\\(\\d+\\)|\\d{1,2}(?:[.、．](?![0-9])))'
    );

    function stripTags(s) { return (s || '').replace(/<[^>]*>/g, ''); }

    function isExampleOpener(pHtml) {
        const text = stripTags(pHtml).trim();
        return /^(?:【\s*)?(?:例题\s*(?:[0-9０-９]+|[一二三四五六七八九十])?|经典例题\s*(?:[0-9０-９]+|[①-⑫])?|经典题|典例演算|例\s*[0-9０-９]+)/.test(text);
    }

    function isSolutionPara(pHtml) {
        const text = stripTags(pHtml).trim();
        if (!text) return false;
        return /^[①②③④⑤⑥⑦⑧⑨⑩⑪⑫]|^（[0-9０-９]+）|^\([0-9０-９]+\)|^解[：:]/.test(text);
    }

    function fmtExampleText(s) {
        return (s || '').replace(/<\/?b>/g, '')
            .replace(/([A-EＡ-Ｅ])\s*([.．、])(?=\s*[^\s<])/g, '<br>$1$2');
    }

    function buildExampleCard(parts) {
        const first = parts[0];
        const nm = stripTags(first).match(/^(?:【\s*)?(例题|经典例题|经典题|典例演算|例)\s*([0-9０-９]+|[一二三四五六七八九十]|[①-⑫])?/);
        const num = nm ? (nm[1] === '例' ? '例' + (nm[2] || '') : nm[1] + (nm[2] || '')) : '例题';
        let rest = first.replace(/^\s*<p\b[^>]*>\s*(?:<b[^>]*>\s*)?/, '');
        const bracketed = /^【/.test(rest);
        rest = rest.replace(/^(?:【\s*)?(?:例题\s*(?:[0-9０-９]+|[一二三四五六七八九十])?|经典例题\s*(?:[0-9０-９]+|[①-⑫])?|经典题|典例演算|例\s*[0-9０-９]+)\s*/, '');
        rest = bracketed
            ? rest.replace(/^[^】]*】/, '')
            : rest.replace(/^[·:：、]?\s*/, '');
        rest = rest.replace(/<\/p>\s*$/, '');
        let year = '';
        const ym = rest.match(/【[^】]*】/);
        if (ym) {
            year = '<span class="note-example-year">' + ym[0] + '</span>';
            rest = rest.replace(/\s*【[^】]*】/, '');
        }
        let expl = '';
        const explIdx = rest.search(/(?:推理|解析)[：:]/);
        if (explIdx >= 0) {
            expl = rest.slice(explIdx);
            rest = rest.slice(0, explIdx);
        }
        const ansify = s => s
            .replace(/<b>(选[A-EＡ-Ｅ])<\/b>/g, '$1')
            .replace(/(选)([A-EＡ-Ｅ])/g, '<b class="note-ans">$1$2</b>');
        const stem = fmtExampleText(rest);
        expl = ansify(fmtExampleText(expl));
        const steps = parts.slice(1).map(p => {
            const s = p.replace(/^\s*<p(?:\s+[^>]*)?>\s*/, '').replace(/\s*<\/p>\s*$/, '');
            const step = ansify(fmtExampleText(s));
            if (!step.trim()) return '';
            return '<p class="note-example-step">' + step + '</p>';
        }).join('');
        return '<div class="note-example">'
            + '<div class="note-example-head"><span class="note-example-num">' + num + '</span>'
            + year + '</div>'
            + '<p class="note-example-stem">' + stem + '</p>'
            + (expl ? '<p class="note-example-expl">' + expl + '</p>' : '')
            + (steps ? '<div class="note-example-steps">' + steps + '</div>' : '')
            + '</div>';
    }

    function wrapExamples(html) {
        const tokens = [];
        const pRe = /<p(?:\s+[^>]*)?>[\s\S]*?<\/p>/g;
        let last = 0, m;
        while ((m = pRe.exec(html))) {
            if (m.index > last) tokens.push(html.slice(last, m.index));
            tokens.push(m[0]);
            last = m.index + m[0].length;
        }
        if (last < html.length) tokens.push(html.slice(last));
        let out = '';
        for (let i = 0; i < tokens.length; i++) {
            const t = tokens[i];
            const isP = /^<p/.test(t) && /<\/p>$/.test(t);
            if (isP && isExampleOpener(t)) {
                const parts = [t];
                let j = i + 1;
                while (j < tokens.length && /^<p/.test(tokens[j]) && /<\/p>$/.test(tokens[j])
                       && isSolutionPara(tokens[j]) && !isExampleOpener(tokens[j])) {
                    parts.push(tokens[j]);
                    j++;
                }
                out += buildExampleCard(parts);
                i = j - 1;
            } else {
                out += t;
            }
        }
        return out;
    }

    function fmtNotes(html) {
        if (!html) return html;
        // 1) 内联序号（①②…、1.…、（1）…）单独成行
        html = html.replace(/<p>[\s\S]*?<\/p>/g, pt => {
            const inner = pt.slice(3, -4);
            if (!SPLIT_RE.test(inner)) return pt;
            const parts = inner.split(SPLIT_RE);
            let out = '', carry = '';
            parts.forEach((seg, i) => {
                seg = carry + seg; carry = '';
                seg = seg.replace(/^[\s\u3000]+/, '').replace(/[\s\u3000]+$/, '');
                if (!seg) return;
                // 段尾被切开的未闭合 <b> 移到下一段，避免出现 <b></p> 碎标签
                if (/<b>\s*$/.test(seg)) { carry = '<b>'; seg = seg.replace(/<b>\s*$/, ''); }
                if (!seg) return;
                out += i === 0 ? '<p>' + seg + '</p>' : '<p class="note-li">' + seg + '</p>';
            });
            return out || pt;
        });
        // 2) 例题段 → 结构化卡片（题目与全部解答步骤都包进框里）
        html = wrapExamples(html);
        // 3) 超长段落按全角分号（；）分行，避免整段挤成一坨（ASCII ; 不受影响）。
        //    例题卡片内的步骤段落（note-example-step）同样分行，保持类名以便解析按步展示。
        html = html.replace(/<p(?:\s+class="note-example-step")?>[\s\S]*?<\/p>/g, pt => {
            const isStep = /note-example-step/.test(pt);
            const inner = pt.slice(pt.indexOf('>') + 1, -4);
            if (/<(?:pre|table|ul|ol|li)\b|br\s*\/?>/i.test(inner)) return pt;
            const text = inner.replace(/<[^>]*>/g, '');
            if (text.length < 40 || !text.includes('；')) return pt;
            const parts = inner.split(/(?<=；)/);
            if (parts.length < 2) return pt;
            let out = '';
            parts.forEach((seg, i) => {
                seg = seg.replace(/^[\s\u3000]+/, '').replace(/[\s\u3000]+$/, '');
                if (!seg) return;
                if (isStep) out += '<p class="note-example-step">' + seg + '</p>';
                else out += i === 0 ? '<p>' + seg + '</p>' : '<p class="note-li">' + seg + '</p>';
            });
            return out;
        });
        // 4) 长代码片段（≥50字符）提升为独立代码块，短代码保持内联；段首尾空白修剪。
        html = html.replace(/<p[^>]*>[\s\S]*?<\/p>|<li>[\s\S]*?<\/li>/g, seg => {
            const m = seg.match(/^<([a-z]+)([^>]*)>/);
            if (!m) return seg;
            const tag = m[1], open = m[0], close = '</' + tag + '>';
            const inner = seg.slice(open.length, seg.length - close.length);
            if (tag === 'li' && /<(?:ul|ol|li)\b/.test(inner)) return seg;
            if (!/<code>[\s\S]*?<\/code>/.test(inner)) return seg;
            const pieces = inner.split(/(<code>[\s\S]*?<\/code>)/);
            let changed = false;
            const parts = pieces.map(piece => {
                const cm = piece.match(/^<code>([\s\S]*?)<\/code>$/);
                if (!cm) return piece;
                if (cm[1].replace(/<[^>]*>/g, '').length < 50) return piece;
                changed = true;
                return '\u0000' + cm[1] + '\u0001';
            });
            if (!changed) return seg;
            let out = '', buf = '';
            const flush = () => {
                let t = buf.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
                if (/<\/div>$/.test(out)) t = t.replace(/^[。；，、：:；]+/, '');
                if (t) out += open + t + close;
                buf = '';
            };
            for (const piece of parts) {
                if (piece.startsWith('\u0000')) { flush(); out += '<div class="code-block">' + piece.slice(1, -1) + '</div>'; }
                else buf += piece;
            }
            flush();
            return out;
        });
        return html;
    }

    window.fmtNotes = fmtNotes;
    window.wrapExamples = wrapExamples;
})();
