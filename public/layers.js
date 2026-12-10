window.ConcertoLayers = {
  create(field) {
    const BINS = 96;
    const SIZE = 520;
    const noise = makeNoise(128, 11);

    const canvas = document.createElement('canvas');
    canvas.className = 'ink-canvas';
    field.appendChild(canvas);
    const view = canvas.getContext('2d', { alpha: false });
    const sheet = document.createElement('canvas');
    const sheetCtx = sheet.getContext('2d');

    const stains = [];
    const open = [];
    const hands = [0, 1, 2, 3].map(() => ({
      down: false,
      stain: null,
      x: 0,
      y: 0,
      travel: 0,
      since: 0,
    }));
    let lastKind = -1;
    let paintTurn = 0;
    const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
    const touch = {
      x: 0.5, y: 0.5, tx: 0.5, ty: 0.5,
      x2: 0.5, y2: 0.5, tx2: 0.5, ty2: 0.5,
      x3: 0.5, y3: 0.5, tx3: 0.5, ty3: 0.5,
      x4: 0.5, y4: 0.5, tx4: 0.5, ty4: 0.5,
      active: 0, second: 0, third: 0, fourth: 0,
    };
    let width = 0;
    let height = 0;
    let last = 0;

    function resize() {
      const rect = field.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (nextW === width && nextH === height) return;
      const previous = width ? snapshot(sheet) : null;
      width = nextW;
      height = nextH;
      canvas.width = width;
      canvas.height = height;
      sheet.width = width;
      sheet.height = height;
      sheetCtx.clearRect(0, 0, width, height);
      if (previous) sheetCtx.drawImage(previous, 0, 0);
    }

    function spawn(px, py, link, scale) {
      const blot = document.createElement('canvas');
      blot.width = SIZE;
      blot.height = SIZE;
      const ctx = blot.getContext('2d', { willReadFrequently: true });
      const reach = new Float32Array(BINS);
      const target = new Float32Array(BINS);
      const rate = new Float32Array(BINS);
      const seed = Math.random() * 80;
      let kind = Math.floor(Math.random() * 3);
      if (kind === lastKind) kind = Math.floor(Math.random() * 3);
      lastKind = kind;
      const tone = toneOf(kind);
      for (let i = 0; i < BINS; i += 1) {
        const angle = (i / BINS) * Math.PI * 2;
        const lobe = fbm(noise, Math.cos(angle) * tone.freq + seed, Math.sin(angle) * tone.freq);
        const jag = fbm(noise, Math.cos(angle) * 4.2 + seed, Math.sin(angle) * 4.2 + 4);
        target[i] = Math.min(
          SIZE * 0.32,
          SIZE * (scale || 1) * tone.span * (tone.base + lobe * tone.swing) * (1 - tone.jag * 0.25 + jag * tone.jag),
        );
        rate[i] = tone.pace * (0.35 + fbm(noise, i * 0.2, seed) * 0.9);
        reach[i] = target[i] * (0.12 + rate[i] * 0.05);
      }
      smoothBins(target, tone.smooth);
      const lobes = [];
      for (let index = 0; index < tone.lobes; index += 1) {
        const angle = fbm(noise, seed + index * 1.7, 2.2) * Math.PI * 2;
        const dist = (index === 0 ? 4 : 16) + fbm(noise, seed, index + 3) * tone.lobeSpread;
        lobes.push({
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist * tone.stretchY,
          scale: index === 0 ? 1 : 0.38 + fbm(noise, index, seed) * tone.lobeScale,
        });
      }
      const stain = {
        x: px,
        y: py,
        reach,
        target,
        rate,
        tone,
        amount: tone.amount,
        held: link !== false,
        dirty: true,
        canvas: blot,
        ctx,
        image: ctx.createImageData(SIZE, SIZE),
        lobes,
        seed,
        stretchX: tone.stretchX * (0.62 + Math.random() * 0.85),
        stretchY: tone.stretchY * (0.62 + Math.random() * 0.85),
        rot: Math.random() * Math.PI,
        fiberAngle: Math.random() * Math.PI,
      };
      stains.push(stain);
      if (link !== false) open.push(stain);
      return stain;
    }

    function grow(stain, dt) {
      const hold = stain.held ? 1 : 0.22;
      if (stain.held) stain.amount = Math.min(stain.tone.amountMax, stain.amount + dt * 0.18);
      let moved = false;
      for (let i = 0; i < BINS; i += 1) {
        const angle = (i / BINS) * Math.PI * 2;
        const bias = 1 + tilt.x * Math.cos(angle) * 0.9 + tilt.y * Math.sin(angle) * 0.9;
        const step = stain.rate[i] * (8 + stain.amount * 10) * Math.max(0.2, bias) * hold * dt;
        const next = stain.reach[i] + (stain.target[i] * (0.78 + stain.amount * 0.28) - stain.reach[i]) * Math.min(0.1, step);
        if (Math.abs(next - stain.reach[i]) > 0.08) moved = true;
        stain.reach[i] = Math.min(SIZE * 0.32, next);
        if (!stain.held) stain.rate[i] *= 0.996;
      }
      if (moved) stain.dirty = true;
    }

    function paint(stain) {
      const data = stain.image.data;
      data.fill(0);
      const cx = SIZE / 2;
      const cy = SIZE / 2;
      let maxReach = 1;
      for (let i = 0; i < BINS; i += 1) maxReach = Math.max(maxReach, stain.reach[i]);
      const radius = Math.min(SIZE / 2 - 4, maxReach * 1.25);
      const minX = Math.max(3, Math.floor(cx - radius));
      const maxX = Math.min(SIZE - 3, Math.ceil(cx + radius));
      const minY = Math.max(3, Math.floor(cy - radius));
      const maxY = Math.min(SIZE - 3, Math.ceil(cy + radius));
      const limit2 = maxReach * maxReach * 1.35;

      for (let y = minY; y < maxY; y += 1) {
        for (let x = minX; x < maxX; x += 1) {
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy > limit2) continue;
          const idx = (y * SIZE + x) * 4;

          const turned = rotate(dx, dy, stain.rot);
          const sx = turned.x / stain.stretchX;
          const sy = turned.y / stain.stretchY;
          const angle = Math.atan2(sy, sx);
          const reach = reachAt(stain, angle);
          const warp = stain.tone.jag * reach * 0.62;
          const wx = (sample(noise, x * 0.017 + stain.seed, y * 0.017) - 0.5) * warp;
          const wy = (sample(noise, x * 0.017 + 6, y * 0.017 + stain.seed) - 0.5) * warp;
          let field = -1;
          stain.lobes.forEach((lobe) => {
            const dist = Math.hypot(sx - lobe.x + wx, sy - lobe.y + wy);
            field = Math.max(field, lobe.scale - dist / Math.max(reach, 1));
          });

          const pools = sample(noise, x * 0.028 + stain.seed, y * 0.026);
          const veins = ridged(noise, x * 0.07 + stain.seed, y * 0.08);
          const fine = fbm(noise, x * 0.2 + stain.seed, y * 0.18);
          const wet = smooth(0.0, stain.tone.edge, field);
          const depth = smooth(stain.tone.core, stain.tone.core + 0.42, field);
          const ridge = ridged(noise, x * 0.11 + 4, y * 0.15 + stain.seed);
          const along = Math.abs(Math.cos(angle - stain.fiberAngle));
          const fiber = field > -stain.tone.fiber && field < 0.06 && ridge > 0.9 && along > 0.55;
          const rim = field > -0.08 && field < 0.18;

          let pigment = 0;
          if (wet > 0) {
            pigment = wet * stain.tone.wash + depth * (stain.tone.body + pools * stain.tone.body);
            pigment *= 0.9 + 0.1 * (1 - veins);
          }
          if (field > 0.42) pigment = Math.max(pigment, (0.5 + field * 0.55) * stain.tone.cap);
          if (fiber) pigment = Math.max(pigment, (ridge - 0.9) * stain.tone.fiber * 4);
          if (rim && fine > 0.74) pigment = Math.max(pigment, (fine - 0.74) * 2.1 * stain.tone.cap);
          if (rim && fine < 0.36) pigment *= 0.28;
          const darkness = Math.max(0, Math.min(stain.tone.cap, pigment * (0.75 + stain.amount * 0.35)));
          data[idx] = 14;
          data[idx + 1] = 14;
          data[idx + 2] = 14;
          data[idx + 3] = Math.round(Math.min(1, darkness) * 255);
        }
      }
      stain.ctx.putImageData(stain.image, 0, 0);
      stain.dirty = false;
    }

    function composite() {
      view.filter = 'none';
      view.globalAlpha = 1;
      view.globalCompositeOperation = 'source-over';
      view.fillStyle = '#f3f0e8';
      view.fillRect(0, 0, width, height);
      view.drawImage(sheet, 0, 0);
      stains.forEach((stain) => {
        view.drawImage(stain.canvas, stain.x - SIZE / 2, stain.y - SIZE / 2);
      });
    }

    function dust(x0, y0, x1, y1) {
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.round(dist / 18));
      for (let i = 0; i <= steps; i += 1) {
        if (Math.random() > 0.62) continue;
        const t = i / Math.max(1, steps);
        const x = x0 + (x1 - x0) * t + (Math.random() - 0.5) * 14;
        const y = y0 + (y1 - y0) * t + (Math.random() - 0.5) * 14;
        const size = Math.random() < 0.78 ? 1 : 2;
        sheetCtx.fillStyle = `rgba(14,14,14,${0.28 + Math.random() * 0.4})`;
        sheetCtx.fillRect(x, y, size, size);
      }
    }

    function paintNext() {
      const count = stains.length;
      if (!count) return;
      const held = stains.find((stain) => stain.dirty && stain.held);
      if (held) {
        paint(held);
        return;
      }
      for (let n = 0; n < count; n += 1) {
        const stain = stains[paintTurn % count];
        paintTurn += 1;
        if (!stain.dirty) continue;
        paint(stain);
        return;
      }
    }

    function fingers() {
      const points = [];
      if (touch.active) points.push({ x: touch.tx * width, y: touch.ty * height });
      if (touch.second) points.push({ x: touch.tx2 * width, y: touch.ty2 * height });
      if (touch.third) points.push({ x: touch.tx3 * width, y: touch.ty3 * height });
      if (touch.fourth) points.push({ x: touch.tx4 * width, y: touch.ty4 * height });
      return points;
    }

    function points() {
      return [
        touch.active ? { x: touch.x * width, y: touch.y * height } : null,
        touch.second ? { x: touch.x2 * width, y: touch.y2 * height } : null,
        touch.third ? { x: touch.x3 * width, y: touch.y3 * height } : null,
        touch.fourth ? { x: touch.x4 * width, y: touch.y4 * height } : null,
      ];
    }

    function follow() {
      points().forEach((point, index) => {
        const hand = hands[index];
        if (!point) {
          if (hand.stain) hand.stain.held = false;
          hand.down = false;
          hand.stain = null;
          hand.travel = 0;
          hand.since = 0;
          return;
        }
        if (!hand.down || !hand.stain) {
          hand.stain = spawn(point.x, point.y, true, 1);
          hand.down = true;
          hand.x = point.x;
          hand.y = point.y;
          hand.travel = 0;
          hand.since = 0;
          return;
        }
        const dist = Math.hypot(point.x - hand.x, point.y - hand.y);
        hand.stain.held = true;
        if (dist < 8) return;
        const fromX = hand.x;
        const fromY = hand.y;
        hand.x = point.x;
        hand.y = point.y;
        hand.travel += dist;
        hand.since += dist;
        if (hand.since > 22) {
          hand.since = 0;
          dust(fromX, fromY, point.x, point.y);
        }
        if (hand.travel < 108 || stains.length >= 12) return;
        hand.travel = 0;
        hand.stain.held = false;
        dust(hand.stain.x, hand.stain.y, point.x, point.y);
        hand.stain = spawn(point.x, point.y, true, 0.8);
      });
    }

    function step(now) {
      resize();
      if (!width || !height) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;

      touch.x = lerp(touch.x, touch.tx, 0.2);
      touch.y = lerp(touch.y, touch.ty, 0.2);
      touch.x2 = lerp(touch.x2, touch.tx2, 0.2);
      touch.y2 = lerp(touch.y2, touch.ty2, 0.2);
      touch.x3 = lerp(touch.x3, touch.tx3, 0.2);
      touch.y3 = lerp(touch.y3, touch.ty3, 0.2);
      touch.x4 = lerp(touch.x4, touch.tx4, 0.2);
      touch.y4 = lerp(touch.y4, touch.ty4, 0.2);
      tilt.x = lerp(tilt.x, tilt.tx, 0.06);
      tilt.y = lerp(tilt.y, tilt.ty, 0.06);

      follow();

      stains.forEach((stain) => grow(stain, dt));
      paintNext();
      composite();
    }

    window.addEventListener('resize', resize);
    resize();

    return {
      setTouch(sample) {
        if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
        if (sample.active && !touch.active) {
          touch.x = sample.x;
          touch.y = sample.y;
        }
        touch.tx = sample.x;
        touch.ty = sample.y;
        touch.active = sample.active ? 1 : 0;
        const second = sample.active2 && Number.isFinite(sample.x2) && Number.isFinite(sample.y2);
        const third = sample.active3 && Number.isFinite(sample.x3) && Number.isFinite(sample.y3);
        const fourth = sample.active4 && Number.isFinite(sample.x4) && Number.isFinite(sample.y4);
        if (second && !touch.second) {
          touch.x2 = sample.x2;
          touch.y2 = sample.y2;
        }
        if (third && !touch.third) {
          touch.x3 = sample.x3;
          touch.y3 = sample.y3;
        }
        if (fourth && !touch.fourth) {
          touch.x4 = sample.x4;
          touch.y4 = sample.y4;
        }
        touch.second = second ? 1 : 0;
        touch.third = third ? 1 : 0;
        touch.fourth = fourth ? 1 : 0;
        if (second) {
          touch.tx2 = sample.x2;
          touch.ty2 = sample.y2;
        }
        if (third) {
          touch.tx3 = sample.x3;
          touch.ty3 = sample.y3;
        }
        if (fourth) {
          touch.tx4 = sample.x4;
          touch.ty4 = sample.y4;
        }
      },
      setGyro(sample) {
        if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
        tilt.tx = sample.x;
        tilt.ty = sample.y;
      },
      note() {},
      pulse() {},
      step,
    };
  },
};

