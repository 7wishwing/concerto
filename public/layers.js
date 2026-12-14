window.ConcertoLayers = {
  create(field) {
    const canvas = document.createElement('canvas');
    canvas.className = 'ink-canvas';
    field.appendChild(canvas);
    const view = canvas.getContext('2d', { alpha: false });
    const sheet = document.createElement('canvas');
    const sheetCtx = sheet.getContext('2d');

    const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
    const touch = { active: 0, second: 0, third: 0, fourth: 0 };
    const paper = document.createElement('canvas');
    const paperCtx = paper.getContext('2d');
    let formed = false;
    let clusters = [];
    let grains = [];
    let enrich = 0;
    let shake = 0;
    let pendingShake = 0;
    let jolt = 0;
    let wander = new Float32Array(0);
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
      const dx = nextW * 0.5 - width * 0.5;
      const dy = nextH * 0.5 - height * 0.5;
      width = nextW;
      height = nextH;
      if (formed) shiftGrains(dx, dy);
      canvas.width = width;
      canvas.height = height;
      sheet.width = width;
      sheet.height = height;
      sheetCtx.clearRect(0, 0, width, height);
      if (previous) sheetCtx.drawImage(previous, 0, 0);
      paintFibers();
    }

    function paintFibers() {
      paper.width = width;
      paper.height = height;
      paperCtx.fillStyle = '#ffffff';
      paperCtx.fillRect(0, 0, width, height);
    }

    function composite() {
      view.filter = 'none';
      view.globalAlpha = 1;
      view.globalCompositeOperation = 'source-over';
      view.drawImage(paper, 0, 0);
      view.drawImage(sheet, 0, 0);
    }

    function heldCount() {
      return (touch.active ? 1 : 0)
        + (touch.second ? 1 : 0)
        + (touch.third ? 1 : 0)
        + (touch.fourth ? 1 : 0);
    }

    function speck(x, y, alpha, size) {
      grains.push(x, y, alpha, size);
    }

    function paintLiving(time, dt) {
      const spot = clusters[0];
      const cx = spot ? spot.x : width * 0.5;
      const cy = spot ? spot.y : height * 0.5;
      const reach = spot ? spot.base : 1;
      const span = Math.hypot(tilt.x, tilt.y);
      const lean = Math.min(1, span);
      const dirx = span > 0.001 ? tilt.x / span : 0;
      const diry = span > 0.001 ? tilt.y / span : 0;
      const energy = Math.min(1, lean * 0.72 + jolt);
      const count = grains.length / 4;
      if (wander.length < count * 2) {
        const next = new Float32Array(count * 2);
        next.set(wander);
        wander = next;
      }
      const keep = Math.exp(-Math.min(0.05, dt) * 2.4);
      const stepScale = Math.sqrt(Math.min(3, Math.max(0.2, dt * 60)));
      sheetCtx.clearRect(0, 0, width, height);
      sheetCtx.fillStyle = '#0c0a08';
      for (let i = 0; i < grains.length; i += 4) {
        const phase = i * 0.37;
        const dist = Math.min(1, Math.hypot(grains[i] - cx, grains[i + 1] - cy) / reach);
        const felt = Math.min(1.15, shake + (heldCount() > 0 ? 0.16 : 0));
        const music = felt * (1.9 + dist * 10.4);
        const amp = energy * (1.05 + dist * 5.5);
        const alongShake = Math.sin(time * 5.4 + phase) * amp
          + Math.sin(time * 8.8 + phase * 1.6) * amp * 0.4;
        const crossShake = Math.cos(time * 6.7 + phase * 0.9) * amp * 0.32;
        const slot = i / 2;
        const spread = 0.18 + dist * 0.95;
        const wx = wander[slot] * keep + (Math.random() - 0.5) * spread * stepScale;
        const wy = wander[slot + 1] * keep + (Math.random() - 0.5) * spread * stepScale;
        wander[slot] = wx;
        wander[slot + 1] = wy;
        const ox = wx
          + Math.sin(time * 2.6 + phase) * music
          + dirx * alongShake
          - diry * crossShake;
        const oy = wy
          + Math.cos(time * 2.2 + phase * 1.3) * music
          + diry * alongShake
          + dirx * crossShake;
        sheetCtx.globalAlpha = grains[i + 2];
        sheetCtx.fillRect(grains[i] + ox, grains[i + 1] + oy, grains[i + 3], grains[i + 3]);
      }
      sheetCtx.globalAlpha = 1;
    }

    function hear(index, level) {
      if (!(level > 0)) return;
      const impulse = Math.min(1, level / 0.055);
      if (!formed) pendingShake = Math.max(pendingShake, impulse);
      else shake = Math.max(shake, impulse);
    }

    function carbon(cx, cy, radius) {
      for (let i = 0; i < 20000; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const dist = radius * 0.3 * (Math.random() ** 1.75);
        const fade = 1 - dist / (radius * 0.3);
        speck(
          cx + Math.cos(angle) * dist,
          cy + Math.sin(angle) * dist,
          0.78 + fade * 0.22,
          fade > 0.5 ? 3 : 2,
        );
      }
      const lobes = 8;
      for (let lobe = 0; lobe < lobes; lobe += 1) {
        const angle = (lobe / lobes) * Math.PI * 2 + (Math.random() - 0.5) * 0.9;
        const place = radius * (0.16 + Math.random() * 0.34);
        const lx = cx + Math.cos(angle) * place;
        const ly = cy + Math.sin(angle) * place * (0.55 + Math.random() * 0.9);
        const reach = radius * (0.14 + Math.random() * 0.22);
        const wide = 0.55 + Math.random() * 0.9;
        const tall = 0.45 + Math.random() * 0.85;
        for (let i = 0; i < 1600; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const d = reach * (Math.random() ** 0.8);
          const fade = 1 - d / reach;
          speck(
            lx + Math.cos(a) * d * wide,
            ly + Math.sin(a) * d * tall,
            0.16 + fade * 0.5,
            fade > 0.6 ? 2 : 1,
          );
        }
      }
      for (let i = 0; i < 4000; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const wobble = 0.78 + Math.sin(angle * 3) * 0.14 + Math.sin(angle * 7) * 0.07;
        const dist = radius * wobble * (0.55 + Math.random() * 0.45);
        const fade = Math.max(0, 1 - dist / (radius * 1.05));
        speck(
          cx + Math.cos(angle) * dist,
          cy + Math.sin(angle) * dist,
          fade * fade * Math.random() * 0.28,
          1,
        );
      }
      sheetCtx.globalAlpha = 1;
    }

    function formImage() {
      const span = Math.min(width, height);
      const radius = span * 0.8;
      clusters = [
        { x: width * 0.5, y: height * 0.5, r: radius, base: radius },
      ];
      sheetCtx.fillStyle = '#0c0a08';
      wander = new Float32Array(0);
      clusters.forEach((spot) => carbon(spot.x, spot.y, spot.r));
      centerForms();
      containForms();
      scaleForms(0.26 / 0.36);
      centerForms();
      formed = true;
    }

    function containForms() {
      const limit = Math.min(width, height) * 0.36;
      const cx = width * 0.5;
      const cy = height * 0.5;
      for (let i = 0; i < grains.length; i += 4) {
        const dx = grains[i] - cx;
        const dy = grains[i + 1] - cy;
        const dist = Math.hypot(dx, dy);
        if (dist <= limit) continue;
        const pull = limit / dist;
        grains[i] = cx + dx * pull;
        grains[i + 1] = cy + dy * pull;
      }
    }

    function scaleForms(factor) {
      const cx = width * 0.5;
      const cy = height * 0.5;
      for (let i = 0; i < grains.length; i += 4) {
        grains[i] = cx + (grains[i] - cx) * factor;
        grains[i + 1] = cy + (grains[i + 1] - cy) * factor;
      }
      clusters.forEach((spot) => {
        spot.x = cx + (spot.x - cx) * factor;
        spot.y = cy + (spot.y - cy) * factor;
        spot.r *= factor;
        spot.base *= factor;
      });
    }

    function shiftGrains(dx, dy) {
      if (!dx && !dy) return;
      for (let i = 0; i < grains.length; i += 4) {
        grains[i] += dx;
        grains[i + 1] += dy;
      }
      clusters.forEach((spot) => {
        spot.x += dx;
        spot.y += dy;
      });
    }

    function centerForms() {
      if (!grains.length) return;
      let weight = 0;
      let sx = 0;
      let sy = 0;
      for (let i = 0; i < grains.length; i += 4) {
        const mass = grains[i + 2];
        weight += mass;
        sx += grains[i] * mass;
        sy += grains[i + 1] * mass;
      }
      if (!weight) return;
      shiftGrains(width * 0.5 - sx / weight, height * 0.5 - sy / weight);
    }

    function enrichOnce() {
      sheetCtx.fillStyle = '#0c0a08';
      clusters.forEach((spot) => {
        spot.r = Math.min(spot.r * 1.01, spot.base * 1.25);
        for (let i = 0; i < 28; i += 1) {
          const angle = Math.random() * Math.PI * 2;
          const reach = 0.35 + Math.random() * 0.65;
          speck(
            spot.x + Math.cos(angle) * spot.r * reach * 0.55 + tilt.x * 10,
            spot.y + Math.sin(angle) * spot.r * reach * 0.55 + tilt.y * 10,
            (1 - reach * 0.6) * Math.random() * 0.3,
            1,
          );
        }
      });
      sheetCtx.globalAlpha = 1;
    }

    function draw(dt) {
      const fingers = heldCount();
      if (!formed && fingers > 0) formImage();
      if (fingers > 0 && formed) {
        enrich += dt;
        if (enrich > 0.2) {
          enrich = 0;
          enrichOnce();
        }
      }
      if (pendingShake) {
        shake = Math.max(shake, pendingShake);
        pendingShake = 0;
      }
      if (shake > 0) shake *= Math.exp(-dt * 0.7);
      if (formed) paintLiving(last, dt);
    }

    function step(now) {
      resize();
      if (!width || !height) return;
      const seconds = now / 1000;
      const dt = last ? Math.min(0.05, seconds - last) : 0.016;
      last = seconds;

      const prevX = tilt.x;
      const prevY = tilt.y;
      tilt.x = lerp(tilt.x, tilt.tx, 0.06);
      tilt.y = lerp(tilt.y, tilt.ty, 0.06);
      const moved = Math.hypot(tilt.x - prevX, tilt.y - prevY);
      jolt = Math.min(1, jolt * Math.exp(-dt * 2.8) + moved * 14);

      draw(dt);
      composite();
    }

    window.addEventListener('resize', resize);
    resize();

    return {
      setTouch(sample) {
        touch.active = sample && sample.active ? 1 : 0;
        touch.second = sample && sample.active2 ? 1 : 0;
        touch.third = sample && sample.active3 ? 1 : 0;
        touch.fourth = sample && sample.active4 ? 1 : 0;
      },
      setGyro(sample) {
        if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
        tilt.tx = sample.x;
        tilt.ty = sample.y;
      },
      note: hear,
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

function lerp(from, to, amount) {
  return from + (to - from) * amount;
}
