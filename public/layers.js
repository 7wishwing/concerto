window.ConcertoLayers = {
  create(field) {
    const sources = [
      { src: '/images/tone-light.png?v=match', note: 3 },
      { src: '/images/tone-mid.png?v=match', note: 2 },
      { src: '/images/tone-dark.png?v=match', note: 1 },
      { src: '/images/tone-deep.png?v=match', note: 0 },
    ];
    const energy = [0, 0, 0, 0];

    const layers = sources.map((source, index) => {
      const el = document.createElement('img');
      el.className = 'ink';
      el.src = source.src;
      el.alt = '';
      el.draggable = false;
      el.style.height = '94vmin';
      el.style.width = 'auto';
      el.style.zIndex = String(index + 1);
      field.appendChild(el);
      return {
        note: source.note,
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

      const driftX = Math.sin(now / 9000) * 1.5 + (touch.x - 0.5) * 6 + gyro.x * 2;
      const driftY = Math.cos(now / 11000) * 1.1 + (touch.y - 0.5) * 4.5 + gyro.y * 1.5;

      layers.forEach((layer) => {
        const bloom = energy[layer.note];
        aim(layer, {
          x: driftX,
          y: driftY,
          scale: 1 + bloom * 0.12,
          rot: 0,
          opacity: 1,
        });
        energy[layer.note] *= 0.993;
      });

      layers.forEach((layer) => {
        layer.x = lerp(layer.x, layer.tx, 0.07);
        layer.y = lerp(layer.y, layer.ty, 0.07);
        layer.scale = lerp(layer.scale, layer.tScale, 0.22);
        layer.rot = lerp(layer.rot, layer.tRot, 0.07);
        layer.opacity = lerp(layer.opacity, layer.tOpacity, 0.08);
        layer.el.style.opacity = String(clamp01(layer.opacity));
        layer.el.style.transform = `translate(calc(-50% + ${layer.x}vw), calc(-50% + ${layer.y}vh)) rotate(${layer.rot}deg) scale(${layer.scale})`;
      });
    }

    return {
      setTouch,
      setGyro,
      note(index, amount) {
        if (!Number.isFinite(index) || index < 0 || index >= energy.length) return;
        energy[index] = Math.max(energy[index], amount);
      },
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
