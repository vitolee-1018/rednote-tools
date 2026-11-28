// AUTO-SYNCED FROM shared/ui-icons.js — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
(function (global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  // 统一 24x24 极简高定线条图标集（stroke=currentColor，零外链、无限清晰适配任意 DPR）
  var ICON_PATHS = {
    // 保存到相册（圆角下载托盘 + 箭头）
    save: [
      { tag: 'path', d: 'M12 3.5v10.5' },
      { tag: 'path', d: 'M8 10.5l4 4 4-4' },
      { tag: 'path', d: 'M4.5 15.5v2.5a2.5 2.5 0 0 0 2.5 2.5h10a2.5 2.5 0 0 0 2.5-2.5v-2.5' }
    ],
    // 分享（流畅转发弧线箭头）
    share: [
      { tag: 'path', d: 'M15 4.5l5.5 5-5.5 5' },
      { tag: 'path', d: 'M20.5 9.5H11a6.5 6.5 0 0 0-6.5 6.5v3' }
    ],
    // 发笔记（精致笔记卡片 + 书写笔尖）
    note: [
      { tag: 'path', d: 'M12 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V12' },
      { tag: 'path', d: 'M18.2 3.8a1.9 1.9 0 0 1 2.7 2.7L12.6 14.8l-3.4.8.8-3.4 8.2-8.4z' }
    ],
    // 再来一局（环形顺时针刷新箭头）
    retry: [
      { tag: 'path', d: 'M20 12a8 8 0 1 1-2.35-5.66' },
      { tag: 'path', d: 'M20 4.5v4.5h-4.5' }
    ],
    // 排行榜（极简奖杯）
    trophy: [
      { tag: 'path', d: 'M8 4.5h8v5a4 4 0 0 1-8 0v-5z' },
      { tag: 'path', d: 'M8 6.5H5.5a1.5 1.5 0 0 0 0 3H8' },
      { tag: 'path', d: 'M16 6.5h2.5a1.5 1.5 0 0 1 0 3H16' },
      { tag: 'path', d: 'M12 13.5v4' },
      { tag: 'path', d: 'M8.5 19.5h7' }
    ],
    // 返回首页（极简小屋）
    home: [
      { tag: 'path', d: 'M4.5 10.5L12 4.5l7.5 6' },
      { tag: 'path', d: 'M6.5 9.5v9a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-9' }
    ]
  };

  function createIconElement(name, size) {
    var shapes = ICON_PATHS[name];
    if (!shapes || !document || typeof document.createElementNS !== 'function') return null;
    var px = size || 16;
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(px));
    svg.setAttribute('height', String(px));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');

    for (var i = 0; i < shapes.length; i += 1) {
      var def = shapes[i];
      var node = document.createElementNS(SVG_NS, def.tag);
      if (def.d) node.setAttribute('d', def.d);
      svg.appendChild(node);
    }
    return svg;
  }

  function hydrate(root) {
    var scope = root || document;
    if (!scope || typeof scope.querySelectorAll !== 'function') return 0;
    var slots = scope.querySelectorAll('[data-icon]');
    var count = 0;
    for (var i = 0; i < slots.length; i += 1) {
      var slot = slots[i];
      var name = slot.getAttribute('data-icon');
      var size = Number(slot.getAttribute('data-icon-size')) || 16;
      var svg = createIconElement(name, size);
      if (!svg) continue;
      slot.textContent = '';
      slot.appendChild(svg);
      count += 1;
    }
    return count;
  }

  global.RednoteIcons = {
    create: createIconElement,
    hydrate: hydrate,
    names: Object.keys(ICON_PATHS)
  };
}(window));
