'use strict';

// Interactive lesson: special triangles -> (-1)^x -> Leibniz -> series -> Euler.
// Plain SVG, no libraries. Each section is a self-contained IIFE.

// --- SVG + formatting helpers ---------------------------------------------

const NS = 'http://www.w3.org/2000/svg';
const COS = '#8ab4f8', SIN = '#f6ae2d', HI = '#5fd68a';
const PI = Math.PI;

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function text(parent, x, y, s, attrs) {
  const t = el('text', Object.assign({ x, y }, attrs || {}), parent);
  t.textContent = s;
  return t;
}
function clear(g) { while (g.firstChild) g.removeChild(g.firstChild); }

function svgPoint(svg, ev) {
  const p = svg.createSVGPoint();
  p.x = ev.clientX; p.y = ev.clientY;
  return p.matrixTransform(svg.getScreenCTM().inverse());
}

// Pointer-drag on `target`, reporting positions in the svg's user coordinates.
function onDrag(target, svg, fn) {
  target.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    target.setPointerCapture(e.pointerId);
    fn(svgPoint(svg, e));
    const move = (ev) => fn(svgPoint(svg, ev));
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  });
}

function fmt(v, d = 4) {
  const s = v.toFixed(d);
  return /^-0\.?0*$/.test(s) ? s.slice(1) : s;
}
function fmtC(re, im, d = 4) {
  return `${fmt(re, d)} ${im < 0 ? '−' : '+'} ${fmt(Math.abs(im), d)}i`;
}
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
function sup(n) { return String(n).split('').map((c) => SUP[+c]).join(''); }
function fact(n) { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; }

// A 2D plot frame: maps data coords to svg coords and draws grid/axes.
function makeFrame(svg, o) {
  const pad = Object.assign({ l: 40, r: 14, t: 14, b: 28 }, o.pad || {});
  const iw = o.w - pad.l - pad.r, ih = o.h - pad.t - pad.b;
  const X = (x) => pad.l + ((x - o.xmin) / (o.xmax - o.xmin)) * iw;
  const Y = (y) => pad.t + ih - ((y - o.ymin) / (o.ymax - o.ymin)) * ih;
  const invX = (px) => o.xmin + ((px - pad.l) / iw) * (o.xmax - o.xmin);

  const id = 'clip-' + svg.id;
  const defs = el('defs', {}, svg);
  const cp = el('clipPath', { id }, defs);
  el('rect', { x: pad.l, y: pad.t, width: iw, height: ih }, cp);

  const back = el('g', {}, svg);
  for (const t of o.xticks || []) {
    el('line', { x1: X(t.v), x2: X(t.v), y1: pad.t, y2: pad.t + ih, class: 'grid' }, back);
    text(back, X(t.v), o.h - pad.b + 17, t.label, { class: 'tick', 'text-anchor': 'middle' });
  }
  for (const t of o.yticks || []) {
    el('line', { x1: pad.l, x2: pad.l + iw, y1: Y(t.v), y2: Y(t.v), class: 'grid' }, back);
    text(back, pad.l - 6, Y(t.v) + 4, t.label, { class: 'tick', 'text-anchor': 'end' });
  }
  if (o.ymin < 0 && o.ymax > 0) el('line', { x1: pad.l, x2: pad.l + iw, y1: Y(0), y2: Y(0), class: 'axis' }, back);
  if (o.xmin < 0 && o.xmax > 0) el('line', { x1: X(0), x2: X(0), y1: pad.t, y2: pad.t + ih, class: 'axis' }, back);

  const layer = el('g', { 'clip-path': `url(#${id})` }, svg);
  const ylim = (y) => Math.max(o.ymin - 10 * (o.ymax - o.ymin), Math.min(o.ymax + 10 * (o.ymax - o.ymin), y));
  function path(fn, attrs, n = 500) {
    let d = '';
    for (let i = 0; i <= n; i++) {
      const x = o.xmin + ((o.xmax - o.xmin) * i) / n;
      d += (i ? 'L' : 'M') + X(x).toFixed(1) + ',' + Y(ylim(fn(x))).toFixed(1);
    }
    return el('path', Object.assign({ d, fill: 'none', 'stroke-width': 2.5 }, attrs), layer);
  }
  return { X, Y, invX, layer, path, pad, iw, ih };
}

