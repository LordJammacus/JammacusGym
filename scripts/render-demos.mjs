// Generate offline instructional animations at build time. No rendering runtime on the phone.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gif } from './gif.mjs';
import { pose } from './poses.mjs';

const width = 360, height = 260;
const palette = [[16, 24, 39], [32, 44, 63]];
const colors = {};
for (const [name, rgb] of Object.entries({
  skin: [248, 183, 134], hair: [68, 56, 71], shirt: [60, 223, 196],
  shorts: [72, 118, 227], shoe: [224, 242, 255], steel: [144, 169, 203],
  pad: [86, 105, 141], plate: [72, 147, 255], grip: [254, 197, 84],
})) {
  colors[name] = palette.length;
  for (let n = 0; n < 7; n++) palette.push(rgb.map(v => Math.min(255, Math.round(v * (0.53 + n * 0.09)))));
}

// Orthographic camera. Fit the union of all poses so nothing jumps or clips.
function project({ parts, angle }) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return parts.flatMap(({ a, b, r, endRadius, color }) => [a, b].map(([x, y, z], i) => {
    const depth = x * s + z * c;
    return { x: x * c - z * s, y: -y + depth * 0.11, z: depth + y * 0.11, r: i ? endRadius : r, color: colors[color] };
  }));
}

function render(points, { centerX, centerY, scale }) {
  const pixels = new Uint8Array(width * height);
  const depth = new Float32Array(pixels.length).fill(-Infinity);
  for (let y = 10; y < height; y += 20) {
    for (let x = 10; x < width; x += 20) pixels[y * width + x] = 1;
  }
  // Sweep tapered spheres between joints, keeping the frontmost surface per pixel.
  for (let i = 0; i < points.length; i += 2) {
    const a = points[i], b = points[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * scale));
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const x = width / 2 + (a.x + (b.x - a.x) * t - centerX) * scale;
      const y = height / 2 + (a.y + (b.y - a.y) * t - centerY) * scale;
      const z = (a.z + (b.z - a.z) * t) * scale;
      const r = (a.r + (b.r - a.r) * t) * scale;
      for (let row = Math.ceil(y - r); row <= y + r; row++) {
        const dy = row - y;
        const half = Math.sqrt(r * r - dy * dy);
        for (let col = Math.ceil(x - half); col <= x + half; col++) {
          const dx = col - x;
          const dz = Math.sqrt(Math.max(0, half * half - dx * dx));
          const index = row * width + col;
          if (z + dz <= depth[index]) continue;
          depth[index] = z + dz;
          pixels[index] = a.color + Math.max(0, Math.min(6, Math.round(2 + (2 * dz - 3 * dy - dx) / r)));
        }
      }
    }
  }
  return pixels;
}

function animation(id) {
  const steps = 12;
  const poses = Array.from({ length: steps + 1 }, (_, i) =>
    project(pose(id, (1 - Math.cos(Math.PI * i / steps)) / 2)));
  const all = poses.flat();
  const min = key => Math.min(...all.map(p => p[key] - p.r));
  const max = key => Math.max(...all.map(p => p[key] + p.r));
  const view = {
    centerX: (min('x') + max('x')) / 2,
    centerY: (min('y') + max('y')) / 2,
    scale: Math.min((width - 36) / (max('x') - min('x')), (height - 32) / (max('y') - min('y'))),
  };
  const images = poses.map(p => render(p, view));
  const frames = images.map((pixels, i) => ({ pixels, delay: i === 0 ? 36 : i === steps ? (id.includes('plank') ? 175 : 36) : 9 }));
  for (const pixels of images.slice(1, -1).reverse()) frames.push({ pixels, delay: 12 });
  return gif(width, height, palette, frames);
}

const cues = JSON.parse(readFileSync('src/constants/formCues.json', 'utf8'));
mkdirSync('public/demos', { recursive: true });
for (const id of Object.keys(cues)) writeFileSync('public/demos/' + id + '.gif', animation(id));
console.log('Rendered ' + Object.keys(cues).length + ' exercise demos.');