function snapshot(source) {
  const copy = document.createElement('canvas');
  copy.width = source.width;
  copy.height = source.height;
  copy.getContext('2d').drawImage(source, 0, 0);
  return copy;
}

function toneOf(kind) {
  if (kind === 0) {
    return {
      name: 'deep',
      span: 0.24,
      base: 0.55,
      swing: 0.55,
      jag: 0.28,
      freq: 1.2,
      pace: 0.85,
      smooth: 5,
      lobes: 2,
      lobeSpread: 22,
      lobeScale: 0.22,
      stretchX: 0.9,
      stretchY: 1.05,
      amount: 0.7,
      amountMax: 1,
      wash: 0.08,
      body: 0.82,
      core: 0.08,
      edge: 0.1,
      fiber: 0.05,
      cap: 1,
      soft: 0.25,
    };
  }
  if (kind === 2) {
    return {
      name: 'pale',
      span: 0.5,
      base: 0.62,
      swing: 0.7,
      jag: 0.22,
      freq: 1.1,
      pace: 0.8,
      smooth: 6,
      lobes: 2,
      lobeSpread: 48,
      lobeScale: 0.35,
      stretchX: 1.15,
      stretchY: 0.82,
      amount: 0.16,
      amountMax: 0.36,
      wash: 0.22,
      body: 0.16,
      core: 0.48,
      edge: 0.34,
      fiber: 0.07,
      cap: 0.34,
      soft: 1.1,
    };
  }
  return {
    name: 'mid',
    span: 0.36,
    base: 0.38,
    swing: 1.05,
    jag: 0.62,
    freq: 1.8,
    pace: 0.95,
    smooth: 3,
    lobes: 3,
    lobeSpread: 40,
    lobeScale: 0.48,
    stretchX: 1.2,
    stretchY: 0.72,
    amount: 0.4,
    amountMax: 0.7,
    wash: 0.16,
    body: 0.48,
    core: 0.2,
    edge: 0.2,
    fiber: 0.12,
    cap: 0.72,
    soft: 0.45,
  };
}