const piTicks = (max, step = 1) => {
  const out = [];
  for (let k = step; k * PI <= max + 1e-9; k += step) out.push({ v: k * PI, label: k === 1 ? 'π' : `${k}π` });
  return out;
};

// --- Complex numbers and (-1)^x without pi ---------------------------------

function cmul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }

// Principal square root, written to stay accurate near 1.
function csqrt([a, b]) {
  const r = Math.hypot(a, b);
  if (a >= 0) {
    const re = Math.sqrt((r + a) / 2);
    return [re, re ? b / (2 * re) : 0];
  }
  const im = (b < 0 ? -1 : 1) * Math.sqrt((r - a) / 2);
  return [b / (2 * im), im];
}

// ROOTS[j] = (-1)^(1/2^(j+1)): i, sqrt(i), sqrt(sqrt(i)), ...
const ROOTS = [];
{
  let z = [-1, 0];
  for (let j = 0; j < 50; j++) { z = csqrt(z); ROOTS.push(z); }
}

// (-1)^y built from the binary expansion of y: only multiplication and square roots.
function powNeg1(y) {
  const k = Math.floor(y);
  let frac = y - k;
  let z = k % 2 === 0 ? [1, 0] : [-1, 0];
  for (let j = 0; j < ROOTS.length && frac > 0; j++) {
    frac *= 2;
    if (frac >= 1) { z = cmul(z, ROOTS[j]); frac -= 1; }
  }
  return z;
}

