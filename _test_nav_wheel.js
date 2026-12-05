// 顶栏滚轮横向滑动回归（2026-12-05）
//
// 需求：鼠标停在顶栏 .navbar 上滚滚轮，.nav-links 横向滚动；
// 只在溢出且还能滚时 preventDefault，到头 / 未溢出 / 收起态把滚轮还给页面。
//
// 用法：NODE_PATH=<workspace>/node_modules node _test_nav_wheel.js
const fs = require('fs');
const path = require('path');

let JSDOM = null, VirtualConsole = null;
try { ({ JSDOM, VirtualConsole } = require('jsdom')); } catch (e) { }
if (!JSDOM) { console.log('跳过：需要 jsdom'); process.exit(0); }

const ROOT = __dirname;
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5), name, ok ? '' : `→ 实际 ${JSON.stringify(got)} 期望 ${JSON.stringify(want)}`);
  ok ? pass++ : fail++;
}

const RAW = fs.readFileSync(path.join(ROOT, 'pwa/index.html'), 'utf8');
const COMMON = fs.readFileSync(path.join(ROOT, 'pwa/js/common.js'), 'utf8');
const html = RAW.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) =>
  /common\.js/.test(src) ? '<script>' + COMMON + '</script>' : '');

(async () => {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => { });
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://x.test/index.html',
    virtualConsole: vc,
    beforeParse(w) { w.alert = () => { }; w.confirm = () => true; w.scrollTo = () => { }; }
  });
  const w = dom.window, doc = w.document;
  // common.js 里顶栏初始化挂在 DOMContentLoaded，等事件跑完再测
  await new Promise(resolve => setTimeout(resolve, 0));
  const nav = doc.querySelector('.navbar');
  const links = doc.querySelector('.nav-links');
  check('顶栏与链接容器存在', !!nav && !!links, true);

  // jsdom 没有布局，手动模拟宽度
  function setMetrics(total, visible) {
    Object.defineProperty(links, 'scrollWidth', { configurable: true, value: total });
    Object.defineProperty(links, 'clientWidth', { configurable: true, value: visible });
  }
  function wheel(init, target) {
    const e = new w.WheelEvent('wheel', Object.assign({ bubbles: true, cancelable: true, deltaY: 0 }, init));
    (target || links).dispatchEvent(e);
    return e;
  }
  setMetrics(2000, 800);
  links.scrollLeft = 0;

  console.log('\n--- 一、基础滚动 ---');
  let e = wheel({ deltaY: 120 });
  check('向下滚 → 链接右移', links.scrollLeft, 120);
  check('溢出时拦截页面滚动', e.defaultPrevented, true);
  e = wheel({ deltaY: -40 });
  check('向上滚 → 链接左移', links.scrollLeft, 80);

  console.log('\n--- 二、边界与不拦截场景 ---');
  links.scrollLeft = 1920;
  e = wheel({ deltaY: 500 });
  check('右端到头夹到最大值', links.scrollLeft, 1200);
  check('到头时仍拦截本次（刚好滚到边界）', e.defaultPrevented, true);
  e = wheel({ deltaY: 200 });
  check('已到右端不再拦截，交还页面', e.defaultPrevented, false);
  links.scrollLeft = 0;
  e = wheel({ deltaY: -200 });
  check('已到左端不再拦截', e.defaultPrevented, false);
  check('到左端 scrollLeft 保持 0', links.scrollLeft, 0);
  setMetrics(800, 800);
  e = wheel({ deltaY: 120 });
  check('未溢出时不拦截', e.defaultPrevented, false);
  setMetrics(2000, 800);

  console.log('\n--- 三、修饰键 / 收起态 / 触控板 ---');
  e = wheel({ deltaY: 120, ctrlKey: true });
  check('Ctrl+滚轮（缩放）不拦截', e.defaultPrevented, false);
  check('Ctrl+滚轮不改滚动位置', links.scrollLeft, 0);
  e = wheel({ deltaY: 120, deltaX: 200 });
  check('横向分量更大时不拦截', e.defaultPrevented, false);
  links.scrollLeft = 0;
  nav.classList.add('is-collapsed');
  e = wheel({ deltaY: 120 });
  check('顶栏收起时不拦截', e.defaultPrevented, false);
  nav.classList.remove('is-collapsed');

  console.log('\n--- 四、滚轮单位 ---');
  links.scrollLeft = 0;
  e = wheel({ deltaY: 1, deltaMode: 1 });
  check('行模式 deltaY=1 → 16px', links.scrollLeft, 16);
  links.scrollLeft = 0;
  e = wheel({ deltaY: 1, deltaMode: 2 });
  check('页模式 deltaY=1 → 一屏宽', links.scrollLeft, 800);

  console.log('\n--- 五、监听位置 ---');
  check('监听挂在 .navbar（整条顶栏都能滚）', /nav\.addEventListener\('wheel'/.test(COMMON), true);
  check('passive:false 才能 preventDefault', /\{\s*passive:\s*false\s*\}/.test(COMMON), true);

  dom.window.close();
  console.log(`\n结果: ${pass} / ${pass + fail}` + (fail ? `，${fail} 项失败` : '，全部通过'));
  process.exit(fail ? 1 : 0);
})();
