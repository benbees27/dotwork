import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeGif } from '../src/gif.js';
import { linePoints, rectPoints, ellipsePoints, floodFill } from '../src/draw.js';

let seed = 5;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

// Decode with Pillow and print every frame's pixels and duration as JSON.
const DECODE = `
import json, sys
from PIL import Image, ImageSequence
im = Image.open(sys.argv[1])
out = {"size": im.size, "loop": im.info.get("loop"), "frames": []}
for f in ImageSequence.Iterator(im):
    rgba = f.convert("RGBA")
    px = ["#%02x%02x%02x" % p[:3] if p[3] else None for p in rgba.getdata()]
    out["frames"].append({"duration": f.info.get("duration"), "px": px})
print(json.dumps(out))
`;

test('GIFs decode in Pillow to exactly the frames that were encoded', { timeout: 120000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'dotwork-'));
  writeFileSync(join(dir, 'decode.py'), DECODE);
  let checked = 0;
  try {
    for (let t = 0; t < 24; t++) {
      const w = 1 + Math.floor(rand() * 40), h = 1 + Math.floor(rand() * 40);
      const ncol = [1, 2, 3, 7, 16, 60, 200, 255][t % 8];
      const pal = Array.from({ length: ncol }, (_, i) => `#${((i * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, '0')}`);
      const withHoles = t % 3 === 0;
      const nf = 1 + (t % 4);
      // Mostly-flat frames compress well; noisy ones overflow the 4096-code table and force clear codes.
      const frames = Array.from({ length: nf }, (_, k) => Array.from({ length: w * h }, (_, i) => (withHoles && rand() < 0.2 ? null : pal[t % 2 ? Math.floor(rand() * ncol) : (Math.floor(i / 7) + k) % ncol])));
      if (new Set(frames.flat().filter(Boolean)).size + (withHoles ? 1 : 0) > 256) continue;
      const scale = t % 5 === 0 ? 3 : 1;
      const delays = frames.map((_, k) => 60 + 20 * k);
      const file = join(dir, `t${t}.gif`);
      writeFileSync(file, encodeGif(frames, w, h, { delays, scale }));
      const r = spawnSync('python', [join(dir, 'decode.py'), file], { encoding: 'utf8', maxBuffer: 1 << 26 });
      assert.equal(r.status, 0, r.stderr);
      const got = JSON.parse(r.stdout);
      assert.deepEqual(got.size, [w * scale, h * scale]);
      got.frames.forEach((f, k) => {
        const want = [];
        for (let y = 0; y < h * scale; y++) for (let x = 0; x < w * scale; x++) want.push(frames[k][Math.floor(y / scale) * w + Math.floor(x / scale)]);
        const bad = f.px.findIndex((p, i) => p !== want[i]);
        assert.equal(bad, -1, `test ${t} frame ${k} (${w}x${h}, ${ncol} colours, scale ${scale}): pixel ${bad} is ${f.px[bad]}, want ${want[bad]}`);
        if (got.frames.length === nf) assert.equal(f.duration, delays[k], `test ${t} frame ${k} delay`);
        checked++;
      });
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  assert.ok(checked >= 30, `checked ${checked} frames`);
});

test('lines, rectangles and ellipses', () => {
  assert.deepEqual(linePoints(0, 0, 3, 0), [[0, 0], [1, 0], [2, 0], [3, 0]]);
  assert.deepEqual(linePoints(0, 0, 2, 2), [[0, 0], [1, 1], [2, 2]]);
  const steep = linePoints(5, 1, 1, 9);
  assert.deepEqual(steep[0], [5, 1]);
  assert.deepEqual(steep[steep.length - 1], [1, 9]);
  for (let i = 1; i < steep.length; i++) assert.ok(Math.abs(steep[i][0] - steep[i - 1][0]) <= 1 && Math.abs(steep[i][1] - steep[i - 1][1]) <= 1, 'connected');
  assert.equal(rectPoints(0, 0, 3, 2, false).length, 10);
  assert.equal(rectPoints(3, 2, 0, 0, true).length, 12);
  const e = ellipsePoints(0, 0, 9, 9, true);
  const key = new Set(e.map(([x, y]) => `${x},${y}`));
  for (const [x, y] of e) assert.ok(key.has(`${9 - x},${y}`) && key.has(`${x},${9 - y}`), 'symmetric');
  assert.ok(ellipsePoints(0, 0, 9, 9, false).length < e.length);
});

test('flood fill stays inside its region', () => {
  const w = 5, h = 5, a = 'a', b = 'b';
  const px = [
    a, a, b, a, a,
    a, a, b, a, a,
    b, b, b, a, a,
    a, a, a, a, a,
    a, a, a, a, b,
  ];
  assert.equal(floodFill(px, w, h, 0, 0, 'c').length, 4);
  assert.deepEqual(px.slice(0, 2), ['c', 'c']);
  assert.equal(px[3], 'a');
  assert.deepEqual(floodFill(px, w, h, 0, 0, 'c'), []);
});