// ===========================================================================
// 1. Three triangles
// ===========================================================================
(function triangles() {
  const svg = document.getElementById('tri-svg');
  const read = document.getElementById('tri-read');
  const explain = document.getElementById('tri-explain');
  const splitBtn = document.getElementById('tri-split');
  const cx = 230, cy = 235, R = 175;
  const P = (x, y) => [cx + x * R, cy - y * R];

  // 3-4-5 stop: theta/2 = arctan(3/4), so sin(theta/2) = 3/5 and cos(theta/2) = 4/5.
  const T345 = (2 * Math.atan(3 / 4) * 180) / PI;
  const SNAPS = [60, T345, 90, 120];
  const snapTo = (v) => SNAPS.find((sn) => Math.abs(v - sn) < 0.01) ?? v;

  // Keyed by the apex angle theta (degrees, internal only).
  const EXACT = {
    [T345]: { sin: '3/5', cos: '4/5', chord: '6/5', tip: '(7/25, 24/25)' },
    60: { sin: '1/2', cos: '√3/2', chord: '1', tip: '(1/2, √3/2)' },
    90: { sin: '√2/2', cos: '√2/2', chord: '√2', tip: '(0, 1)' },
    120: { sin: '√3/2', cos: '1/2', chord: '√3', tip: '(−1/2, √3/2)' },
  };
  const WHY = {
    [T345]: 'θ/2 = arctan(3/4): the 3‑4‑5 right triangle shrunk to hypotenuse 1. Half the chord is 3/5 and the cut line is 4/5 (check: 9/25 + 16/25 = 1). So sin(θ/2) = 3/5 and cos(θ/2) = 4/5. This angle is not a neat fraction of π, but the tip still lands on a rational point: (7/25, 24/25).',
    60: 'θ = π/3: all three sides are 1, so the triangle is equilateral. The cut splits the chord 1 into halves of 1/2. By Pythagoras the cut line is √(1 − ¼) = √3/2. So sin(π/6) = 1/2 and cos(π/6) = √3/2. The tip sits at (1/2, √3/2), which also gives cos(π/3) and sin(π/3).',
    90: 'θ = π/2: legs 1 and 1 give a hypotenuse of √(1 + 1) = √2. Halving it gives √2/2, and by symmetry the cut line is also √2/2. So sin(π/4) = cos(π/4) = √2/2. The tip sits straight up at (0, 1).',
    120: 'θ = 2π/3: the chord is √3 (law of cosines: 1 + 1 − 2·cos(2π/3) = 3). Halving it gives √3/2, and the cut line is √(1 − ¾) = 1/2. So sin(π/3) = √3/2 and cos(π/3) = 1/2. The tip sits at (−1/2, √3/2): past π/2, cosine goes negative.',
  };
  // Angles are kept in degrees internally but only ever shown in radians.
  const RAD = { [T345]: '2·arctan(¾)', [T345 / 2]: 'arctan(¾)', 30: 'π/6', 45: 'π/4', 60: 'π/3', 90: 'π/2', 120: '2π/3' };
  const LEIB = { 60: '(4/3)', 90: '2', 120: '(8/3)' }; // theta as a multiple of (1 − 1/3 + 1/5 − …)
  const rad = (deg) => RAD[deg] || fmt((deg * PI) / 180, 3);
  const SERIES_TXT = '(1 − 1/3 + 1/5 − 1/7 + …)';

  let theta = 120, split = true;

  const st = el('g', {}, svg);
  el('line', { x1: -20, x2: 480, y1: cy, y2: cy, class: 'axis' }, st);
  el('line', { x1: cx, x2: cx, y1: 10, y2: 295, class: 'axis' }, st);
  el('circle', { cx, cy, r: R, fill: 'none', stroke: '#333', 'stroke-width': 1.5 }, st);
  text(st, cx + R + 5, cy + 15, '1', { class: 'tick' });
  text(st, cx - R - 5, cy + 15, '−1', { class: 'tick', 'text-anchor': 'end' });
  const g = el('g', {}, svg);
  const handle = el('circle', { r: 9, class: 'handle' }, svg);
  onDrag(handle, svg, (p) => drag(p));

  function arc(r, a0, a1) {
    const [x0, y0] = P(r * Math.cos(a0), r * Math.sin(a0));
    const [x1, y1] = P(r * Math.cos(a1), r * Math.sin(a1));
    return `M${x0},${y0} A${r * R},${r * R} 0 0 0 ${x1},${y1}`;
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const label = (pt, s, attrs) => text(g, pt[0], pt[1] + 5, s, Object.assign({ 'text-anchor': 'middle' }, attrs));

  function render() {
    clear(g);
    const t = (theta * PI) / 180, h = t / 2, half = theta / 2;
    const c = Math.cos(t), s = Math.sin(t);
    const ex = EXACT[theta];
    const O = P(0, 0), A = P(c, s), B = P(1, 0);
    const mx = (1 + c) / 2, my = s / 2, M = P(mx, my);
    const nh = [Math.cos(h), Math.sin(h)]; // direction of the bisector

    // theta as arc length along the circle, labeled outside
    let ad = '';
    for (let i = 0; i <= 60; i++) ad += (i ? 'L' : 'M') + P(Math.cos((t * i) / 60), Math.sin((t * i) / 60)).join(',');
    el('path', { d: ad, fill: 'none', stroke: HI, 'stroke-width': 4, 'stroke-opacity': 0.7, 'stroke-linecap': 'round' }, g);
    const oa = nh[0] > 0.35 ? 'start' : nh[0] < -0.35 ? 'end' : 'middle';
    const tr = rad(theta), lp = P(1.07 * nh[0], 1.07 * nh[1] + 0.03);
    if (tr.length > 6) { // long label: "θ =" above the value
      label([lp[0], lp[1] - 9], 'θ =', { 'text-anchor': oa, style: `fill:${HI};font-size:15px` });
      label([lp[0], lp[1] + 9], tr, { 'text-anchor': oa, style: `fill:${HI};font-size:15px` });
    } else {
      label(lp, `θ = ${tr}`, { 'text-anchor': oa, style: `fill:${HI};font-size:15px` });
    }

    el('polygon', { points: [O, A, B].join(' '), fill: 'rgba(138,180,248,0.08)', stroke: '#ddd', 'stroke-width': 2, 'stroke-linejoin': 'round' }, g);
    label(P(0.5, -0.1), '1', { class: 'big' });
    label(P(c / 2 - 0.09 * s, s / 2 + 0.09 * c), '1', { class: 'big' });

    if (!split) {
      el('path', { d: arc(0.2, 0, t), fill: 'none', stroke: '#ddd', 'stroke-width': 1.5 }, g);
      label(P(mx - 0.11 * nh[0], my - 0.11 * nh[1]), ex ? ex.chord : fmt(2 * Math.sin(h), 3), { class: 'big', style: `fill:${HI}` });
    } else {
      el('polygon', { points: [O, A, M].join(' '), fill: 'rgba(95,214,138,0.13)' }, g);
      el('line', { x1: O[0], y1: O[1], x2: M[0], y2: M[1], stroke: COS, 'stroke-width': 3 }, g);
      el('line', { x1: A[0], y1: A[1], x2: M[0], y2: M[1], stroke: SIN, 'stroke-width': 3 }, g);
      el('line', { x1: B[0], y1: B[1], x2: M[0], y2: M[1], stroke: SIN, 'stroke-width': 3, 'stroke-opacity': 0.45 }, g);
      // right-angle mark at M
      const unit = (p) => { const L = Math.hypot(p[0] - M[0], p[1] - M[1]); return [(p[0] - M[0]) / L * 11, (p[1] - M[1]) / L * 11]; };
      const u = unit(O), v = unit(A);
      el('polyline', { points: `${M[0] + u[0]},${M[1] + u[1]} ${M[0] + u[0] + v[0]},${M[1] + u[1] + v[1]} ${M[0] + v[0]},${M[1] + v[1]}`, fill: 'none', stroke: '#aaa' }, g);
      el('path', { d: arc(0.2, h, t), fill: 'none', stroke: '#ddd', 'stroke-width': 1.5 }, g);
      el('path', { d: arc(0.17, 0, h), fill: 'none', stroke: '#666', 'stroke-width': 1.5 }, g);
      label(P(0.36 * Math.cos(1.5 * h), 0.36 * Math.sin(1.5 * h)), rad(half), rad(half).length > 5 ? { style: 'font-size:11px' } : {});
      const sinL = ex ? ex.sin : fmt(Math.sin(h), 3), cosL = ex ? ex.cos : fmt(Math.cos(h), 3);
      const am = [(c + mx) / 2, (s + my) / 2], bm = [(1 + mx) / 2, my / 2];
      label(P(am[0] + 0.12 * nh[0], am[1] + 0.12 * nh[1]), sinL, { class: 'big', style: `fill:${SIN}` });
      label(P(bm[0] + 0.12 * nh[0], bm[1] + 0.12 * nh[1]), sinL, { class: 'big', style: `fill:${SIN};opacity:.5` });
      label(P(mx / 2 + 0.09 * nh[1], my / 2 - 0.09 * nh[0]), cosL, { class: 'big', style: `fill:${COS}` });
    }

    // tip coordinates
    const far = c > 0.6; // near the right edge: put the label above-left of the tip
    const anchor = far ? 'end' : c > 0.25 ? 'start' : c < -0.25 ? 'end' : 'middle';
    const tp = far ? P(c - 0.04, s + 0.1) : P(1.07 * c, 1.07 * s + 0.04);
    text(g, tp[0], tp[1], ex ? ex.tip : '(cos θ, sin θ)', { class: 'tick', 'text-anchor': anchor });
    handle.setAttribute('cx', A[0]); handle.setAttribute('cy', A[1]);

    const exs = (e, v) => (ex ? e.padEnd(5) + ' ≈ ' : '') + fmt(v, 4);
    const hr = rad(half), pad = ' '.repeat(Math.max(0, 9 - hr.length));
    read.textContent = [
      `θ = ${ex ? RAD[theta] + ' ≈ ' : ''}${fmt(t, 4)}   (${fmt(theta / 180, 3)}π)   θ/2 = ${hr}`,
      `π = 4${SERIES_TXT}`,
      `θ ${LEIB[theta] ? '= ' + RAD[theta] + ' = ' + LEIB[theta] : '≈ ' + fmt((4 * theta) / 180, 3) + '·'}${SERIES_TXT}`,
      ``,
      `sin(${hr})${pad} = ${exs(ex && ex.sin, Math.sin(h))}   (half the chord)`,
      `cos(${hr})${pad} = ${exs(ex && ex.cos, Math.cos(h))}   (the cut line)`,
    ].join('\n');
    explain.textContent = WHY[theta] || 'Drag the handle to one of the buttons\' angles to see an exact value (it snaps).';
    document.querySelectorAll('#tri button[data-theta]').forEach((b) => b.classList.toggle('on', snapTo(+b.dataset.theta) === theta));
    document.querySelectorAll('#tri-table tr[data-half]').forEach((r) => r.classList.toggle('cur', Math.abs(+r.dataset.half - half) < 0.01));
    splitBtn.classList.toggle('on', split);
  }

  function drag(p) {
    let a = (Math.atan2(cy - p.y, p.x - cx) * 180) / PI;
    if (a < 0) a = p.x > cx ? 5 : 175;
    a = Math.max(5, Math.min(175, a));
    a = Math.round(a * 2) / 2;
    for (const snap of SNAPS) if (Math.abs(a - snap) < 3) a = snap;
    theta = a;
    render();
  }

  document.querySelectorAll('#tri button[data-theta]').forEach((b) =>
    b.addEventListener('click', () => { theta = snapTo(+b.dataset.theta); render(); }));
  splitBtn.addEventListener('click', () => { split = !split; render(); });
  render();
})();

// ===========================================================================
// 2. (-1)^x
// ===========================================================================
(function negOne() {
  const plot = document.getElementById('neg-plot');
  const plane = document.getElementById('neg-plane');
  const slider = document.getElementById('neg-x');
  const intBox = document.getElementById('neg-int');
  const read = document.getElementById('neg-read');

  const f = makeFrame(plot, {
    w: 560, h: 280, xmin: -0.2, xmax: 4.2, ymin: -1.3, ymax: 1.3,
    xticks: [0, 1, 2, 3, 4].map((v) => ({ v, label: String(v) })),
    yticks: [-1, 1].map((v) => ({ v, label: String(v) })),
  });
  const curves = el('g', {}, f.layer);
  const reP = el('path', { fill: 'none', stroke: COS, 'stroke-width': 2.5 }, curves);
  const imP = el('path', { fill: 'none', stroke: SIN, 'stroke-width': 2.5 }, curves);
  {
    let dr = '', di = '';
    for (let i = 0; i <= 600; i++) {
      const x = -0.2 + (4.4 * i) / 600, z = powNeg1(x);
      dr += (i ? 'L' : 'M') + f.X(x).toFixed(1) + ',' + f.Y(z[0]).toFixed(1);
      di += (i ? 'L' : 'M') + f.X(x).toFixed(1) + ',' + f.Y(z[1]).toFixed(1);
    }
    reP.setAttribute('d', dr); imP.setAttribute('d', di);
  }
  for (let k = 0; k <= 4; k++) el('circle', { cx: f.X(k), cy: f.Y(k % 2 ? -1 : 1), r: 5, fill: '#fff' }, f.layer);
  text(plot, 48, 30, 'real', { style: `fill:${COS}` });
  text(plot, 86, 30, 'imaginary', { style: `fill:${SIN}` });
  const cur = el('g', {}, plot);
  const hit = el('rect', { x: f.pad.l, y: f.pad.t, width: f.iw, height: f.ih, class: 'hit' }, plot);
  onDrag(hit, plot, (p) => {
    let x = Math.max(0, Math.min(4, f.invX(p.x)));
    if (intBox.checked) x = Math.round(x);
    slider.value = x; render();
  });

  // complex plane
  const C = 120, r = 82;
  const Q = (re, im) => [C + re * r, C - im * r];
  el('line', { x1: 10, x2: 230, y1: C, y2: C, class: 'axis' }, plane);
  el('line', { x1: C, x2: C, y1: 10, y2: 230, class: 'axis' }, plane);
  el('circle', { cx: C, cy: C, r, fill: 'none', stroke: '#333', 'stroke-width': 1.5 }, plane);
  text(plane, C + r + 4, C - 5, '1', { class: 'tick' });
  text(plane, C - r - 4, C - 5, '−1', { class: 'tick', 'text-anchor': 'end' });
  text(plane, C + 5, C - r - 5, 'i', { class: 'tick' });
  text(plane, C + 5, C + r + 14, '−i', { class: 'tick' });
  const pg = el('g', {}, plane);

  function render() {
    const whole = intBox.checked;
    slider.step = whole ? 1 : 0.01;
    let x = +slider.value;
    if (whole) { x = Math.round(x); slider.value = x; }
    curves.style.opacity = whole ? 0.08 : 1;
    const z = powNeg1(x);

    clear(cur);
    el('line', { x1: f.X(x), x2: f.X(x), y1: f.pad.t, y2: f.pad.t + f.ih, stroke: '#666', 'stroke-dasharray': '4 4' }, cur);
    el('circle', { cx: f.X(x), cy: f.Y(z[0]), r: 6, fill: COS, stroke: '#111', 'stroke-width': 2 }, cur);
    el('circle', { cx: f.X(x), cy: f.Y(z[1]), r: 6, fill: SIN, stroke: '#111', 'stroke-width': 2 }, cur);
    el('circle', { cx: f.X(x), cy: f.pad.t + f.ih, r: 8, class: 'handle', style: 'pointer-events:none' }, cur);

    clear(pg);
    if (!whole) {
      let d = '';
      for (let i = 0; i <= 200; i++) { const q = Q(...powNeg1((x * i) / 200)); d += (i ? 'L' : 'M') + q.join(','); }
      el('path', { d, fill: 'none', stroke: HI, 'stroke-width': 2, 'stroke-opacity': 0.6 }, pg);
    }
    const q = Q(z[0], z[1]);
    el('line', { x1: C, y1: C, x2: q[0], y2: q[1], stroke: '#aaa', 'stroke-width': 1.5 }, pg);
    el('line', { x1: q[0], y1: q[1], x2: q[0], y2: C, stroke: SIN, 'stroke-width': 2, 'stroke-dasharray': '3 3' }, pg);
    el('line', { x1: C, y1: C, x2: q[0], y2: C, stroke: COS, 'stroke-width': 3 }, pg);
    el('circle', { cx: q[0], cy: q[1], r: 6, fill: HI }, pg);

    // binary decomposition of the fractional part
    const k = Math.floor(x);
    let frac = Math.round((x - k) * 100) / 100, parts = [];
    let fr = frac;
    for (let j = 1; j <= 7 && fr > 1e-9; j++) {
      fr *= 2;
      if (fr >= 1 - 1e-9) { parts.push(`1/${2 ** j}`); fr -= 1; }
    }
    const lines = [`x = ${fmt(x, 2)}`, `(−1)^x = ${fmtC(z[0], z[1])}`];
    if (frac > 0) lines.push(`x = ${k} + ${parts.join(' + ')}${fr > 1e-9 ? ' + …' : ''}`);
    const special = { 0.5: '(−1)^(1/2) = √−1 = i', 1.5: '(−1)^(3/2) = −i', 2.5: '(−1)^(5/2) = i', 3.5: '(−1)^(7/2) = −i' };
    read.innerHTML = '';
    read.textContent = lines.join('\n');
    if (special[x]) {
      const s = document.createElement('div');
      s.className = 'callout';
      s.textContent = special[x] + '   (purely imaginary)';
      read.appendChild(s);
    }
  }

  slider.addEventListener('input', render);
  intBox.addEventListener('change', render);
  render();
})();

// ===========================================================================
// 3. Series: e^x, cos x, sin x
// ===========================================================================
const SERIES = {
  exp: {
    name: 'eˣ', fn: Math.exp,
    term: (n, x) => x ** n / fact(n),
    label: (n) => (n === 0 ? '1' : n === 1 ? 'x' : `x${sup(n)}/${n}!`),
    sign: () => '+',
    frame: { xmin: -4, xmax: 4, ymin: -3, ymax: 14,
      xticks: [-4, -2, 2, 4].map((v) => ({ v, label: String(v) })),
      yticks: [5, 10].map((v) => ({ v, label: String(v) })) },
  },
  cos: {
    name: 'cos x', fn: Math.cos,
    term: (k, x) => ((k % 2 ? -1 : 1) * x ** (2 * k)) / fact(2 * k),
    label: (k) => (k === 0 ? '1' : `x${sup(2 * k)}/${2 * k}!`),
    sign: (k) => (k % 2 ? '−' : '+'),
  },
  sin: {
    name: 'sin x', fn: Math.sin,
    term: (k, x) => ((k % 2 ? -1 : 1) * x ** (2 * k + 1)) / fact(2 * k + 1),
    label: (k) => (k === 0 ? 'x' : `x${sup(2 * k + 1)}/${2 * k + 1}!`),
    sign: (k) => (k % 2 ? '−' : '+'),
  },
};
SERIES.cos.frame = SERIES.sin.frame = {
  xmin: -3 * PI, xmax: 3 * PI, ymin: -2.5, ymax: 2.5,
  xticks: [-3, -2, -1, 1, 2, 3].map((k) => ({ v: k * PI, label: `${k < 0 ? '−' : ''}${Math.abs(k) === 1 ? '' : Math.abs(k)}π` })),
  yticks: [-2, -1, 1, 2].map((v) => ({ v, label: String(v) })),
};

(function series() {
  const svg = document.getElementById('ser-plot');
  const slider = document.getElementById('ser-n');
  const formula = document.getElementById('ser-formula');
  const read = document.getElementById('ser-read');
  let which = 'exp';

  function render() {
    const S = SERIES[which], N = +slider.value;
    clear(svg);
    const f = makeFrame(svg, Object.assign({ w: 600, h: 300 }, S.frame));
    const color = which === 'sin' ? SIN : which === 'cos' ? COS : HI;
    f.path(S.fn, { stroke: '#999', 'stroke-width': 1.5, 'stroke-dasharray': '5 5' });
    f.path((x) => { let s = 0; for (let n = 0; n < N; n++) s += S.term(n, x); return s; }, { stroke: color });
    text(svg, 48, 30, `${N} term${N > 1 ? 's' : ''}`, { style: `fill:${color}` });
    text(svg, 120, 30, `– – ${S.name}`, { class: 'tick' });

    let html = `${S.name} = `;
    for (let n = 0; n < 7; n++) {
      const sg = S.sign(n);
      const pre = n === 0 ? (sg === '−' ? '−' : '') : ` ${sg} `;
      html += `<span class="t${n < N ? ' on' : ''}">${pre}${S.label(n)}</span>`;
    }
    formula.innerHTML = html + ' <span class="t">+ …</span>';

    const xs = which === 'exp' ? [1, 3] : [PI / 2, PI, 2 * PI];
    const nm = which === 'exp' ? ['1', '3'] : ['π/2', 'π', '2π'];
    read.textContent = xs.map((x, i) => {
      let s = 0; for (let n = 0; n < N; n++) s += S.term(n, x);
      return `x = ${nm[i].padEnd(4)} sum ${fmt(s, 5).padStart(10)}   true ${fmt(S.fn(x), 5).padStart(9)}`;
    }).join('\n');

    document.querySelectorAll('#series button[data-fn]').forEach((b) => b.classList.toggle('on', b.dataset.fn === which));
  }

  document.querySelectorAll('#series button[data-fn]').forEach((b) =>
    b.addEventListener('click', () => { which = b.dataset.fn; render(); }));
  slider.addEventListener('input', render);
  render();

  // Alignment table
  const tbl = document.getElementById('align-table');
  const N = 8;
  const IPOW = ['1', 'i', '−1', '−i'];
  const xTerm = (n) => (n === 0 ? '1' : n === 1 ? 'x' : `x${sup(n)}/${n}!`);
  const rows = [
    ['n', (n) => [String(n), '']],
    ['eˣ', (n) => [(n ? '+ ' : '') + xTerm(n), '']],
    ['iⁿ', (n) => [IPOW[n % 4], n % 2 ? 'im' : 're']],
    ['e^(ix)', (n) => {
      const sg = [ '+', '+', '−', '−' ][n % 4];
      const body = n === 0 ? '1' : n === 1 ? 'ix' : n % 2 ? `i·${xTerm(n)}` : xTerm(n);
      return [(n === 0 ? '' : sg + ' ') + body, n % 2 ? 'im' : 're'];
    }],
    ['cos x', (n) => (n % 2 ? ['·', 'dim'] : [(n === 0 ? '' : (n % 4 === 2 ? '− ' : '+ ')) + xTerm(n), 're'])],
    ['i·sin x', (n) => (n % 2 ? [(n % 4 === 3 ? '− ' : '+ ') + 'i·' + xTerm(n).replace(/^x$/, 'x'), 'im'] : ['·', 'dim'])],
  ];
  let h = '';
  for (const [name, fn] of rows) {
    h += `<tr><th>${name}</th>`;
    for (let n = 0; n < N; n++) { const [s, c] = fn(n); h += `<td class="${c}">${s}</td>`; }
    h += `<td class="dim">…</td></tr>`;
  }
  tbl.innerHTML = h;
})();

// ===========================================================================
// 4. Euler spiral
// ===========================================================================
(function euler() {
  const svg = document.getElementById('eu-svg');
  const xs = document.getElementById('eu-x');
  const ns = document.getElementById('eu-n');
  const read = document.getElementById('eu-read');
  const tbl = document.getElementById('eu-terms');
  const C = 230, R = 115;
  const Q = (re, im) => [C + re * R, C - im * R];

  const defs = el('defs', {}, svg);
  for (const [id, col] of [['ar-re', COS], ['ar-im', SIN]]) {
    const m = el('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, defs);
    el('path', { d: 'M0,0 L10,5 L0,10 z', fill: col }, m);
  }
  el('line', { x1: 0, x2: 460, y1: C, y2: C, class: 'axis' }, svg);
  el('line', { x1: C, x2: C, y1: 0, y2: 460, class: 'axis' }, svg);
  el('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: '#3a3a3a', 'stroke-width': 1.5 }, svg);
  text(svg, C + R + 4, C + 15, '1', { class: 'tick' });
  text(svg, C - R - 4, C + 15, '−1', { class: 'tick', 'text-anchor': 'end' });
  text(svg, C + 6, C - R - 6, 'i', { class: 'tick' });
  text(svg, C + 6, C + R + 16, '−i', { class: 'tick' });
  const g = el('g', {}, svg);
  const handle = el('circle', { r: 9, class: 'handle', style: `fill:${HI}` }, svg);
  onDrag(handle, svg, (p) => {
    let a = Math.atan2(C - p.y, p.x - C);
    if (a < 0) a += 2 * PI;
    xs.value = a; render();
  });

  function render() {
    const x = +xs.value, N = +ns.value;
    clear(g);

    // angle arc
    const steps = 80;
    let d = '';
    for (let i = 0; i <= steps; i++) {
      const a = (x * i) / steps;
      d += (i ? 'L' : 'M') + Q(0.25 * Math.cos(a), 0.25 * Math.sin(a)).join(',');
    }
    el('path', { d, fill: 'none', stroke: '#777', 'stroke-width': 1.5 }, g);
    const lb = Q(0.36 * Math.cos(x / 2), 0.36 * Math.sin(x / 2));
    text(g, lb[0], lb[1] + 4, 'x', { 'text-anchor': 'middle', style: 'font-style:italic' });

    // spiral of terms
    let re = 0, im = 0;
    const rows = [];
    for (let n = 0; n < N; n++) {
      const mag = x ** n / fact(n);
      const k = n % 4;
      const dr = k === 0 ? mag : k === 2 ? -mag : 0;
      const di = k === 1 ? mag : k === 3 ? -mag : 0;
      const [ax, ay] = Q(re, im);
      re += dr; im += di;
      const [bx, by] = Q(re, im);
      const isRe = n % 2 === 0;
      if (mag * R > 1.5) {
        el('line', { x1: ax, y1: ay, x2: bx, y2: by, stroke: isRe ? COS : SIN, 'stroke-width': 2.5, 'marker-end': `url(#${isRe ? 'ar-re' : 'ar-im'})` }, g);
      }
      rows.push({ n, k, mag, re, im });
    }
    const [px, py] = Q(re, im);
    el('circle', { cx: px, cy: py, r: 4.5, fill: '#fff' }, g);

    const [tx, ty] = Q(Math.cos(x), Math.sin(x));
    el('line', { x1: C, y1: C, x2: tx, y2: ty, stroke: HI, 'stroke-width': 1, 'stroke-dasharray': '3 4' }, g);
    handle.setAttribute('cx', tx); handle.setAttribute('cy', ty);

    read.textContent = [
      `x = ${fmt(x, 4)}   (${fmt(x / PI, 3)}π)`,
      `partial sum   = ${fmtC(re, im)}`,
      `cos x + i sin x = ${fmtC(Math.cos(x), Math.sin(x))}`,
    ].join('\n');

    const IPOW = ['1', 'i', '−1', '−i'];
    let h = '<thead><tr><th>n</th><th>iⁿ</th><th>xⁿ/n!</th><th>real (cos)</th><th>imag (sin)</th></tr></thead><tbody>';
    for (const r of rows) {
      const isRe = r.n % 2 === 0;
      const signed = (r.k >= 2 ? -1 : 1) * r.mag;
      h += `<tr><td>${r.n}</td><td>${IPOW[r.k]}</td><td>${fmt(r.mag, 5)}</td>` +
        `<td class="re">${isRe ? fmt(signed, 5) : ''}</td><td class="im">${isRe ? '' : fmt(signed, 5)}</td></tr>`;
    }
    h += `</tbody><tfoot><tr><td colspan="3">sum</td><td class="re">${fmt(re, 5)}</td><td class="im">${fmt(im, 5)}</td></tr>` +
      `<tr><td colspan="3">cos x, sin x</td><td>${fmt(Math.cos(x), 5)}</td><td>${fmt(Math.sin(x), 5)}</td></tr></tfoot>`;
    tbl.innerHTML = h;
  }

  xs.addEventListener('input', render);
  ns.addEventListener('input', render);
  document.querySelectorAll('#euler button[data-x]').forEach((b) =>
    b.addEventListener('click', () => { xs.value = b.dataset.x; render(); }));
  render();
})();
