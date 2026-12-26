// Indexed GIF89a with a shared palette. Encode only the rectangle that changed.
export function gif(width, height, palette, frames) {
  const bytes = [];
  const word = n => bytes.push(n & 255, n >> 8);
  const text = s => bytes.push(...Buffer.from(s));
  text('GIF89a');
  word(width);
  word(height);
  bytes.push(0xf7, 0, 0);
  for (let i = 0; i < 256; i++) bytes.push(...(palette[i] ?? [0, 0, 0]));
  bytes.push(33, 255, 11);
  text('NETSCAPE2.0');
  bytes.push(3, 1, 0, 0, 0);
  let last;
  for (const { pixels, delay } of frames) {
    let x0 = width, y0 = height, x1 = 0, y1 = 0;
    for (let i = 0; i < pixels.length; i++) {
      if (last && pixels[i] === last[i]) continue;
      const x = i % width, y = Math.floor(i / width);
      x0 = Math.min(x, x0);
      x1 = Math.max(x, x1);
      y0 = Math.min(y, y0);
      y1 = Math.max(y, y1);
    }
    if (x1 < x0) x0 = y0 = 0;
    bytes.push(33, 249, 4, 4);
    word(delay);
    bytes.push(0, 0, 44);
    [x0, y0, x1 - x0 + 1, y1 - y0 + 1].forEach(word);
    bytes.push(0, 8);
    const data = [];
    const table = new Map();
    let bits = 9, next = 258, buffer = 0, count = 0;
    function emit(code) {
      buffer |= code << count;
      count += bits;
      while (count >= 8) {
        data.push(buffer & 255);
        buffer >>>= 8;
        count -= 8;
      }
      if (next === (1 << bits) && bits < 12) bits++;
    }
    emit(256);
    let prefix;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const value = pixels[y * width + x];
        if (prefix === undefined) { prefix = value; continue; }
        const key = prefix * 256 + value;
        const match = table.get(key);
        if (match !== undefined) { prefix = match; continue; }
        emit(prefix);
        if (next === 4096) {
          emit(256);
          table.clear();
          bits = 9;
          next = 258;
        } else {
          table.set(key, next++);
        }
        prefix = value;
      }
    }
    emit(prefix);
    emit(257);
    if (count) data.push(buffer & 255);
    for (let i = 0; i < data.length; i += 255) {
      const block = data.slice(i, i + 255);
      bytes.push(block.length, ...block);
    }
    bytes.push(0);
    last = pixels;
  }
  bytes.push(59);
  return Buffer.from(bytes);
}
