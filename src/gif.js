// Animated GIF encoder (GIF89a), written from the spec: global palette, LZW-compressed frames
// with variable code sizes and clear codes, per-frame delays, looping, and full transparency.
// Frames are arrays of colour strings ('#rrggbb') or null for transparent, width*height long.

export function encodeGif(frames, width, height, { delays = [], loop = 0, scale = 1 } = {}) {
  const W = width * scale, H = height * scale;
  // Palette: every colour used, index 0 reserved for transparency when any pixel is empty.
  const transparent = frames.some((f) => f.some((c) => c == null));
  const colors = [];
  const index = new Map();
  if (transparent) colors.push('#000000');
  for (const f of frames) for (const c of f) if (c != null && !index.has(c)) { index.set(c, colors.length); colors.push(c); }
  if (colors.length > 256) throw new Error(`GIF allows 256 colours; this animation uses ${colors.length}`);
  let bits = 1;
  while (1 << bits < Math.max(2, colors.length)) bits++;
  const out = [];
  const byte = (b) => out.push(b & 255);
  const word = (w) => { byte(w); byte(w >> 8); };
  const str = (s) => { for (const ch of s) byte(ch.charCodeAt(0)); };
  str('GIF89a');
  word(W); word(H);
  byte(0x80 | ((bits - 1) << 4) | (bits - 1)); // global colour table, colour resolution, table size
  byte(0); byte(0);
  for (let i = 0; i < 1 << bits; i++) {
    const c = colors[i] || '#000000';
    byte(parseInt(c.slice(1, 3), 16)); byte(parseInt(c.slice(3, 5), 16)); byte(parseInt(c.slice(5, 7), 16));
  }
  if (frames.length > 1) { // NETSCAPE2.0 looping extension
    byte(0x21); byte(0xff); byte(11); str('NETSCAPE2.0'); byte(3); byte(1); word(loop); byte(0);
  }
  frames.forEach((f, k) => {
    const delay = Math.round((delays[k] ?? 100) / 10);
    // Graphic control: dispose to background (2) so transparent areas don't keep old pixels.
    byte(0x21); byte(0xf9); byte(4); byte((2 << 2) | (transparent ? 1 : 0)); word(delay); byte(0); byte(0);
    byte(0x2c); word(0); word(0); word(W); word(H); byte(0);
    const px = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = f[Math.floor(y / scale) * width + Math.floor(x / scale)];
      px[y * W + x] = c == null ? 0 : index.get(c);
    }
    const minCode = Math.max(2, bits);
    byte(minCode);
    const data = lzw(px, minCode);
    for (let i = 0; i < data.length; i += 255) { const n = Math.min(255, data.length - i); byte(n); for (let j = 0; j < n; j++) out.push(data[i + j]); }
    byte(0);
  });
  byte(0x3b);
  return Uint8Array.from(out);
}

// GIF-flavoured LZW: codes grow from minCode+1 bits up to 12; on a full table, emit a clear code.
export function lzw(px, minCode) {
  const clear = 1 << minCode, eoi = clear + 1;
  const out = [];
  let acc = 0, accBits = 0, size = minCode + 1;
  const emit = (code) => {
    acc |= code << accBits;
    accBits += size;
    while (accBits >= 8) { out.push(acc & 255); acc >>>= 8; accBits -= 8; }
  };
  let dict = new Map(), next = eoi + 1;
  emit(clear);
  let prefix = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = px[i];
    const key = prefix * 4096 + k;
    const hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > 1 << size && size < 12) size++;
    } else {
      emit(clear);
      dict = new Map(); next = eoi + 1; size = minCode + 1;
    }
    prefix = k;
  }
  if (px.length) emit(prefix);
  emit(eoi);
  if (accBits > 0) out.push(acc & 255);
  return out;
}
