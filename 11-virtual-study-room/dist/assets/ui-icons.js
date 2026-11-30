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
    ],
    // 拍照打卡（极简相机）
    camera: [
      { tag: 'path', d: 'M4 8.5a2 2 0 0 1 2-2h2.2l1.4-2h4.8l1.4 2H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9z' },
      { tag: 'path', d: 'M12 16a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z' }
    ],
    // 评论区晒店（对话气泡）
    comment: [
      { tag: 'path', d: 'M5 6.5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6l-4 3v-3H7a2 2 0 0 1-2-2v-8z' }
    ],
    // 图鉴书本
    book: [
      { tag: 'path', d: 'M4.5 5.5A2.5 2.5 0 0 1 7 3h12.5v16.5H7a2.5 2.5 0 0 0-2.5 2.5V5.5z' },
      { tag: 'path', d: 'M4.5 18.5A2.5 2.5 0 0 1 7 16h12.5' }
    ],
    // 音量开启
    volume: [
      { tag: 'path', d: 'M5 9.5h3.5L13 5.5v13l-4.5-4H5v-5z' },
      { tag: 'path', d: 'M16.5 8.5a5 5 0 0 1 0 7' }
    ],
    // 静音
    mute: [
      { tag: 'path', d: 'M5 9.5h3.5L13 5.5v13l-4.5-4H5v-5z' },
      { tag: 'path', d: 'M16 9.5l4 5' },
      { tag: 'path', d: 'M20 9.5l-4 5' }
    ],
    // 撤销
    undo: [
      { tag: 'path', d: 'M9 7L4.5 11.5 9 16' },
      { tag: 'path', d: 'M4.5 11.5h10a5 5 0 0 1 0 10h-2.5' }
    ],
    // 星芒/自动排位
    sparkles: [
      { tag: 'path', d: 'M12 3.5l1.6 4.9 4.9 1.6-4.9 1.6L12 16.5l-1.6-4.9-4.9-1.6 4.9-1.6L12 3.5z' },
      { tag: 'path', d: 'M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z' }
    ],
    // 关闭
    close: [
      { tag: 'path', d: 'M6 6l12 12' },
      { tag: 'path', d: 'M18 6L6 18' }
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