function rotate(x, y, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: x * cos + y * sin,
    y: -x * sin + y * cos,
  };
}

function smoothBins(values, times) {
  const copy = new Float32Array(values.length);
  for (let pass = 0; pass < times; pass += 1) {
    for (let i = 0; i < values.length; i += 1) {
      const a = values[(i - 1 + values.length) % values.length];
      const b = values[i];
      const c = values[(i + 1) % values.length];
      copy[i] = a * 0.25 + b * 0.5 + c * 0.25;
    }
    values.set(copy);
  }
}

function reachAt(stain, angle) {
  const t = ((angle + Math.PI) / (Math.PI * 2)) * 96;
  const i = Math.floor(t) % 96;
  const f = t - Math.floor(t);
  const a = stain.reach[i];
  const b = stain.reach[(i + 1) % 96];
  return a + (b - a) * f;
}

function binAt(angle) {
  const turns = (angle + Math.PI) / (Math.PI * 2);
  return Math.floor(turns * 96) % 96;
}

function makeNoise(size, seed) {
  const random = mulberry32(seed);
  const raw = new Float32Array(size * size);
  for (let i = 0; i < raw.length; i += 1) raw[i] = random();
  const smooth = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sum = 0;
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          const sx = (x + ox + size) % size;
          const sy = (y + oy + size) % size;
          sum += raw[sy * size + sx];
        }
      }
      smooth[y * size + x] = sum / 9;
    }
  }
  smooth.size = size;
  return smooth;
}

function sample(noise, x, y) {
  const size = noise.size;
  const fx = ((x % size) + size) % size;
  const fy = ((y % size) + size) % size;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const x1 = (x0 + 1) % size;
  const y1 = (y0 + 1) % size;
  const a = noise[y0 * size + x0];
  const b = noise[y0 * size + x1];
  const c = noise[y1 * size + x0];
  const d = noise[y1 * size + x1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

function fbm(noise, x, y) {
  const a = sample(noise, x * 8, y * 8);
  const b = sample(noise, x * 16 + 20, y * 16 + 8);
  return a * 0.65 + b * 0.35;
}

function ridged(noise, x, y) {
  const n = sample(noise, x, y);
  return 1 - Math.abs(n * 2 - 1);
}

function smooth(edge0, edge1, value) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(from, to, amount) {
  return from + (to - from) * amount;
}

function mulberry32(seed) {
  let value = seed;
  return function random() {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
