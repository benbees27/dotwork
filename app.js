// dotwork: the editor. A sprite is { w, h, frames: [array of '#rrggbb' or null] }, saved to
// localStorage after every change. Undo keeps whole-sprite snapshots (sprites are small).

import { encodeGif } from './src/gif.js';
import { linePoints, rectPoints, ellipsePoints, floodFill } from './src/draw.js';

const $ = (q) => document.querySelector(q);
function h(tag, attrs = {}, ...kids) {
  const el = tag === 'svg' || tag === 'path' ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k === 'class' && el instanceof SVGElement ? 'class' : k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const toast = (m) => { const t = h('div', { class: 'toast', role: 'status', text: m }); $('#toasts').append(t); setTimeout(() => t.remove(), 3500); };

// An original 24-colour palette: warm darks, skin and earth tones, greens, blues, and highlights.
const PALETTE = ['#191715', '#3a3127', '#6b5444', '#a07c5f', '#d9b48f', '#f4e4cc', '#ffffff', null,
  '#5a1e2a', '#a33b3b', '#f07b57', '#f3c969', '#fff3a8', '#2f4a2b', '#4f8a3c', '#9ccc5a',
  '#1d2b4f', '#2f5ea8', '#5aa7e0', '#a8e0f0', '#46355e', '#8a5fb0', '#d68ac0', '#7a7a80'];
const TOOLS = [
  ['pencil', 'Pencil', 'B', 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3'],
  ['eraser', 'Eraser', 'E', 'M8 20h12M5 15l9-9 5 5-9 9H8z'],
  ['fill', 'Fill', 'G', 'M5 11l7-7 7 7-7 7zM19 15c1 2 2 3 2 4a2 2 0 01-4 0c0-1 1-2 2-4z'],
  ['line', 'Line', 'L', 'M5 19L19 5'],
  ['rect', 'Rectangle', 'R', 'M5 6h14v12H5z'],
  ['ellipse', 'Ellipse', 'O', 'M12 5c4 0 8 3 8 7s-4 7-8 7-8-3-8-7 4-7 8-7z'],
  ['picker', 'Colour picker', 'I', 'M14 4l6 6-2 2-6-6zM12 8l-7 7v4h4l7-7'],
];

const S = { tool: 'pencil', color: '#f07b57', frame: 0, playing: true, zoom: 16, fill: false };
let sprite = null, undo = [], redo = [];

function demo() {
  // A small slime that squashes and stretches as it bounces: four frames, drawn in code.
  const w = 24, h = 24, frames = [];
  const shapes = [[7, 6], [8, 5], [9, 4], [8, 5]];
  shapes.forEach(([rx, ry], k) => {
    const px = new Array(w * h).fill(null);
    const cx = 11.5, base = 20, cy = base - ry;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (y <= base && d <= 1) px[y * w + x] = d > 0.72 ? '#2f4a2b' : y < cy - ry * 0.35 && x < cx - 1 ? '#9ccc5a' : '#4f8a3c';
    }
    for (let x = Math.round(cx - rx + 1); x <= Math.round(cx + rx - 1); x++) if (!px[(base + 1) * w + x]) px[(base + 1) * w + x] = '#3a3127';
    const eyeY = Math.round(cy - 1);
    for (const ex of [Math.round(cx - 3), Math.round(cx + 2)]) { px[eyeY * w + ex] = '#191715'; px[(eyeY - 1) * w + ex] = '#191715'; px[(eyeY - 1) * w + ex + (k % 2)] = '#ffffff'; }
    px[Math.round(cy - ry * 0.6) * w + Math.round(cx - rx * 0.45)] = '#fff3a8';
    frames.push(px);
  });
  return { w, h, frames };
}

// ---------- persistence ----------
const valid = (s) => s && Number.isInteger(s.w) && Number.isInteger(s.h) && s.w > 0 && s.h > 0 && s.w <= 128 && s.h <= 128 && Array.isArray(s.frames) && s.frames.length && s.frames.every((f) => Array.isArray(f) && f.length === s.w * s.h && f.every((c) => c === null || /^#[0-9a-f]{6}$/.test(c)));
function save() { try { localStorage.setItem('dotwork.sprite', JSON.stringify(sprite)); } catch { /* quota or private mode */ } }
function snapshot() { undo.push(JSON.stringify(sprite)); if (undo.length > 200) undo.shift(); redo = []; }
function restore(json) { sprite = JSON.parse(json); S.frame = Math.min(S.frame, sprite.frames.length - 1); renderAll(); save(); }

// ---------- canvas ----------
const canvas = $('#canvas'), ctx = canvas.getContext('2d');
let overlay = null; // points previewed while dragging a shape
function fitZoom() {
  const st = $('#stage');
  S.zoom = Math.max(4, Math.floor(Math.min((st.clientWidth - 64) / sprite.w, (st.clientHeight - 64) / sprite.h)));
  canvas.width = sprite.w * S.zoom; canvas.height = sprite.h * S.zoom;
}
function drawCanvas() {
  const { w, h } = sprite, z = S.zoom;
  const px = sprite.frames[S.frame];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    ctx.fillStyle = (x + y) % 2 ? '#2a2622' : '#332e29';
    ctx.fillRect(x * z, y * z, z, z);
  }
  if ($('#opt-onion').checked && sprite.frames.length > 1) {
    const prev = sprite.frames[(S.frame - 1 + sprite.frames.length) % sprite.frames.length];
    ctx.globalAlpha = 0.25;
    prev.forEach((c, i) => { if (c) { ctx.fillStyle = c; ctx.fillRect((i % w) * z, ((i / w) | 0) * z, z, z); } });
    ctx.globalAlpha = 1;
  }
  px.forEach((c, i) => { if (c) { ctx.fillStyle = c; ctx.fillRect((i % w) * z, ((i / w) | 0) * z, z, z); } });
  if (overlay) {
    ctx.fillStyle = S.tool === 'eraser' ? 'rgba(255,255,255,0.35)' : S.color || 'rgba(255,255,255,0.35)';
    for (const [x, y] of overlay) if (x >= 0 && y >= 0 && x < w && y < h) ctx.fillRect(x * z, y * z, z, z);
  }
  if ($('#opt-grid').checked && z >= 8) {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < w; x++) { ctx.moveTo(x * z + 0.5, 0); ctx.lineTo(x * z + 0.5, h * z); }
    for (let y = 1; y < h; y++) { ctx.moveTo(0, y * z + 0.5); ctx.lineTo(w * z, y * z + 0.5); }
    ctx.stroke();
  }
  if ($('#opt-mirror').checked) { ctx.fillStyle = 'rgba(240,123,87,0.5)'; ctx.fillRect((w / 2) * z - 1, 0, 2, h * z); }
}

const cellAt = (e) => { const r = canvas.getBoundingClientRect(); return [Math.floor(((e.clientX - r.left) / r.width) * sprite.w), Math.floor(((e.clientY - r.top) / r.height) * sprite.h)]; };
const mirror = (pts) => ($('#opt-mirror').checked ? [...pts, ...pts.map(([x, y]) => [sprite.w - 1 - x, y])] : pts);
function plot(pts, color) {
  const px = sprite.frames[S.frame];
  for (const [x, y] of mirror(pts)) if (x >= 0 && y >= 0 && x < sprite.w && y < sprite.h) px[y * sprite.w + x] = color;
}

let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.button !== 2) return;
  canvas.setPointerCapture(e.pointerId);
  const [x, y] = cellAt(e);
  const color = S.tool === 'eraser' || e.button === 2 ? null : S.color;
  if (S.tool === 'picker') { pickColor(sprite.frames[S.frame][y * sprite.w + x] ?? null); return; }
  snapshot();
  if (S.tool === 'fill') {
    floodFill(sprite.frames[S.frame], sprite.w, sprite.h, x, y, color);
    if ($('#opt-mirror').checked) floodFill(sprite.frames[S.frame], sprite.w, sprite.h, sprite.w - 1 - x, y, color);
    commit();
    return;
  }
  drag = { x0: x, y0: y, last: [x, y], color };
  if (S.tool === 'pencil' || S.tool === 'eraser') { plot([[x, y]], color); drawCanvas(); }
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const [x, y] = cellAt(e);
  if (S.tool === 'pencil' || S.tool === 'eraser') {
    plot(linePoints(drag.last[0], drag.last[1], x, y), drag.color);
    drag.last = [x, y];
  } else {
    const pts = S.tool === 'line' ? linePoints(drag.x0, drag.y0, x, y) : S.tool === 'rect' ? rectPoints(drag.x0, drag.y0, x, y, e.shiftKey) : ellipsePoints(drag.x0, drag.y0, x, y, e.shiftKey);
    overlay = mirror(pts);
    drag.pts = pts;
  }
  drawCanvas();
});
canvas.addEventListener('pointerup', () => {
  if (!drag) return;
  if (drag.pts) plot(drag.pts, drag.color);
  drag = null; overlay = null;
  commit();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
function commit() { drawCanvas(); renderFrames(); save(); }

// ---------- palette, tools, frames ----------
function pickColor(c) {
  S.color = c;
  $('#cur').className = `swatch big${c ? '' : ' clear'}`;
  $('#cur').style.background = c || '';
  $('#hex').textContent = c || 'transparent';
  if (c) $('#picker').value = c;
  for (const b of $('#palette').children) b.setAttribute('aria-selected', String(b.dataset.c === String(c)));
}
function renderPalette() {
  $('#palette').replaceChildren(...PALETTE.map((c) => h('button', { 'data-c': String(c), role: 'option', 'aria-label': c || 'transparent', title: c || 'Transparent', class: c ? '' : 'swatch clear', style: c ? `background:${c}` : '', onclick: () => pickColor(c) })));
}
function renderTools() {
  const tools = TOOLS.map(([id, name, key, d]) => h('button', { class: 'tool', 'aria-pressed': String(S.tool === id), title: `${name} (${key})`, 'aria-label': name, onclick: () => setTool(id) },
    h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, h('path', { d })), h('kbd', { text: key })));
  tools.splice(3, 0, h('div', { class: 'sep' }));
  $('#tools').replaceChildren(...tools);
}
function setTool(t) { S.tool = t; renderTools(); }

function thumb(px, size = 76) {
  const c = h('canvas', { width: String(sprite.w), height: String(sprite.h), 'aria-hidden': 'true' });
  const g = c.getContext('2d');
  px.forEach((col, i) => { if (col) { g.fillStyle = col; g.fillRect(i % sprite.w, (i / sprite.w) | 0, 1, 1); } });
  return c;
}
function renderFrames() {
  const list = sprite.frames.map((px, k) => h('button', { class: 'frame', 'aria-current': String(k === S.frame), 'aria-label': `Frame ${k + 1}`, onclick: () => { S.frame = k; drawCanvas(); renderFrames(); } }, thumb(px), h('span', { class: 'n', text: String(k + 1) })));
  const act = (label, fn, title) => h('button', { title, onclick: fn }, label);
  $('#frames').replaceChildren(...list, h('div', { class: 'frame-actions' },
    act('Add', () => { snapshot(); sprite.frames.splice(S.frame + 1, 0, new Array(sprite.w * sprite.h).fill(null)); S.frame++; renderAll(); save(); }, 'Add an empty frame after this one'),
    act('Duplicate', () => { snapshot(); sprite.frames.splice(S.frame + 1, 0, sprite.frames[S.frame].slice()); S.frame++; renderAll(); save(); }, 'Copy this frame'),
    act('Move left', () => { if (S.frame === 0) return; snapshot(); const f = sprite.frames.splice(S.frame, 1)[0]; sprite.frames.splice(--S.frame, 0, f); renderAll(); save(); }, 'Move this frame earlier'),
    act('Delete', () => { if (sprite.frames.length < 2) return toast('A sprite needs at least one frame'); snapshot(); sprite.frames.splice(S.frame, 1); S.frame = Math.max(0, S.frame - 1); renderAll(); save(); }, 'Delete this frame')));
}

// ---------- preview ----------
const preview = $('#preview'), pctx = preview.getContext('2d');
let tick = 0, lastT = 0;
function animate(t) {
  const fps = +$('#fps').value;
  if (t - lastT > 1000 / fps) { lastT = t; if (S.playing) tick = (tick + 1) % sprite.frames.length; drawPreview(); }
  requestAnimationFrame(animate);
}
function drawPreview() {
  const k = S.playing ? tick % sprite.frames.length : S.frame;
  preview.width = sprite.w; preview.height = sprite.h;
  sprite.frames[k].forEach((c, i) => { if (c) { pctx.fillStyle = c; pctx.fillRect(i % sprite.w, (i / sprite.w) | 0, 1, 1); } });
}
$('#btn-play').onclick = () => { S.playing = !S.playing; $('#btn-play').textContent = S.playing ? 'Pause' : 'Play'; drawPreview(); };

// ---------- export / import ----------
const scale = () => +$('#scale').value;
function download(name, blob) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function toPng(framesList, name) {
  const z = scale(), c = document.createElement('canvas');
  c.width = sprite.w * z * framesList.length; c.height = sprite.h * z;
  const g = c.getContext('2d');
  framesList.forEach((px, k) => px.forEach((col, i) => { if (col) { g.fillStyle = col; g.fillRect((k * sprite.w + (i % sprite.w)) * z, ((i / sprite.w) | 0) * z, z, z); } }));
  c.toBlob((b) => download(name, b), 'image/png');
}
$('#btn-png').onclick = () => toPng([sprite.frames[S.frame]], `sprite-frame${S.frame + 1}.png`);
$('#btn-sheet').onclick = () => toPng(sprite.frames, `sprite-sheet-${sprite.frames.length}f.png`);
$('#btn-gif').onclick = () => {
  try {
    const gif = encodeGif(sprite.frames, sprite.w, sprite.h, { delays: sprite.frames.map(() => 1000 / +$('#fps').value), scale: scale() });
    download('sprite.gif', new Blob([gif], { type: 'image/gif' }));
    toast(`Saved a ${sprite.frames.length}-frame GIF, ${(gif.length / 1024).toFixed(1)} KB`);
  } catch (e) { toast(e.message); }
};
$('#btn-import').onclick = () => $('#file').click();
$('#file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const img = await createImageBitmap(f).catch(() => null);
  if (!img) return toast('That image could not be read');
  if (img.width > 128 || img.height > 128) return toast(`Images up to 128×128 pixels can be edited; this one is ${img.width}×${img.height}`);
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data;
  const px = [];
  for (let i = 0; i < d.length; i += 4) px.push(d[i + 3] < 128 ? null : `#${[d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
  snapshot();
  sprite = { w: img.width, h: img.height, frames: [px] };
  S.frame = 0;
  renderAll(); save();
};
const SIZES = [16, 24, 32, 48, 64];
$('#size').replaceChildren(...SIZES.map((s) => h('option', { value: String(s) }, `${s}×${s}`)));
$('#btn-new').onclick = () => { const s = +$('#size').value; snapshot(); sprite = { w: s, h: s, frames: [new Array(s * s).fill(null)] }; S.frame = 0; renderAll(); save(); toast('New sprite. Ctrl+Z brings the old one back'); };

// ---------- keyboard ----------
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, select')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) { if (redo.length) { undo.push(JSON.stringify(sprite)); restore(redo.pop()); } } else if (undo.length) { redo.push(JSON.stringify(sprite)); restore(undo.pop()); } return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = TOOLS.find(([, , key]) => key.toLowerCase() === k);
  if (t) return setTool(t[0]);
  if (k === 'm') { $('#opt-mirror').checked = !$('#opt-mirror').checked; drawCanvas(); }
  if (k === ',' || k === 'arrowleft') { S.frame = (S.frame - 1 + sprite.frames.length) % sprite.frames.length; drawCanvas(); renderFrames(); }
  if (k === '.' || k === 'arrowright') { S.frame = (S.frame + 1) % sprite.frames.length; drawCanvas(); renderFrames(); }
});
for (const id of ['#opt-grid', '#opt-onion', '#opt-mirror']) $(id).onchange = drawCanvas;
$('#picker').oninput = (e) => pickColor(e.target.value);
new ResizeObserver(() => { fitZoom(); drawCanvas(); }).observe($('#stage'));

function renderAll() { $('#size').value = String(SIZES.includes(sprite.w) ? sprite.w : 32); fitZoom(); drawCanvas(); renderFrames(); drawPreview(); }

// ---------- start ----------
let stored = null;
try { stored = JSON.parse(localStorage.getItem('dotwork.sprite')); } catch { /* corrupt or blocked */ }
sprite = valid(stored) ? stored : demo();
renderTools(); renderPalette(); pickColor(S.color); renderAll();
requestAnimationFrame(animate);
