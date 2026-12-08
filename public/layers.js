window.ConcertoLayers = {
  create(field) {
    const sources = [
      { src: '/images/ink-1.svg?v=spread', size: '128vmin' },
      { src: '/images/ink-2.svg?v=spread', size: '86vmin' },
      { src: '/images/ink-3.svg?v=spread', size: '74vmin' },
      { src: '/images/ink-4.svg?v=spread', size: '110vmin' },
    ];

    const layers = sources.map((source, index) => {
      const el = document.createElement('img');
      el.className = 'ink';
      el.src = source.src;
      el.alt = '';
      el.draggable = false;
      el.style.width = source.size;
      el.style.zIndex = String(index + 1);
      field.appendChild(el);
      return {
        el,
        x: 0,
        y: 0,
        scale: 1,
        rot: 0,
        opacity: 0.55,
        tx: 0,
        ty: 0,
        tScale: 1,
        tRot: 0,
        tOpacity: 0.55,
      };
    });

    const touch = {
      x: 0.5,
      y: 0.5,
      tx: 0.5,
      ty: 0.5,
      x2: 0.5,
      y2: 0.5,
      tx2: 0.5,
      ty2: 0.5,
      active: 0,
      second: 0,
      speed: 0,
    };
    const gyro = { x: 0, y: 0, tx: 0, ty: 0 };
    let pulse = 0;

    function setTouch(sample) {
      if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
      touch.tx = sample.x;
      touch.ty = sample.y;
      touch.active = sample.active ? 1 : 0;
      const second = sample.active2 && Number.isFinite(sample.x2) && Number.isFinite(sample.y2);
      touch.second = second ? 1 : 0;
      if (second) {
        touch.tx2 = sample.x2;
        touch.ty2 = sample.y2;
      }
    }

    function setGyro(sample) {
      if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
      gyro.tx = sample.x;
      gyro.ty = sample.y;
    }

    function step(now) {
      const previousX = touch.x;
      const previousY = touch.y;
      touch.x = lerp(touch.x, touch.tx, 0.18);
      touch.y = lerp(touch.y, touch.ty, 0.18);
      touch.x2 = lerp(touch.x2, touch.tx2, 0.18);
      touch.y2 = lerp(touch.y2, touch.ty2, 0.18);
      const instant = Math.min(1, Math.hypot(touch.x - previousX, touch.y - previousY) * 7);
      touch.speed = lerp(touch.speed, touch.active ? instant : 0, 0.15);

      gyro.x = lerp(gyro.x, gyro.tx, 0.08);
      gyro.y = lerp(gyro.y, gyro.ty, 0.08);
      pulse *= 0.94;

      const dx = touch.x - 0.5;
      const dy = touch.y - 0.5;
      const dx2 = touch.second ? touch.x2 - 0.5 : -dx;
      const dy2 = touch.second ? touch.y2 - 0.5 : -dy;
      const tilt = Math.min(1, Math.hypot(gyro.x, gyro.y));
      const spread = Math.sin(now / 1400) * 0.04
        + (touch.active ? 0.18 + touch.speed * 0.34 : 0.03)
        + touch.second * 0.1;

      aim(layers[0], {
        x: Math.sin(now / 4200) * 3 + gyro.x * 6,
        y: Math.cos(now / 5100) * 2 + gyro.y * 4,
        scale: 1.02 + spread * 0.35,
        rot: Math.sin(now / 8000) * 1.5,
        opacity: 0.92,
      });
      aim(layers[1], {
        x: dx * 42 + Math.sin(now / 2600) * 2,
        y: dy * 30 + Math.cos(now / 3000) * 2,
        scale: 0.82 + spread * 1.15 + pulse * 0.08,
        rot: dx * 10 + gyro.y * 3,
        opacity: touch.active ? 0.94 : 0.72,
      });
      aim(layers[2], {
        x: dx2 * 36 + gyro.x * 8,
        y: dy2 * 26 + gyro.y * 6,
        scale: 0.78 + spread * 1.35 + tilt * 0.12,
        rot: -gyro.x * 12 + dy2 * 8,
        opacity: 0.55 + touch.speed * 0.35 + touch.second * 0.2,
      });
      aim(layers[3], {
        x: Math.sin(now / 1800) * 10 + gyro.x * 16 + dx * 8,
        y: Math.cos(now / 2100) * 8 + gyro.y * 12,
        scale: 0.9 + spread * 1.6,
        rot: Math.sin(now / 1600) * 8 + gyro.x * 10,
        opacity: 0.45 + spread * 0.8,
      });

      layers.forEach((layer) => {
        layer.x = lerp(layer.x, layer.tx, 0.07);
        layer.y = lerp(layer.y, layer.ty, 0.07);
        layer.scale = lerp(layer.scale, layer.tScale, 0.08);
        layer.rot = lerp(layer.rot, layer.tRot, 0.07);
        layer.opacity = lerp(layer.opacity, layer.tOpacity, 0.08);
        layer.el.style.opacity = String(clamp01(layer.opacity));
        layer.el.style.transform = `translate(calc(-50% + ${layer.x}vw), calc(-50% + ${layer.y}vh)) rotate(${layer.rot}deg) scale(${layer.scale})`;
      });
    }

    return {
      setTouch,
      setGyro,
      pulse() {
        pulse = 1;
      },
      step,
    };
  },
};

function aim(layer, pose) {
  layer.tx = pose.x;
  layer.ty = pose.y;
  layer.tScale = pose.scale;
  layer.tRot = pose.rot;
  layer.tOpacity = pose.opacity;
}

function lerp(from, to, amount) {
  return from + (to - from) * amount;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}
