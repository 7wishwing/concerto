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
    let enrich = 0;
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
      paintFibers();
    }

    function paintFibers() {
      paper.width = width;
      paper.height = height;
      paperCtx.fillStyle = '#f3f0e8';
      paperCtx.fillRect(0, 0, width, height);
      paperCtx.strokeStyle = 'rgba(86, 72, 56, 0.07)';
      paperCtx.lineWidth = 1;
      const count = Math.round((width * height) / 2200);
      for (let i = 0; i < count; i += 1) {
        const x = Math.random() * width;
        const y = Math.random() * height;
        const len = 6 + Math.random() * 22;
        const ang = (Math.random() - 0.5) * 0.8;
        paperCtx.beginPath();
        paperCtx.moveTo(x, y);
        paperCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len * 0.35);
        paperCtx.stroke();
      }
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
      sheetCtx.globalAlpha = alpha;
      sheetCtx.fillStyle = '#0c0a08';
      sheetCtx.fillRect(x, y, size, size);
    }

    function dab(x, y, radius, alpha) {
      sheetCtx.globalAlpha = alpha;
      sheetCtx.fillStyle = '#0c0a08';
      sheetCtx.beginPath();
      sheetCtx.ellipse(
        x,
        y,
        Math.max(1, radius * (0.55 + Math.random() * 0.7)),
        Math.max(1, radius * (0.35 + Math.random() * 0.55)),
        Math.random() * Math.PI,
        0,
        Math.PI * 2,
      );
      sheetCtx.fill();
    }

    function cluster(cx, cy, radius) {
      const lobes = [{ x: cx, y: cy, r: radius * 0.4 }];
      const lobeCount = 6 + Math.floor(Math.random() * 4);
      for (let i = 0; i < lobeCount; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const dist = radius * (0.16 + Math.random() * 0.4);
        lobes.push({
          x: cx + Math.cos(angle) * dist,
          y: cy + Math.sin(angle) * dist,
          r: radius * (0.16 + Math.random() * 0.22),
        });
      }
      lobes.forEach((lobe) => {
        for (let i = 0; i < 240; i += 1) {
          const angle = Math.random() * Math.PI * 2;
          const dist = (Math.random() ** 0.85) * lobe.r;
          const fade = 1 - dist / lobe.r;
          dab(
            lobe.x + Math.cos(angle) * dist,
            lobe.y + Math.sin(angle) * dist,
            1.4 + fade * lobe.r * 0.11,
            0.4 + fade * 0.6,
          );
        }
        for (let i = 0; i < 160; i += 1) {
          const angle = Math.random() * Math.PI * 2;
          const dist = lobe.r * (0.82 + Math.random() * 0.55);
          const fade = Math.max(0, 1 - (dist - lobe.r * 0.82) / (lobe.r * 0.55));
          speck(
            lobe.x + Math.cos(angle) * dist,
            lobe.y + Math.sin(angle) * dist,
            fade * Math.random() * 0.4,
            1,
          );
        }
      });
      sheetCtx.globalAlpha = 1;
    }

    function current(x0, y0, x1, y1, bend) {
      const span = Math.min(width, height);
      for (let i = 0; i < 4600; i += 1) {
        const t = Math.random();
        const spine = Math.random() < 0.32;
        const spread = (Math.random() - 0.5) * span * (spine ? 0.04 : 0.22);
        speck(
          x0 + (x1 - x0) * t + Math.sin(t * Math.PI) * bend + spread,
          y0 + (y1 - y0) * t + Math.cos(t * 2.4) * bend * 0.35 + (Math.random() - 0.5) * (spine ? 8 : 22),
          spine ? 0.07 + Math.random() * 0.16 : 0.018 + Math.random() * 0.06,
          1,
        );
      }
      sheetCtx.globalAlpha = 1;
    }

    function formImage() {
      const span = Math.min(width, height);
      sheetCtx.save();
      sheetCtx.globalAlpha = 0.08;
      sheetCtx.fillStyle = '#b9b4ac';
      const band = width * 0.1;
      sheetCtx.fillRect(width * 0.2, height * 0.05, band, height * 0.9);
      sheetCtx.fillRect(width * 0.46, height * 0.04, band * 0.72, height * 0.92);
      sheetCtx.restore();
      clusters = [
        { x: width * 0.2, y: height * 0.64, r: span * 0.26 },
        { x: width * 0.42, y: height * 0.24, r: span * 0.24 },
        { x: width * 0.48, y: height * 0.5, r: span * 0.22 },
        { x: width * 0.68, y: height * 0.68, r: span * 0.2 },
      ];
      clusters.forEach((spot) => cluster(spot.x, spot.y, spot.r));
      current(width * 0.02, height * 0.38, width * 0.96, height * 0.16, span * 0.1);
      current(width * 0.04, height * 0.78, width * 0.92, height * 0.42, -span * 0.08);
      current(width * 0.16, height * 0.55, width * 0.98, height * 0.82, span * 0.05);
      current(width * 0.62, height * 0.2, width * 0.98, height * 0.48, span * 0.06);
      formed = true;
    }

    function enrichOnce() {
      clusters.forEach((spot) => {
        for (let i = 0; i < 36; i += 1) {
          const angle = Math.random() * Math.PI * 2;
          const dist = spot.r * (0.15 + Math.random() * 0.95);
          speck(
            spot.x + Math.cos(angle) * dist + tilt.x * 14,
            spot.y + Math.sin(angle) * dist + tilt.y * 14,
            Math.random() * 0.28,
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
        if (enrich > 0.16) {
          enrich = 0;
          enrichOnce();
        }
      }
    }

    function step(now) {
      resize();
      if (!width || !height) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;

      tilt.x = lerp(tilt.x, tilt.tx, 0.06);
      tilt.y = lerp(tilt.y, tilt.ty, 0.06);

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

function lerp(from, to, amount) {
  return from + (to - from) * amount;
}
