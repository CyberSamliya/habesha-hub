/* Habesha Health & Wellness Center (My Health): small SVG charts for the "My progress" view.
 * Pure functions, numbers and labels in, SVG markup out, so they run in the browser and in the Node tests
 * (tools/test-health-engine.mjs). The page's Content Security Policy blocks inline styles, so the markup holds
 * only classes and geometry: colors, line widths and type come from my-health.css, which also covers the dark
 * theme, print and Windows high contrast (forced colors). Every label is escaped.
 * The SVG is hidden from screen readers (aria-hidden): each chart's summary sentence and its "Show the numbers"
 * table carry the same values. Hover and keyboard reading use the .mh-hit areas, one per point, with data-i (the
 * point), data-x and data-y (where its tooltip points to); data-mark ties a column or dot to its point. Column
 * charts also have a hidden .mh-band, which the page moves to the period being read.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.HHCharts = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const f = v => Math.round(v * 10) / 10;                         // screen pixels, to a tenth
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const textW = (s, px) => String(s).length * px * 0.6;          // a label's width, estimated at 0.6 em a character
  // An x position and anchor that keep a label of width w centered on cx, but inside lo..hi.
  const place = (cx, w, lo, hi) => cx - w / 2 < lo ? [lo, 'start'] : cx + w / 2 > hi ? [hi, 'end'] : [cx, 'middle'];
  // Axis steps of 1, 2, (2.5,) 5 or 10 times a power of ten.
  function niceStep(span, count, quarter) {
    const raw = span / Math.max(1, count), p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : quarter && m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  }
  const tickList = (lo, hi, step) => { const out = []; for (let i = 0, v = lo; v <= hi + step / 1e6 && i < 50; i++, v = lo + i * step) out.push(Math.round(v / step) * step); return out; };
  const text = (cls, x, y, s, anchor) => '<text class="' + cls + '" x="' + f(x) + '" y="' + f(y) + '"' + (anchor && anchor !== 'start' ? ' text-anchor="' + anchor + '"' : '') + '>' + esc(s) + '</text>';
  const hline = (cls, x1, x2, y) => '<line class="' + cls + '" x1="' + f(x1) + '" x2="' + f(x2) + '" y1="' + f(y) + '" y2="' + f(y) + '"/>';
  const open = (w, h) => '<svg class="mh-svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true" focusable="false">';
  // Shared frame: width, height, font size and the left margin that fits the tick labels.
  function frame(o, ticks, tick, right) {
    const width = Math.max(120, Math.round(o.width || 320)), height = Math.round(o.height || 180), px = o.fontPx || 12;
    const left = Math.ceil(Math.max(0, ...ticks.map(v => textW(tick(v), px)))) + 10;
    return { width, height, px, left, right, top: Math.round(px * 1.7), bottom: height - Math.round(px * 2), plotW: width - left - right };
  }

  // Columns, one per period, oldest first: { label, value }. A value of null means nothing was logged, and 0 means
  // nothing counted; neither draws a column (the tooltip and the table tell them apart). The scale starts at 0
  // and reaches past the reference line, if there is one. Only the newest value is printed on the chart.
  function columns(o) {
    const pts = o.points || [], ref = o.ref && fin(o.ref.value) ? o.ref : null, tick = o.tick || String, show = o.valueLabel || String;
    const top0 = Math.max(0, ...pts.map(p => p.value).filter(fin), ref ? ref.value * 1.15 : 0) || 1;
    const step = niceStep(top0, 3, true), hi = Math.ceil(top0 / step - 1e-9) * step, ticks = tickList(0, hi, step);
    const F = frame(o, ticks, tick, 8), { width, height, px, left, top, bottom } = F;
    const n = Math.max(1, pts.length), band = F.plotW / n, barW = Math.min(24, Math.max(4, band * 0.6));
    const y = v => bottom - Math.max(0, v) / hi * (bottom - top);
    // A logged value above 0 always shows at least 2 px, so a small week is still visible.
    const yTop = v => Math.min(y(v), bottom - 2);
    // A band behind everything else marks the period being read, so even a period with no column shows which it is.
    let s = open(width, height) + '<rect class="mh-band" x="0" y="' + top + '" width="0" height="' + (bottom - top) + '" visibility="hidden"/>';
    ticks.forEach(v => { if (v > 0) s += hline('mh-grid', left, width - F.right, y(v)); s += text('mh-tick', left - 6, y(v) + px * 0.35, tick(v), 'end'); });
    pts.forEach((p, i) => {
      if (!fin(p.value) || p.value <= 0) return;
      const x = left + band * i + (band - barW) / 2, t = yTop(p.value), r = Math.min(4, barW / 2, bottom - t);
      s += '<path class="mh-bar" data-mark="' + i + '" d="M' + f(x) + ',' + f(bottom) + 'V' + f(t + r) + 'A' + f(r) + ',' + f(r) + ' 0 0 1 ' + f(x + r) + ',' + f(t) +
        'H' + f(x + barW - r) + 'A' + f(r) + ',' + f(r) + ' 0 0 1 ' + f(x + barW) + ',' + f(t + r) + 'V' + f(bottom) + 'Z"/>';
    });
    s += hline('mh-base', left, width - F.right, bottom);
    if (ref) s += hline('mh-ref', left, width - F.right, y(ref.value)) + text('mh-reflabel', left + 4, y(ref.value) - 5, ref.label);
    // Axis labels: every k-th period counted back from the newest, so labels never overlap and the newest is named.
    const every = Math.max(1, Math.ceil((Math.max(0, ...pts.map(p => textW(p.label, px))) + 12) / band));
    pts.forEach((p, i) => { if ((n - 1 - i) % every) return; const [x, a] = place(left + band * (i + 0.5), textW(p.label, px), 2, width - 2); s += text('mh-xlab', x, height - Math.round(px * 0.55), p.label, a); });
    const last = pts[pts.length - 1];
    if (last && fin(last.value)) { const lab = show(last.value), [x, a] = place(left + band * (n - 0.5), textW(lab, px), 2, width - 2); s += text('mh-val', x, (last.value > 0 ? yTop(last.value) : bottom) - 6, lab, a); }
    pts.forEach((p, i) => {
      s += '<rect class="mh-hit" data-i="' + i + '" data-x="' + f(left + band * (i + 0.5)) + '" data-y="' + f(fin(p.value) && p.value > 0 ? yTop(p.value) : bottom) + '" x="' + f(left + band * i) + '" y="' + top + '" width="' + f(band) + '" height="' + (bottom - top) + '"/>';
    });
    return s + '</svg>';
  }

  // A line through dated values, oldest first: { x: days from the start of the window, value }. The scale does not
  // start at 0, so it always spans at least `minSpan` units: normal day-to-day changes should not look dramatic.
  // Each point gets a dot while there are 24 or fewer; after that only the newest does. Only the newest value is
  // printed. A crosshair line and a spot (hidden until hover or focus) mark the point being read.
  function line(o) {
    const pts = (o.points || []).filter(p => fin(p.value) && fin(p.x)), xMax = Math.max(1, o.xMax || 1), tick = o.tick || String, show = o.valueLabel || String;
    let lo = pts.length ? Math.min(...pts.map(p => p.value)) : 0, hi = pts.length ? Math.max(...pts.map(p => p.value)) : 1;
    const grow = Math.max(0, ((o.minSpan || 0) - (hi - lo)) / 2); lo -= grow; hi += grow;
    const step = niceStep(hi - lo || 1, 4, false); lo = Math.floor(lo / step + 1e-9) * step; hi = Math.ceil(hi / step - 1e-9) * step; if (hi <= lo) hi = lo + step;
    const ticks = tickList(lo, hi, step), F = frame(o, ticks, tick, 10), { width, height, px, left, top, bottom } = F;
    const x = d => left + Math.min(Math.max(d, 0), xMax) / xMax * F.plotW, y = v => bottom - (v - lo) / (hi - lo) * (bottom - top);
    let s = open(width, height);
    ticks.forEach(v => { s += hline('mh-grid', left, width - F.right, y(v)) + text('mh-tick', left - 6, y(v) + px * 0.35, tick(v), 'end'); });
    (o.xTicks || []).forEach(t => { const [tx, a] = place(x(t.x), textW(t.label, px), 2, width - 2); s += text('mh-xlab', tx, height - Math.round(px * 0.55), t.label, a); });
    s += '<line class="mh-cross" x1="0" x2="0" y1="' + top + '" y2="' + bottom + '" visibility="hidden"/>';
    if (pts.length > 1) s += '<path class="mh-line" d="' + pts.map((p, i) => (i ? 'L' : 'M') + f(x(p.x)) + ',' + f(y(p.value))).join('') + '"/>';
    (pts.length <= 24 ? pts.map((p, i) => i) : [pts.length - 1]).forEach(i => { s += '<circle class="mh-dot" data-mark="' + i + '" cx="' + f(x(pts[i].x)) + '" cy="' + f(y(pts[i].value)) + '" r="4"/>'; });
    s += '<circle class="mh-spot" cx="0" cy="0" r="5" visibility="hidden"/>';
    const L = pts[pts.length - 1];
    if (L) {
      const lab = show(L.value), w = textW(lab, px), cx = x(L.x), cy = y(L.value);
      let lx = cx - 8, a = 'end'; if (lx - w < 2) { lx = cx + 8; a = 'start'; if (lx + w > width - 2) { lx = width - 2; a = 'end'; } }
      s += text('mh-val', lx, cy - 8 - px * 0.8 < 0 ? cy + px + 6 : cy - 8, lab, a);
    }
    pts.forEach((p, i) => {
      const cx = x(p.x), a = i ? (x(pts[i - 1].x) + cx) / 2 : left, b = i < pts.length - 1 ? (cx + x(pts[i + 1].x)) / 2 : width - F.right;
      s += '<rect class="mh-hit" data-i="' + i + '" data-x="' + f(cx) + '" data-y="' + f(y(p.value)) + '" x="' + f(a) + '" y="' + top + '" width="' + f(b - a) + '" height="' + (bottom - top) + '"/>';
    });
    return s + '</svg>';
  }

  return { columns, line, niceStep };
});
