window.ConcertoLayers = {
  create(field) {
    const sources = [
      { src: '/images/ink-light.svg?v=tones', size: '88vmin' },
      { src: '/images/ink-mid.svg?v=tones', size: '88vmin' },
      { src: '/images/ink-dark.svg?v=tones', size: '88vmin' },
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
      x3: 0.5,
      y3: 0.5,
      tx3: 0.5,
      ty3: 0.5,
      x4: 0.5,
      y4: 0.5,
      tx4: 0.5,
      ty4: 0.5,
      active: 0,
      second: 0,
      third: 0,
      fourth: 0,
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
      const third = sample.active3 && Number.isFinite(sample.x3) && Number.isFinite(sample.y3);
      const fourth = sample.active4 && Number.isFinite(sample.x4) && Number.isFinite(sample.y4);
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
      touch.x3 = lerp(touch.x3, touch.tx3, 0.18);
      touch.y3 = lerp(touch.y3, touch.ty3, 0.18);
      touch.x4 = lerp(touch.x4, touch.tx4, 0.18);
      touch.y4 = lerp(touch.y4, touch.ty4, 0.18);
      const instant = Math.min(1, Math.hypot(touch.x - previousX, touch.y - previousY) * 7);
      touch.speed = lerp(touch.speed, touch.active ? instant : 0, 0.15);

      gyro.x = lerp(gyro.x, gyro.tx, 0.08);
      gyro.y = lerp(gyro.y, gyro.ty, 0.08);
      pulse *= 0.94;

      const dx = touch.x - 0.5;
      const dy = touch.y - 0.5;
      const dx2 = touch.second ? touch.x2 - 0.5 : -dx;
      const dy2 = touch.second ? touch.y2 - 0.5 : -dy;
      const dx3 = touch.third ? touch.x3 - 0.5 : 0;
      const dy3 = touch.third ? touch.y3 - 0.5 : 0;
      const dx4 = touch.fourth ? touch.x4 - 0.5 : 0;
      const dy4 = touch.fourth ? touch.y4 - 0.5 : 0;
      const tilt = Math.min(1, Math.hypot(gyro.x, gyro.y));
      const spread = Math.sin(now / 2400) * 0.03
        + (touch.active ? 0.08 + touch.speed * 0.12 : 0.01)
        + touch.third * 0.04
        + touch.fourth * 0.03;
      const shiftX = Math.sin(now / 7000) * 1.2 + dx * 8 + gyro.x * 3;
      const shiftY = Math.cos(now / 8200) * 1 + dy * 6 + gyro.y * 2;

      aim(layers[0], {
        x: shiftX + dx3 * 3,
        y: shiftY + dy3 * 2,
        scale: 1.04 + spread * 1.8,
        rot: 0,
        opacity: 1,
      });
      aim(layers[1], {
        x: shiftX * 0.72 + dx2 * 4,
        y: shiftY * 0.72 + dy2 * 3,
        scale: 1 + spread * 0.9 + pulse * 0.03,
        rot: gyro.y * 1.5,
        opacity: 1,
      });
      aim(layers[2], {
        x: shiftX * 0.4 + dx4 * 2,
        y: shiftY * 0.4 + dy4 * 1.5,
        scale: 0.98 + spread * 0.25 + tilt * 0.02 + touch.fourth * 0.03,
        rot: 0,
        opacity: 1,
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
