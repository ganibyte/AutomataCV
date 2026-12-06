/**
 * AutomataCV — Application Controller & Visualizations
 * Pure Vanilla JS (zero external dependencies except optional pdf.js CDN for PDF upload).
 */
(function () {
  'use strict';

  var lastResult = null;
  var currentLabModel = null;
  var currentLabView = 'minDfa'; // 'minDfa' | 'dfa' | 'nfa'
  var traceState = {
    steps: [],
    stepIndex: -1,
    timerId: null,
    input: '',
    accepted: false
  };

  // ---------------------------------------------------------------------------
  // Safe DOM Helpers & Toast
  // ---------------------------------------------------------------------------

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, durationMs) {
    try {
      var container = $('toast-container');
      if (!container) return;
      var toast = document.createElement('div');
      toast.className = 'toast';
      toast.textContent = message;
      container.appendChild(toast);
      setTimeout(function () {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, durationMs || 3000);
    } catch (err) {
      console.error('Toast error:', err);
    }
  }

  function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () { showToast('Copied: ' + text); },
          function () { fallbackCopy(text); }
        );
      } else {
        fallbackCopy(text);
      }
    } catch (err) {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('Copied: ' + text);
    } catch (err) {
      showToast('Copy failed — please copy manually');
    }
  }

  // ---------------------------------------------------------------------------
  // 1. Animated Automata Network Background (<canvas id="bg">)
  // ---------------------------------------------------------------------------

  function initBackgroundCanvas() {
    try {
      var canvas = $('bg');
      if (!canvas || !canvas.getContext) return;
      var ctx = canvas.getContext('2d');
      var width = 0;
      var height = 0;
      var nodes = [];
      var mouse = { x: -9999, y: -9999 };
      var rafId = null;
      var NODE_COUNT = 38;
      var LINK_DIST = 145;

      function resize() {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
      }

      function createNodes() {
        nodes = [];
        for (var i = 0; i < NODE_COUNT; i++) {
          nodes.push({
            x: Math.random() * width,
            y: Math.random() * height,
            vx: (Math.random() - 0.5) * 0.45,
            vy: (Math.random() - 0.5) * 0.45,
            r: 2 + Math.random() * 2.2
          });
        }
      }

      function draw() {
        if (document.hidden) {
          rafId = null;
          return;
        }
        ctx.clearRect(0, 0, width, height);

        var isLight = document.documentElement.getAttribute('data-theme') === 'light';
        var nodeColor = isLight ? 'rgba(8, 145, 178, 0.45)' : 'rgba(34, 211, 238, 0.5)';
        var lineBase = isLight ? '124, 58, 237' : '56, 189, 248';

        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i];
          // Subtle mouse interaction
          var dxm = n.x - mouse.x;
          var dym = n.y - mouse.y;
          var distM = Math.sqrt(dxm * dxm + dym * dym);
          if (distM > 0 && distM < 130) {
            var push = (130 - distM) / 130 * 0.35;
            n.x += (dxm / distM) * push;
            n.y += (dym / distM) * push;
          }

          n.x += n.vx;
          n.y += n.vy;

          if (n.x < 0 || n.x > width) n.vx *= -1;
          if (n.y < 0 || n.y > height) n.vy *= -1;

          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fillStyle = nodeColor;
          ctx.fill();

          for (var j = i + 1; j < nodes.length; j++) {
            var m = nodes[j];
            var dx = n.x - m.x;
            var dy = n.y - m.y;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < LINK_DIST) {
              var alpha = (1 - dist / LINK_DIST) * 0.22;
              ctx.beginPath();
              ctx.moveTo(n.x, n.y);
              ctx.lineTo(m.x, m.y);
              ctx.strokeStyle = 'rgba(' + lineBase + ', ' + alpha.toFixed(3) + ')';
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          }
        }

        rafId = requestAnimationFrame(draw);
      }

      resize();
      createNodes();
      rafId = requestAnimationFrame(draw);

      window.addEventListener('resize', function () {
        resize();
      });

      window.addEventListener('mousemove', function (e) {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
      });

      window.addEventListener('mouseleave', function () {
        mouse.x = -9999;
        mouse.y = -9999;
      });

      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && !rafId) {
          rafId = requestAnimationFrame(draw);
        }
      });
    } catch (err) {
      console.error('Background canvas error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // Typing Headline Animation
  // ---------------------------------------------------------------------------

  function initTypingHeadline() {
    try {
      var el = $('typing-headline');
      if (!el) return;
      var fullText = 'Resumes, parsed by Automata.';
      el.textContent = '';
      var idx = 0;
      var timer = setInterval(function () {
        idx++;
        el.textContent = fullText.slice(0, idx);
        if (idx >= fullText.length) {
          clearInterval(timer);
        }
      }, 36);
    } catch (err) {
      console.error('Typing headline error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // Theme Toggle & Viva Modal & Tabs
  // ---------------------------------------------------------------------------

  function initThemeAndModal() {
    try {
      var toggle = $('theme-toggle');
      var saved = null;
      try { saved = localStorage.getItem('automatacv-theme'); } catch (e) {}
      if (saved === 'light' || saved === 'dark') {
        document.documentElement.setAttribute('data-theme', saved);
      }

      if (toggle) {
        toggle.addEventListener('click', function () {
          var current = document.documentElement.getAttribute('data-theme') || 'dark';
          var next = current === 'dark' ? 'light' : 'dark';
          document.documentElement.setAttribute('data-theme', next);
          try { localStorage.setItem('automatacv-theme', next); } catch (e) {}
        });
      }

      var vivaBtn = $('viva-btn');
      var vivaModal = $('viva-modal');
      var vivaClose = $('viva-close');

      function openViva() {
        if (!vivaModal) return;
        vivaModal.hidden = false;
        if (vivaClose) vivaClose.focus();
      }

      function closeViva() {
        if (!vivaModal) return;
        vivaModal.hidden = true;
        if (vivaBtn) vivaBtn.focus();
      }

      if (vivaBtn) vivaBtn.addEventListener('click', openViva);
      if (vivaClose) vivaClose.addEventListener('click', closeViva);
      if (vivaModal) {
        vivaModal.addEventListener('click', function (e) {
          if (e.target === vivaModal) closeViva();
        });
      }
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && vivaModal && !vivaModal.hidden) {
          closeViva();
        }
      });
    } catch (err) {
      console.error('Theme/modal init error:', err);
    }
  }

  function initTabs() {
    try {
      var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
      var panels = Array.prototype.slice.call(document.querySelectorAll('[role="tabpanel"]'));

      function activateTab(tab) {
        tabs.forEach(function (t) {
          var selected = t === tab;
          t.setAttribute('aria-selected', selected ? 'true' : 'false');
          t.setAttribute('tabindex', selected ? '0' : '-1');
          t.classList.toggle('active', selected);
        });
        panels.forEach(function (p) {
          var match = p.id === tab.getAttribute('aria-controls');
          p.hidden = !match;
          p.classList.toggle('active', match);
        });
      }

      tabs.forEach(function (tab, index) {
        tab.addEventListener('click', function () {
          activateTab(tab);
        });
        tab.addEventListener('keydown', function (e) {
          var nextIdx = -1;
          if (e.key === 'ArrowRight') nextIdx = (index + 1) % tabs.length;
          else if (e.key === 'ArrowLeft') nextIdx = (index - 1 + tabs.length) % tabs.length;
          if (nextIdx !== -1) {
            e.preventDefault();
            tabs[nextIdx].focus();
            activateTab(tabs[nextIdx]);
          }
        });
      });
    } catch (err) {
      console.error('Tabs init error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Extracted Tab Rendering (Animated Counts, Regular/CFG Badges, Copy Chips)
  // ---------------------------------------------------------------------------

  function animateCount(el, target) {
    var start = 0;
    var duration = 350;
    var t0 = performance.now();
    function tick(now) {
      var progress = Math.min(1, (now - t0) / duration);
      el.textContent = Math.round(start + (target - start) * progress);
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function renderExtracted(res) {
    try {
      var container = $('extracted-output');
      if (!container) return;

      var fieldDefs = [
        {
          key: 'name',
          title: 'Candidate Name',
          items: res.name ? [res.name] : [],
          type: 'Context-Free',
          tooltip: 'Line-based structural heuristic on the Header before CFG sections'
        },
        {
          key: 'email',
          title: 'Email',
          items: res.fields.email,
          type: 'Regular',
          tooltip: 'Finite state pattern: local@domain.tld requires no unbounded memory'
        },
        {
          key: 'phone',
          title: 'Phone',
          items: res.fields.phone,
          type: 'Regular',
          tooltip: 'Fixed-length digit & prefix patterns (+91 / international)'
        },
        {
          key: 'linkedin',
          title: 'LinkedIn',
          items: res.fields.linkedin,
          type: 'Regular',
          tooltip: 'Recognized by a finite automaton for linkedin.com/in/...'
        },
        {
          key: 'github',
          title: 'GitHub',
          items: res.fields.github,
          type: 'Regular',
          tooltip: 'Recognized by a finite automaton for github.com/...'
        },
        {
          key: 'website',
          title: 'Website',
          items: res.fields.website,
          type: 'Regular',
          tooltip: 'Matched by a minimized DFA for http(s):// URLs'
        },
        {
          key: 'dates',
          title: 'Dates',
          items: res.fields.dates,
          type: 'Regular',
          tooltip: 'Month/Year range patterns are strictly finite-state'
        },
        {
          key: 'cgpa',
          title: 'CGPA / %',
          items: res.fields.cgpa,
          type: 'Regular',
          tooltip: 'Numeric GPA/percentage formats are Regular (Type-3)'
        }
      ];

      var html = '<div class="extracted-grid">';

      for (var i = 0; i < fieldDefs.length; i++) {
        var f = fieldDefs[i];
        var badgeClass = f.type === 'Regular' ? 'badge-regular' : 'badge-cfg';
        html +=
          '<div class="field-card">' +
          '  <div class="field-card-head">' +
          '    <span class="field-card-title">' + escapeHtml(f.title) +
          '      <span class="count-pill" data-count="' + f.items.length + '">0</span>' +
          '    </span>' +
          '    <span class="toc-badge ' + badgeClass + '" title="' + escapeHtml(f.tooltip) + '">' + f.type + '</span>' +
          '  </div>' +
          '  <div class="chip-list">';

        if (f.items.length === 0) {
          html += '<span class="card-subtitle">None detected</span>';
        } else {
          for (var k = 0; k < f.items.length; k++) {
            html +=
              '<button type="button" class="chip-copy" data-copy="' + escapeHtml(f.items[k]) + '" title="Click to copy">' +
              escapeHtml(f.items[k]) +
              '</button>';
          }
        }
        html += '  </div></div>';
      }

      // Sections Card (Context-Free)
      html +=
        '<div class="field-card field-card-wide">' +
        '  <div class="field-card-head">' +
        '    <span class="field-card-title">Sections' +
        '      <span class="count-pill" data-count="' + res.sections.length + '">0</span>' +
        '    </span>' +
        '    <span class="toc-badge badge-cfg" title="Hierarchical Resume -> Header Section+ structure is Context-Free (Type-2)">Context-Free</span>' +
        '  </div>' +
        '  <div class="chip-list">';
      if (res.sections.length === 0) {
        html += '<span class="card-subtitle">No standard sections detected</span>';
      } else {
        for (var s = 0; s < res.sections.length; s++) {
          html +=
            '<button type="button" class="chip-copy" data-copy="' + escapeHtml(res.sections[s].title) + '">' +
            escapeHtml(res.sections[s].title) + ' (' + res.sections[s].lines.length + ' lines)' +
            '</button>';
        }
      }
      html += '  </div></div>';

      // Skills Card (Regular)
      html +=
        '<div class="field-card field-card-wide">' +
        '  <div class="field-card-head">' +
        '    <span class="field-card-title">Skills' +
        '      <span class="count-pill" data-count="' + res.skills.total + '">0</span>' +
        '    </span>' +
        '    <span class="toc-badge badge-regular" title="150+ skills compiled into a single O(n) minimized DFA with word-boundary checks">Regular</span>' +
        '  </div>';

      var cats = Object.keys(res.skills.byCategory);
      var anySkill = false;
      for (var c = 0; c < cats.length; c++) {
        var cat = cats[c];
        var list = res.skills.byCategory[cat];
        if (!list || list.length === 0) continue;
        anySkill = true;
        html += '<div class="skill-cat-group"><div class="skill-cat-label">' + escapeHtml(cat) + '</div><div class="chip-list">';
        for (var sk = 0; sk < list.length; sk++) {
          html +=
            '<button type="button" class="chip-copy" data-copy="' + escapeHtml(list[sk]) + '" title="Click to copy">' +
            escapeHtml(list[sk]) +
            '</button>';
        }
        html += '</div></div>';
      }
      if (!anySkill) {
        html += '<span class="card-subtitle">No skills matched</span>';
      }
      html += '</div>';

      // Timing strip
      html +=
        '<div class="timing-strip">' +
        'Compile: ' + res.timing.compileMs + ' ms • ' +
        'Fields: ' + res.timing.fieldsMs + ' ms • ' +
        'Skills: ' + res.timing.skillsMs + ' ms • ' +
        'CFG Parse: ' + res.timing.parseMs + ' ms • ' +
        'Total Extract: ' + res.timing.extractMs + ' ms' +
        '</div>';

      html += '</div>';
      container.innerHTML = html;

      // Animate counts
      var countEls = container.querySelectorAll('.count-pill[data-count]');
      countEls.forEach(function (el) {
        animateCount(el, Number(el.getAttribute('data-count')) || 0);
      });

      // Wire copy buttons
      container.querySelectorAll('.chip-copy').forEach(function (btn) {
        btn.addEventListener('click', function () {
          copyToClipboard(btn.getAttribute('data-copy') || btn.textContent);
        });
      });
    } catch (err) {
      console.error('renderExtracted error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Highlight Tab
  // ---------------------------------------------------------------------------

  function renderHighlight(text, matches) {
    try {
      var container = $('highlight-output');
      if (!container) return;
      if (!text) {
        container.innerHTML = '<div class="empty-state"><p>No text to highlight.</p></div>';
        return;
      }

      var sorted = (matches || []).slice().sort(function (a, b) { return a.start - b.start; });
      var html = '';
      var cursor = 0;

      for (var i = 0; i < sorted.length; i++) {
        var m = sorted[i];
        if (m.start < cursor) continue;
        if (m.start > cursor) {
          html += escapeHtml(text.slice(cursor, m.start));
        }
        var cls = 'hl hl-' + m.type;
        var title = m.type + (m.category ? ' (' + m.category + ')' : '');
        html += '<mark class="' + cls + '" title="' + escapeHtml(title) + '">' + escapeHtml(text.slice(m.start, m.end)) + '</mark>';
        cursor = m.end;
      }
      if (cursor < text.length) {
        html += escapeHtml(text.slice(cursor));
      }

      container.innerHTML = html;
    } catch (err) {
      console.error('renderHighlight error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // 4 & 5. SVG Automaton Renderer + "Watch it think" Animation
  // ---------------------------------------------------------------------------

  function renderAutomatonSVG(graph, containerEl, activeStateId) {
    if (!containerEl || !graph) return;
    var nodes = graph.nodes;
    var edges = graph.edges;

    if (!nodes || nodes.length === 0) {
      containerEl.innerHTML = '<div class="empty-state"><p>Empty automaton</p></div>';
      return;
    }

    // BFS order from start state for clean left-to-right layered layout
    var adj = {};
    nodes.forEach(function (n) { adj[n.id] = []; });
    edges.forEach(function (e) {
      if (adj[e.from]) adj[e.from].push(e.to);
    });

    var startNode = nodes.find(function (n) { return n.isStart; }) || nodes[0];
    var level = {};
    var queue = [startNode.id];
    level[startNode.id] = 0;
    while (queue.length > 0) {
      var u = queue.shift();
      var neighbors = adj[u] || [];
      for (var i = 0; i < neighbors.length; i++) {
        var v = neighbors[i];
        if (level[v] === undefined) {
          level[v] = level[u] + 1;
          queue.push(v);
        }
      }
    }
    nodes.forEach(function (n) {
      if (level[n.id] === undefined) level[n.id] = 0;
    });

    // Group by layer (cap columns per row if very wide)
    var layers = {};
    var maxLayer = 0;
    nodes.forEach(function (n) {
      var l = level[n.id];
      if (l > maxLayer) maxLayer = l;
      if (!layers[l]) layers[l] = [];
      layers[l].push(n);
    });

    var MAX_COLS = 7;
    var X_GAP = 125;
    var Y_GAP = 95;
    var PAD_X = 75;
    var PAD_Y = 65;
    var pos = {};

    var maxInLayer = 1;
    Object.keys(layers).forEach(function (lKey) {
      if (layers[lKey].length > maxInLayer) maxInLayer = layers[lKey].length;
    });

    var totalRows = Math.ceil((maxLayer + 1) / MAX_COLS);
    var rowHeight = Math.max(1, maxInLayer) * Y_GAP;
    var svgW = Math.max(540, Math.min(maxLayer + 1, MAX_COLS) * X_GAP + PAD_X * 2);
    var svgH = Math.max(230, totalRows * rowHeight + PAD_Y * 2);

    Object.keys(layers).forEach(function (lKey) {
      var l = Number(lKey);
      var col = l % MAX_COLS;
      var rowBlock = Math.floor(l / MAX_COLS);
      var group = layers[l];
      var blockTop = PAD_Y + rowBlock * rowHeight;
      var startY = blockTop + ((maxInLayer - group.length) * Y_GAP) / 2;
      for (var idx = 0; idx < group.length; idx++) {
        pos[group[idx].id] = {
          x: PAD_X + col * X_GAP,
          y: startY + idx * Y_GAP
        };
      }
    });

    // Check bidirectional edges so we curve them apart
    var edgePairs = {};
    edges.forEach(function (e) {
      edgePairs[e.from + '->' + e.to] = true;
    });

    var uid = 'arr_' + Math.random().toString(36).slice(2, 8);
    var svg = [];
    svg.push(
      '<svg class="svg-automaton" viewBox="0 0 ' + svgW + ' ' + svgH + '" width="' + svgW + '" height="' + svgH + '">' +
      '<defs>' +
      '  <marker id="' + uid + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
      '    <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />' +
      '  </marker>' +
      '</defs>'
    );

    // Start arrow
    var sp = pos[startNode.id];
    svg.push(
      '<line x1="' + (sp.x - 46) + '" y1="' + sp.y + '" x2="' + (sp.x - 24) + '" y2="' + sp.y + '" ' +
      'stroke="#22d3ee" stroke-width="2.2" marker-end="url(#' + uid + ')" />' +
      '<text x="' + (sp.x - 50) + '" y="' + (sp.y - 8) + '" fill="#94a3b8" font-size="11" font-family="JetBrains Mono, monospace" text-anchor="end">start</text>'
    );

    // Edges
    var R = 21;
    edges.forEach(function (e) {
      var p1 = pos[e.from];
      var p2 = pos[e.to];
      if (!p1 || !p2) return;
      var stroke = e.isEpsilon ? '#a855f7' : '#38bdf8';
      var dash = e.isEpsilon ? ' stroke-dasharray="4 3"' : '';
      var lbl = e.label.length > 14 ? e.label.slice(0, 12) + '…' : e.label;

      if (e.from === e.to) {
        // Self-loop above node
        var lx = p1.x;
        var ly = p1.y - R;
        svg.push(
          '<path d="M ' + (lx - 10) + ' ' + (ly + 3) + ' C ' + (lx - 22) + ' ' + (ly - 38) + ', ' + (lx + 22) + ' ' + (ly - 38) + ', ' + (lx + 10) + ' ' + (ly + 1) + '" ' +
          'fill="none" stroke="' + stroke + '" stroke-width="1.7"' + dash + ' marker-end="url(#' + uid + ')" />' +
          '<text x="' + lx + '" y="' + (ly - 32) + '" fill="#f1f5f9" font-size="11" font-family="JetBrains Mono, monospace" text-anchor="middle">' + escapeHtml(lbl) + '</text>'
        );
      } else {
        var dx = p2.x - p1.x;
        var dy = p2.y - p1.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 1;
        var ux = dx / dist;
        var uy = dy / dist;
        var hasReverse = Boolean(edgePairs[e.to + '->' + e.from]);
        var curveOffset = hasReverse ? 24 : 0;

        var sx = p1.x + ux * R;
        var sy = p1.y + uy * R;
        var ex = p2.x - ux * (R + 3);
        var ey = p2.y - uy * (R + 3);

        var nx = -uy;
        var ny = ux;
        var cx = (sx + ex) / 2 + nx * curveOffset;
        var cy = (sy + ey) / 2 + ny * curveOffset;

        svg.push(
          '<path d="M ' + sx.toFixed(1) + ' ' + sy.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + ex.toFixed(1) + ' ' + ey.toFixed(1) + '" ' +
          'fill="none" stroke="' + stroke + '" stroke-width="1.7"' + dash + ' marker-end="url(#' + uid + ')" />' +
          '<text x="' + (cx + nx * 10).toFixed(1) + '" y="' + (cy + ny * 10 - 3).toFixed(1) + '" fill="#cbd5e1" font-size="11" font-family="JetBrains Mono, monospace" text-anchor="middle">' + escapeHtml(lbl) + '</text>'
        );
      }
    });

    // Nodes
    nodes.forEach(function (n) {
      var p = pos[n.id];
      var isActive = activeStateId !== null && activeStateId === n.id;
      var cls = 'state-node' + (isActive ? ' active-state' : '');
      var fill = n.isAccept ? 'rgba(52, 211, 153, 0.16)' : 'rgba(15, 23, 48, 0.9)';
      var stroke = n.isAccept ? '#34d399' : '#22d3ee';

      svg.push('<g class="' + cls + '" data-state-id="' + n.id + '">');
      svg.push('<circle class="outer-ring" cx="' + p.x + '" cy="' + p.y + '" r="' + R + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2" />');
      if (n.isAccept) {
        svg.push('<circle cx="' + p.x + '" cy="' + p.y + '" r="' + (R - 5) + '" fill="none" stroke="#34d399" stroke-width="1.6" />');
      }
      svg.push('<text x="' + p.x + '" y="' + (p.y + 4) + '" fill="#f8fafc" font-size="12" font-weight="600" font-family="JetBrains Mono, monospace" text-anchor="middle">' + escapeHtml(n.label) + '</text>');
      svg.push('</g>');
    });

    svg.push('</svg>');
    containerEl.innerHTML = svg.join('');
  }

  function highlightActiveStateInGraph(containerEl, stateId) {
    if (!containerEl) return;
    containerEl.querySelectorAll('.state-node').forEach(function (g) {
      var id = Number(g.getAttribute('data-state-id'));
      g.classList.toggle('active-state', stateId !== null && id === stateId);
    });
  }

  function initAutomataLab() {
    try {
      var select = $('lab-pattern-select');
      var regexInput = $('lab-regex-input');
      var graphBox = $('automata-graph');
      var statsEl = $('automata-stats');
      var segBtns = document.querySelectorAll('.seg-btn[data-automaton]');
      var traceInput = $('trace-input');
      var traceBar = document.querySelector('.trace-bar');
      var traceStepsEl = $('trace-steps');

      // Ensure Play, Pause, Step, Reset buttons exist in traceBar
      if (traceBar) {
        traceBar.innerHTML =
          '<input type="text" id="trace-input" class="input-control mono flex-grow" placeholder="Test string to animate (e.g. babb)" value="' + escapeHtml(traceInput ? traceInput.value : 'babb') + '" />' +
          '<button type="button" id="btn-trace-play" class="btn btn-sm btn-primary">▶ Play</button>' +
          '<button type="button" id="btn-trace-pause" class="btn btn-sm btn-secondary">⏸ Pause</button>' +
          '<button type="button" id="btn-trace-step" class="btn btn-sm btn-secondary">Step</button>' +
          '<button type="button" id="btn-trace-reset" class="btn btn-sm btn-ghost">Reset</button>';
        traceInput = $('trace-input');
      }

      // Add sectionHeader option to dropdown if not present
      if (select && !select.querySelector('option[value="sectionHeader"]')) {
        var opt = document.createElement('option');
        opt.value = 'sectionHeader';
        opt.textContent = 'Section Headers';
        select.appendChild(opt);
      }

      function loadPattern(pattern) {
        stopTraceTimer();
        try {
          currentLabModel = AutomataEngine.compileRegex(pattern);
          var nfaCount = currentLabModel.nfa.states.length;
          var dfaCount = currentLabModel.dfa.states.length;
          var minCount = currentLabModel.minDfa.states.length;
          if (statsEl) {
            statsEl.textContent =
              'NFA ' + nfaCount + ' states → DFA ' + dfaCount + ' states → minimized ' + minCount + ' states';
          }
          drawCurrentLabView(null);
          resetTrace();
        } catch (err) {
          if (statsEl) statsEl.textContent = 'Regex error: ' + err.message;
          if (graphBox) graphBox.innerHTML = '<div class="error-banner">' + escapeHtml(err.message) + '</div>';
        }
      }

      function drawCurrentLabView(activeState) {
        if (!currentLabModel || !graphBox) return;
        var graph =
          currentLabView === 'nfa'
            ? AutomataEngine.nfaToGraph(currentLabModel.nfa)
            : currentLabView === 'dfa'
            ? AutomataEngine.dfaToGraph(currentLabModel.dfa)
            : AutomataEngine.dfaToGraph(currentLabModel.minDfa);
        renderAutomatonSVG(graph, graphBox, activeState);
      }

      function stopTraceTimer() {
        if (traceState.timerId) {
          clearInterval(traceState.timerId);
          traceState.timerId = null;
        }
      }

      function renderTraceUI() {
        if (!traceStepsEl || !currentLabModel) return;
        var str = traceState.input;
        var idx = traceState.stepIndex;

        var html = '<div class="tape-strip">';
        for (var i = 0; i < str.length; i++) {
          var cls = 'tape-cell';
          if (i < idx) cls += ' read';
          if (i === idx) cls += ' current';
          html += '<span class="' + cls + '">' + escapeHtml(str[i]) + '</span>';
        }
        if (str.length === 0) {
          html += '<span class="tape-cell current">ε</span>';
        }

        // Determine active state
        var activeState = currentLabModel.minDfa.startState;
        if (idx >= 0 && traceState.steps[idx]) {
          activeState = traceState.steps[idx].to;
        } else if (idx >= traceState.steps.length && traceState.steps.length > 0) {
          activeState = traceState.steps[traceState.steps.length - 1].to;
        }

        // If finished reading all characters (or hit dead state)
        var finished =
          (str.length === 0 && idx >= 0) ||
          (idx >= traceState.steps.length - 1 && traceState.steps.length > 0 && idx !== -1);

        if (finished) {
          html +=
            '<span class="verdict-badge ' + (traceState.accepted ? 'verdict-accept' : 'verdict-reject') + '">' +
            (traceState.accepted ? 'ACCEPTED' : 'REJECTED') +
            '</span>';
        }
        html += '</div>';
        traceStepsEl.innerHTML = html;

        if (currentLabView !== 'nfa') {
          highlightActiveStateInGraph(graphBox, activeState);
        }
      }

      function resetTrace() {
        stopTraceTimer();
        if (!currentLabModel) return;
        var str = traceInput ? traceInput.value : '';
        traceState.input = str;
        traceState.steps = AutomataEngine.trace(currentLabModel.minDfa, str);
        traceState.accepted = AutomataEngine.fullMatch(currentLabModel.minDfa, str);
        traceState.stepIndex = -1;
        renderTraceUI();
        if (currentLabView !== 'nfa') {
          highlightActiveStateInGraph(graphBox, currentLabModel.minDfa.startState);
        }
      }

      function stepTrace() {
        if (!currentLabModel) return;
        var str = traceInput ? traceInput.value : '';
        if (str !== traceState.input) {
          resetTrace();
        }
        if (traceState.input.length === 0) {
          traceState.stepIndex = 0;
          renderTraceUI();
          stopTraceTimer();
          return false;
        }
        if (traceState.stepIndex + 1 < traceState.steps.length) {
          traceState.stepIndex++;
          renderTraceUI();
          return true;
        }
        stopTraceTimer();
        return false;
      }

      if (select) {
        select.addEventListener('change', function () {
          var val = select.value;
          var pat = '(a|b)*abb';
          if (val === 'sectionHeader') {
            pat = '(' + AutomataExtractors.SECTION_HEADERS.slice(0, 8).join('|') + ')';
          } else if (AutomataExtractors.FIELD_PATTERNS[val]) {
            pat = AutomataExtractors.FIELD_PATTERNS[val];
          }
          if (regexInput) regexInput.value = pat;
          if (traceInput) {
            traceInput.value =
              val === 'demo' ? 'babb' :
              val === 'email' ? 'a@b.co' :
              val === 'phone' ? '+91 98765 43210' :
              val === 'cgpa' ? '9.1/10' :
              val === 'dates' ? '2022-2026' : 'sample';
          }
          loadPattern(pat);
        });
      }

      if (regexInput) {
        var labDebounce = null;
        regexInput.addEventListener('input', function () {
          clearTimeout(labDebounce);
          labDebounce = setTimeout(function () {
            loadPattern(regexInput.value);
          }, 250);
        });
      }

      segBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          segBtns.forEach(function (b) { b.classList.remove('active'); });
          btn.classList.add('active');
          currentLabView = btn.getAttribute('data-automaton') || 'minDfa';
          drawCurrentLabView(null);
          resetTrace();
        });
      });

      var playBtn = $('btn-trace-play');
      var pauseBtn = $('btn-trace-pause');
      var stepBtn = $('btn-trace-step');
      var resetBtn = $('btn-trace-reset');

      if (playBtn) {
        playBtn.addEventListener('click', function () {
          stopTraceTimer();
          if (traceState.stepIndex >= traceState.steps.length - 1) {
            resetTrace();
          }
          traceState.timerId = setInterval(function () {
            var more = stepTrace();
            if (!more) stopTraceTimer();
          }, 550);
        });
      }
      if (pauseBtn) pauseBtn.addEventListener('click', stopTraceTimer);
      if (stepBtn) stepBtn.addEventListener('click', function () { stopTraceTimer(); stepTrace(); });
      if (resetBtn) resetBtn.addEventListener('click', resetTrace);

      // Initial load
      loadPattern('(a|b)*abb');
    } catch (err) {
      console.error('initAutomataLab error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Playground Tab (Live Debounced Regex + Example Chips)
  // ---------------------------------------------------------------------------

  function initPlayground() {
    try {
      var pgRegex = $('pg-regex');
      var pgInput = $('pg-test-input');
      var pgRunBtn = $('btn-pg-run');
      var pgOutput = $('pg-output');
      var pgControls = document.querySelector('.playground-controls');

      if (pgControls && !pgControls.querySelector('.example-chips')) {
        var examples = ['(0|1)*01', '(a|b)*abb', '[a-z0-9]+', '\\d+\\.\\d+', '[^x]+'];
        var chipsHtml = '<div class="example-chips"><span class="field-label">Examples:</span>';
        for (var i = 0; i < examples.length; i++) {
          chipsHtml += '<button type="button" class="chip-copy pg-example" data-regex="' + escapeHtml(examples[i]) + '">' + escapeHtml(examples[i]) + '</button>';
        }
        chipsHtml += '</div>';
        pgControls.insertAdjacentHTML('beforeend', chipsHtml);

        pgControls.querySelectorAll('.pg-example').forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (pgRegex) pgRegex.value = btn.getAttribute('data-regex') || '';
            runPlayground();
          });
        });
      }

      function runPlayground() {
        if (!pgOutput) return;
        try {
          var pattern = pgRegex ? pgRegex.value : '';
          var text = pgInput ? pgInput.value : '';
          var compiled = AutomataEngine.compileRegex(pattern);
          var isFull = AutomataEngine.fullMatch(compiled.minDfa, text);
          var scanned = AutomataEngine.scan(compiled.minDfa, text);

          var html =
            '<div class="mono-stats">' +
            'NFA: ' + compiled.nfa.states.length + ' states • ' +
            'DFA: ' + compiled.dfa.states.length + ' states • ' +
            'Min DFA: ' + compiled.minDfa.states.length + ' states' +
            '</div>' +
            '<div style="display:flex;gap:0.5rem;align-items:center;margin-bottom:0.65rem;flex-wrap:wrap;">' +
            '  <span class="verdict-badge ' + (isFull ? 'verdict-accept' : 'verdict-reject') + '">' +
            '    fullMatch: ' + (isFull ? 'TRUE' : 'FALSE') +
            '  </span>' +
            '  <span class="mono-badge">scan() matches: ' + scanned.length + '</span>' +
            '</div>';

          if (scanned.length > 0) {
            html += '<div class="chip-list" style="margin-bottom:0.75rem;">';
            for (var i = 0; i < scanned.length; i++) {
              html += '<span class="chip-copy">' + escapeHtml(scanned[i].match) + ' [' + scanned[i].start + '..' + scanned[i].end + ']</span>';
            }
            html += '</div>';
          }

          html += '<div id="pg-graph" class="graph-stage"></div>';
          pgOutput.innerHTML = html;

          var pgGraphEl = $('pg-graph');
          renderAutomatonSVG(AutomataEngine.dfaToGraph(compiled.minDfa), pgGraphEl, null);
        } catch (err) {
          pgOutput.innerHTML = '<div class="error-banner">Invalid Regex: ' + escapeHtml(err.message) + '</div>';
        }
      }

      var debounceId = null;
      function schedulePlayground() {
        clearTimeout(debounceId);
        debounceId = setTimeout(runPlayground, 220);
      }

      if (pgRegex) pgRegex.addEventListener('input', schedulePlayground);
      if (pgInput) pgInput.addEventListener('input', schedulePlayground);
      if (pgRunBtn) pgRunBtn.addEventListener('click', runPlayground);

      runPlayground();
    } catch (err) {
      console.error('initPlayground error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Grammar Tab (CFG Parse Tree)
  // ---------------------------------------------------------------------------

  function renderParseTreeNode(node) {
    if (!node) return '';
    if (node.type === 'Line') {
      return '<div class="tree-leaf">Line ' + node.lineNumber + ': ' + escapeHtml(node.text) + '</div>';
    }
    if (node.type === 'Header') {
      var hHtml = '<details class="tree-details" open><summary>Header (' + node.lines.length + ' lines)</summary>';
      for (var i = 0; i < node.lines.length; i++) {
        hHtml += renderParseTreeNode(node.lines[i]);
      }
      return hHtml + '</details>';
    }
    if (node.type === 'Section') {
      var sHtml = '<details class="tree-details" open><summary>Section: ' + escapeHtml(node.title) + ' (' + node.children.length + ' entries)</summary>';
      for (var j = 0; j < node.children.length; j++) {
        sHtml += renderParseTreeNode(node.children[j]);
      }
      return sHtml + '</details>';
    }
    if (node.type === 'Entry') {
      var eHtml = '<details class="tree-details" open><summary>Entry (' + node.children.length + ' lines)</summary>';
      for (var k = 0; k < node.children.length; k++) {
        eHtml += renderParseTreeNode(node.children[k]);
      }
      return eHtml + '</details>';
    }
    if (node.type === 'Resume') {
      var status = node.valid ? '<span class="verdict-badge verdict-accept">VALID CFG</span>' : '<span class="verdict-badge verdict-reject">PARTIAL CFG</span>';
      var rHtml = '<div style="margin-bottom:0.6rem;">' + status + '</div>';
      rHtml += '<details class="tree-details" open><summary>Resume</summary>';
      for (var c = 0; c < node.children.length; c++) {
        rHtml += renderParseTreeNode(node.children[c]);
      }
      rHtml += '</details>';
      return rHtml;
    }
    return '';
  }

  function renderGrammar(parseTree) {
    try {
      var container = $('parse-tree-output');
      if (!container) return;
      container.innerHTML = renderParseTreeNode(parseTree);
    } catch (err) {
      console.error('renderGrammar error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Score Tab (Circular Meter, Tips, SVG Skills Radar, State Count Table)
  // ---------------------------------------------------------------------------

  function buildRadarSVG(byCategory) {
    var cats = Object.keys(byCategory);
    var n = cats.length || 8;
    var cx = 135;
    var cy = 120;
    var R = 78;
    var maxVal = 6; // normalize 0..6+ skills per category

    var svg = [];
    svg.push('<svg viewBox="0 0 270 245" width="270" height="245" aria-label="Skills radar chart">');

    // Concentric rings
    for (var ring = 1; ring <= 3; ring++) {
      var rr = (R * ring) / 3;
      var ringPts = [];
      for (var i = 0; i < n; i++) {
        var ang = (Math.PI * 2 * i) / n - Math.PI / 2;
        ringPts.push((cx + rr * Math.cos(ang)).toFixed(1) + ',' + (cy + rr * Math.sin(ang)).toFixed(1));
      }
      svg.push('<polygon points="' + ringPts.join(' ') + '" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1" />');
    }

    // Axes & Labels & Data Polygon
    var dataPts = [];
    for (var k = 0; k < n; k++) {
      var angle = (Math.PI * 2 * k) / n - Math.PI / 2;
      var ax = cx + R * Math.cos(angle);
      var ay = cy + R * Math.sin(angle);
      svg.push('<line x1="' + cx + '" y1="' + cy + '" x2="' + ax.toFixed(1) + '" y2="' + ay.toFixed(1) + '" stroke="rgba(148,163,184,0.22)" stroke-width="1" />');

      var count = (byCategory[cats[k]] || []).length;
      var ratio = Math.min(1, count / maxVal);
      var dx = cx + R * ratio * Math.cos(angle);
      var dy = cy + R * ratio * Math.sin(angle);
      dataPts.push(dx.toFixed(1) + ',' + dy.toFixed(1));

      var lx = cx + (R + 22) * Math.cos(angle);
      var ly = cy + (R + 22) * Math.sin(angle) + 3;
      svg.push('<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" fill="#94a3b8" font-size="9.5" font-family="Inter, sans-serif" text-anchor="middle">' + escapeHtml(cats[k]) + ' (' + count + ')</text>');
    }

    svg.push('<polygon points="' + dataPts.join(' ') + '" fill="rgba(34, 211, 238, 0.25)" stroke="#22d3ee" stroke-width="2" />');
    svg.push('</svg>');
    return svg.join('');
  }

  function renderScore(res) {
    try {
      var container = $('score-output');
      if (!container) return;

      var score = res.score.total;
      var radius = 52;
      var circ = 2 * Math.PI * radius;
      var offset = circ * (1 - score / 100);

      var html =
        '<div class="score-layout">' +
        '  <div class="score-meter-wrap">' +
        '    <svg width="140" height="140" viewBox="0 0 140 140" aria-label="Resume Score ' + score + ' out of 100">' +
        '      <circle cx="70" cy="70" r="' + radius + '" fill="none" stroke="rgba(148,163,184,0.2)" stroke-width="10" />' +
        '      <circle id="score-arc" cx="70" cy="70" r="' + radius + '" fill="none" stroke="url(#scoreGrad)" stroke-width="10" stroke-linecap="round" ' +
        '        stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + circ.toFixed(2) + '" transform="rotate(-90 70 70)" style="transition: stroke-dashoffset 0.7s ease;" />' +
        '      <defs><linearGradient id="scoreGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#22d3ee"/><stop offset="100%" stop-color="#a855f7"/></linearGradient></defs>' +
        '      <text x="70" y="75" text-anchor="middle" fill="currentColor" font-size="26" font-weight="800" font-family="Inter, sans-serif">' + score + '</text>' +
        '      <text x="70" y="94" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="JetBrains Mono, monospace">/ 100</text>' +
        '    </svg>' +
        '  </div>' +
        '  <div>' + buildRadarSVG(res.skills.byCategory) + '</div>' +
        '</div>';

      // Tips
      html += '<h3 style="margin:0 0 0.35rem;font-size:0.92rem;">Improvement Tips</h3>';
      if (res.score.tips.length === 0) {
        html += '<p class="card-subtitle">Excellent resume! All key fields, sections, and 10+ skills are present.</p>';
      } else {
        html += '<ul class="tips-list">';
        for (var t = 0; t < res.score.tips.length; t++) {
          html += '<li>' + escapeHtml(res.score.tips[t]) + '</li>';
        }
        html += '</ul>';
      }

      // Automaton State Counts Table
      var automata = AutomataExtractors.getCompiledAutomata();
      html +=
        '<h3 style="margin:1rem 0 0.35rem;font-size:0.92rem;">Automata State Counts &amp; Scan Time (' + res.timing.extractMs + ' ms)</h3>' +
        '<table class="state-table"><thead><tr><th>Automaton</th><th>NFA States</th><th>DFA States</th><th>Min DFA States</th></tr></thead><tbody>';

      var fieldKeys = Object.keys(automata.fields);
      for (var i = 0; i < fieldKeys.length; i++) {
        var fk = fieldKeys[i];
        var m = automata.fields[fk];
        html += '<tr><td>' + escapeHtml(fk) + '</td><td>' + m.nfa.states.length + '</td><td>' + m.dfa.states.length + '</td><td>' + m.minDfa.states.length + '</td></tr>';
      }
      html +=
        '<tr><td>skills (150+)</td><td>' + automata.skills.nfa.states.length + '</td><td>' + automata.skills.dfa.states.length + '</td><td>' + automata.skills.minDfa.states.length + '</td></tr>' +
        '<tr><td>sectionHeader</td><td>' + automata.sectionHeader.nfa.states.length + '</td><td>' + automata.sectionHeader.dfa.states.length + '</td><td>' + automata.sectionHeader.minDfa.states.length + '</td></tr>' +
        '</tbody></table>';

      container.innerHTML = html;

      // Trigger circular score arc animation
      requestAnimationFrame(function () {
        var arc = $('score-arc');
        if (arc) arc.style.strokeDashoffset = offset.toFixed(2);
      });
    } catch (err) {
      console.error('renderScore error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // 9. File Upload (.txt & .pdf via pdf.js 3.11.174), Export JSON/CSV, Print
  // ---------------------------------------------------------------------------

  function loadPdfJs() {
    return new Promise(function (resolve, reject) {
      if (window.pdfjsLib) {
        resolve(window.pdfjsLib);
        return;
      }
      var script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.onload = function () {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          resolve(window.pdfjsLib);
        } else {
          reject(new Error('pdfjsLib not available'));
        }
      };
      script.onerror = function () {
        reject(new Error('Failed to load pdf.js from CDN'));
      };
      document.head.appendChild(script);
    });
  }

  function handleUploadedFile(file) {
    try {
      if (!file) return;
      var nameLower = (file.name || '').toLowerCase();
      if (nameLower.endsWith('.pdf')) {
        showToast('Loading PDF parser (pdf.js 3.11.174)...');
        loadPdfJs()
          .catch(function () {
            throw new Error('CDN_UNAVAILABLE');
          })
          .then(function (pdfjs) {
            return file.arrayBuffer().then(function (buf) {
              return pdfjs.getDocument({ data: buf }).promise;
            });
          })
          .then(function (pdf) {
            var pagePromises = [];
            for (var p = 1; p <= pdf.numPages; p++) {
              pagePromises.push(
                pdf.getPage(p).then(function (page) {
                  return page.getTextContent().then(function (tc) {
                    return tc.items.map(function (it) { return it.str; }).join(' ');
                  });
                })
              );
            }
            return Promise.all(pagePromises);
          })
          .then(function (pages) {
            var extractedText = pages.join('\n\n').trim();
            if (!extractedText) {
              showToast('No selectable text found in PDF (it may be scanned/image-only). Please paste text instead.', 5000);
              return;
            }
            var textarea = $('resume-input');
            if (textarea) {
              textarea.value = extractedText;
              updateInputStats();
              runExtraction();
              showToast('PDF extracted successfully');
            }
          })
          .catch(function (err) {
            if (err && err.message === 'CDN_UNAVAILABLE') {
              showToast('Could not load pdf.js (offline or blocked) — please paste your resume text directly.', 4500);
            } else {
              showToast('Could not read PDF (file may be broken, scanned, or encrypted) — please paste your resume text.', 5000);
            }
          });
      } else {
        var reader = new FileReader();
        reader.onload = function () {
          var textarea = $('resume-input');
          if (textarea) {
            textarea.value = String(reader.result || '');
            updateInputStats();
            runExtraction();
            showToast('Loaded ' + file.name);
          }
        };
        reader.onerror = function () {
          showToast('Failed to read file');
        };
        reader.readAsText(file);
      }
    } catch (err) {
      console.error('File upload error:', err);
      showToast('File upload failed — paste text instead');
    }
  }

  function downloadBlob(filename, content, mimeType) {
    try {
      var blob = new Blob([content], { type: mimeType });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download error:', err);
      showToast('Download failed');
    }
  }

  function exportJSON() {
    if (!lastResult) {
      showToast('Run Extract first before exporting JSON');
      return;
    }
    downloadBlob('automatacv-report.json', JSON.stringify(lastResult, null, 2), 'application/json');
    showToast('Downloaded automatacv-report.json');
  }

  function exportCSV() {
    if (!lastResult) {
      showToast('Run Extract first before exporting CSV');
      return;
    }
    var rows = [['Type', 'Category', 'Value', 'Start', 'End']];
    for (var i = 0; i < lastResult.matches.length; i++) {
      var m = lastResult.matches[i];
      rows.push([
        m.type,
        m.category || '',
        '"' + String(m.value).replace(/"/g, '""') + '"',
        m.start,
        m.end
      ]);
    }
    var csv = rows.map(function (r) { return r.join(','); }).join('\n');
    downloadBlob('automatacv-matches.csv', csv, 'text/csv');
    showToast('Downloaded automatacv-matches.csv');
  }

  // ---------------------------------------------------------------------------
  // Core Extraction & Input Wiring
  // ---------------------------------------------------------------------------

  function updateInputStats() {
    var textarea = $('resume-input');
    var stats = $('input-stats');
    if (!textarea || !stats) return;
    var val = textarea.value;
    var lines = val.length === 0 ? 0 : val.split('\n').length;
    stats.textContent = val.length + ' chars • ' + lines + ' lines';
  }

  function runExtraction() {
    try {
      var textarea = $('resume-input');
      if (!textarea) return;
      var text = textarea.value;
      if (!text.trim()) {
        showToast('Please paste a resume or click "Load sample" first.');
        return;
      }
      var res = AutomataExtractors.extract(text);
      lastResult = res;
      renderExtracted(res);
      renderHighlight(text, res.matches);
      renderGrammar(res.parseTree);
      renderScore(res);
      showToast('Extracted ' + res.matches.length + ' matches in ' + res.timing.extractMs + ' ms');
    } catch (err) {
      console.error('Extraction error:', err);
      showToast('Extraction error: ' + err.message);
    }
  }

  function initWorkspace() {
    try {
      var textarea = $('resume-input');
      var dropZone = $('drop-zone');
      var fileInput = $('file-input');

      if (textarea) {
        textarea.addEventListener('input', updateInputStats);
      }

      if ($('btn-extract')) $('btn-extract').addEventListener('click', runExtraction);

      if ($('btn-sample')) {
        $('btn-sample').addEventListener('click', function () {
          if (textarea) {
            textarea.value = AutomataExtractors.SAMPLE;
            updateInputStats();
            runExtraction();
          }
        });
      }

      if ($('btn-clear')) {
        $('btn-clear').addEventListener('click', function () {
          if (textarea) textarea.value = '';
          lastResult = null;
          updateInputStats();
          if ($('extracted-output')) {
            $('extracted-output').innerHTML = '<div class="empty-state"><p>Cleared. Paste a resume or click <strong>Load sample</strong>.</p></div>';
          }
          if ($('highlight-output')) {
            $('highlight-output').innerHTML = '<div class="empty-state"><p>Run <strong>Extract</strong> to highlight matches.</p></div>';
          }
          if ($('parse-tree-output')) {
            $('parse-tree-output').innerHTML = '<div class="empty-state"><p>Run <strong>Extract</strong> to build the CFG parse tree.</p></div>';
          }
          if ($('score-output')) {
            $('score-output').innerHTML = '<div class="empty-state"><p>Run <strong>Extract</strong> to calculate your resume score.</p></div>';
          }
          showToast('Cleared');
        });
      }

      if ($('btn-upload') && fileInput) {
        $('btn-upload').addEventListener('click', function () {
          fileInput.click();
        });
        fileInput.addEventListener('change', function () {
          if (fileInput.files && fileInput.files[0]) {
            handleUploadedFile(fileInput.files[0]);
            fileInput.value = '';
          }
        });
      }

      if (dropZone) {
        dropZone.addEventListener('dragover', function (e) {
          e.preventDefault();
          dropZone.classList.add('drag-over');
        });
        dropZone.addEventListener('dragleave', function () {
          dropZone.classList.remove('drag-over');
        });
        dropZone.addEventListener('drop', function (e) {
          e.preventDefault();
          dropZone.classList.remove('drag-over');
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
            handleUploadedFile(e.dataTransfer.files[0]);
          }
        });
      }

      if ($('btn-json')) $('btn-json').addEventListener('click', exportJSON);
      if ($('btn-csv')) $('btn-csv').addEventListener('click', exportCSV);
      if ($('btn-print')) {
        $('btn-print').addEventListener('click', function () {
          window.print();
        });
      }

      updateInputStats();
    } catch (err) {
      console.error('initWorkspace error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // PWA Install Prompt
  // ---------------------------------------------------------------------------

  function initPWAInstall() {
    try {
      var installBtn = $('install-btn');
      var deferredPrompt = null;

      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferredPrompt = e;
        if (installBtn) installBtn.hidden = false;
      });

      if (installBtn) {
        installBtn.addEventListener('click', function () {
          if (!deferredPrompt) return;
          deferredPrompt.prompt();
          deferredPrompt.userChoice.then(function (choice) {
            if (choice && choice.outcome === 'accepted') {
              showToast('Installing AutomataCV...');
            }
            deferredPrompt = null;
            installBtn.hidden = true;
          }).catch(function () {
            deferredPrompt = null;
            installBtn.hidden = true;
          });
        });
      }

      window.addEventListener('appinstalled', function () {
        deferredPrompt = null;
        if (installBtn) installBtn.hidden = true;
        showToast('AutomataCV installed!');
      });
    } catch (err) {
      console.error('initPWAInstall error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // Bootstrap on DOMContentLoaded
  // ---------------------------------------------------------------------------

  document.addEventListener('DOMContentLoaded', function () {
    try {
      initBackgroundCanvas();
      initTypingHeadline();
      initThemeAndModal();
      initTabs();
      initWorkspace();
      initAutomataLab();
      initPlayground();
      initPWAInstall();
    } catch (err) {
      console.error('Bootstrap error:', err);
    }
  });
})();
