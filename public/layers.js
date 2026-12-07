window.ConcertoLayers = {
  create(field) {
    const sources = [
      { src: '/images/ink-1.svg', size: '72vmin' },
      { src: '/images/ink-2.svg', size: '84vmin' },
      { src: '/images/ink-3.svg', size: '54vmin' },
      { src: '/images/ink-4.svg', size: '68vmin' },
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

    const touch = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, active: 0, speed: 0 };
    const gyro = { x: 0, y: 0, tx: 0, ty: 0 };
    let pulse = 0;

    function setTouch(sample) {
      if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
      touch.tx = sample.x;
      touch.ty = sample.y;
      touch.active = sample.active ? 1 : 0;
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
      const instant = Math.min(1, Math.hypot(touch.x - previousX, touch.y - previousY) * 7);
      touch.speed = lerp(touch.speed, touch.active ? instant : 0, 0.15);

      gyro.x = lerp(gyro.x, gyro.tx, 0.08);
      gyro.y = lerp(gyro.y, gyro.ty, 0.08);
      pulse *= 0.94;

      const dx = touch.x - 0.5;
      const dy = touch.y - 0.5;
      const tilt = Math.min(1, Math.hypot(gyro.x, gyro.y));

      aim(layers[0], {
        x: gyro.x * 16,
        y: gyro.y * 12 + Math.sin(now / 3200) * 1.2,
        scale: 1.05 + Math.abs(gyro.y) * 0.28 + pulse * 0.08,
        rot: gyro.x * 7,
        opacity: 0.62 + tilt * 0.2,
      });
      aim(layers[1], {
        x: dx * 48,
        y: dy * 34,
        scale: 0.92 + touch.speed * 0.55 + pulse * 0.12,
        rot: dx * 16 + gyro.y * 4,
        opacity: touch.active ? 0.88 : 0.42,
      });
      aim(layers[2], {
        x: -dx * 30 + gyro.x * 8,
        y: -dy * 22 + gyro.y * 6,
        scale: 0.84 + tilt * 0.46,
        rot: -gyro.x * 18 + dy * 20,
        opacity: 0.4 + touch.speed * 0.45,
      });
      aim(layers[3], {
        x: Math.sin(now / 1900) * 8 + gyro.x * 20,
        y: Math.cos(now / 2300) * 6 + gyro.y * 14,
        scale: 0.78 + touch.speed * 0.35 + tilt * 0.25,
        rot: gyro.x * 26 + dx * 22 + Math.sin(now / 1400) * 6,
        opacity: 0.34 + Math.max(touch.speed, tilt) * 0.5 + pulse * 0.2,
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
