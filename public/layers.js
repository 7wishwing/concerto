window.ConcertoLayers = {
  create(field) {
    const canvas = document.createElement('canvas');
    canvas.className = 'ink-canvas';
    field.appendChild(canvas);
    const ink = canvas.getContext('2d', { alpha: false });
    const glow = makeGlow();

    const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
    const touch = { held: 0, x: 0.5 };
    const heard = { low: 0, mid: 0, high: 0, flux: 0 };
    const body = { low: 0, mid: 0, high: 0, flux: 0 };
    const pulses = [];
    const sparks = [];
    const cilia = [];
    let motes = null;
    let sparkBursts = 0;
    let width = 0;
    let height = 0;
    let last = 0;

    function resize() {
      const rect = field.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (nextW === width && nextH === height) return;
      width = nextW;
      height = nextH;
      canvas.width = width;
      canvas.height = height;
      motes = null;
    }

    function birth() {
      const list = [];
      function add(count, group, rankOf) {
        for (let i = 0; i < count; i += 1) {
          list.push({
            angle: Math.random() * Math.PI * 2,
            rank: rankOf(),
            x: width * 0.5,
            y: height * 0.5,
            vx: 0,
            vy: 0,
            seed: Math.random(),
            group,
          });
        }
      }
      add(1500, 0, () => Math.random() ** 2 * 0.26);
      add(2300, 0, () => 0.12 + Math.random() * 0.68);
      add(900, 0, () => 0.82 + Math.random() * 0.16);
      add(780, 1, () => Math.random() ** 0.7);
      add(640, 2, () => 1.02 + Math.random() * 0.28);
      motes = list;
      cilia.length = 0;
      for (let i = 0; i < 72; i += 1) {
        cilia.push({
          angle: Math.random() * Math.PI * 2,
          phase: Math.random() * Math.PI * 2,
          reach: 0.35 + Math.random() ** 1.4 * 1.8,
          hair: Math.random(),
        });
      }
      const place = heart(0);
      motes.forEach((mote) => {
        const home = homeOf(mote, place, 0, 0);
        mote.x = home.x;
        mote.y = home.y;
      });
    }

    function skin(angle, time, low) {
      return 0.58
        + 0.24 * Math.sin(angle * 2 + 0.4)
        + 0.14 * Math.sin(angle * 3 - time * 0.19)
        + 0.07 * Math.cos(angle * 5 + 1.1)
        + low * 0.035;
    }

    function heart(time) {
      const reach = Math.min(width, height) * 0.3;
      const cx = width * 0.5
        + Math.sin(time * 0.17) * reach * 0.035
        + tilt.x * reach * 0.18;
      const cy = height * 0.5
        + Math.cos(time * 0.13) * reach * 0.03
        + tilt.y * reach * 0.18;
      const ox = cx + Math.cos(time * 0.19) * reach * 0.2 + tilt.x * reach * 0.06;
      const oy = cy + Math.sin(time * 0.15) * reach * 0.13 + tilt.y * reach * 0.06;
      return { cx, cy, ox, oy, reach };
    }

    function homeOf(mote, place, time, low) {
      const edge = skin(mote.angle, time, low);
      if (mote.group === 1) {
        const local = place.reach * 0.24 * edge * (0.25 + mote.rank * 0.75);
        return {
          x: place.ox + Math.cos(mote.angle) * local,
          y: place.oy + Math.sin(mote.angle) * local,
        };
      }
      const span = mote.group === 2
        ? place.reach * edge * mote.rank
        : place.reach * edge * (mote.rank ** 1.05);
      return {
        x: place.cx + Math.cos(mote.angle) * span,
        y: place.cy + Math.sin(mote.angle) * span,
      };
    }

    function current(x, y, time) {
      const scale = 0.0026;
      const a = Math.sin(x * scale + time * 0.29) + Math.sin(y * scale * 1.31 - time * 0.2);
      const b = Math.sin((x + y) * scale * 0.7 + time * 0.16)
        + Math.sin((x - y) * scale * 0.48 - time * 0.12);
      return a + b * 0.6;
    }

    function curl(x, y, time) {
      const step = 7;
      const dx = current(x, y + step, time) - current(x, y - step, time);
      const dy = current(x + step, y, time) - current(x - step, y, time);
      const mag = Math.hypot(dx, dy) || 1;
      return { x: dx / mag, y: -dy / mag };
    }

    function gleamAt(rank) {
      let gleam = 0;
      for (let i = 0; i < pulses.length; i += 1) {
        const pulse = pulses[i];
        const front = pulse.age / 1.2;
        const band = Math.exp(-((rank - front) ** 2) / 0.0035);
        gleam += band * pulse.power;
      }
      return gleam;
    }

    function spawnSpark(x, y, nx, ny, power) {
      if (sparks.length > 72) return;
      sparks.push({
        x,
        y,
        vx: nx * (18 + Math.random() * 28) + (Math.random() - 0.5) * 10,
        vy: ny * (18 + Math.random() * 28) + (Math.random() - 0.5) * 10,
        life: 0.35 + Math.random() * 0.55,
        max: 0.35 + Math.random() * 0.55,
        power: 0.4 + power * 0.6,
        size: 10 + Math.random() * 16,
      });
    }

    function paint(time, dt) {
      if (!motes) birth();
      const place = heart(time);
      const low = body.low;
      const mid = body.mid;
      const flux = body.flux;
      const attend = touch.held > 0 ? 0.35 : 0;

      ink.globalCompositeOperation = 'source-over';
      ink.globalAlpha = 1;
      ink.fillStyle = '#070706';
      ink.fillRect(0, 0, width, height);

      ink.globalCompositeOperation = 'lighter';
      for (let lobe = 0; lobe < 16; lobe += 1) {
        const angle = (lobe / 16) * Math.PI * 2 + time * 0.05;
        const edge = skin(angle, time, low);
        const dist = place.reach * edge * (0.28 + 0.22 * Math.sin(lobe * 1.7 + time * 0.23));
        const span = place.reach * (0.5 + 0.08 * Math.sin(lobe * 2.2 + time * 0.17));
        const lx = place.cx + Math.cos(angle) * dist;
        const ly = place.cy + Math.sin(angle) * dist;
        ink.globalAlpha = 0.09 + low * 0.05 + attend * 0.02;
        ink.drawImage(glow, lx - span, ly - span, span * 2, span * 2);
      }
      const coreSpan = place.reach * (0.28 + low * 0.03);
      ink.globalAlpha = 0.08 + low * 0.05 + attend * 0.03;
      ink.drawImage(glow, place.cx - coreSpan, place.cy - coreSpan, coreSpan * 2, coreSpan * 2);
      const organSpan = place.reach * 0.2;
      ink.globalAlpha = 0.1 + low * 0.04;
      ink.drawImage(glow, place.ox - organSpan, place.oy - organSpan, organSpan * 2, organSpan * 2);
      ink.globalCompositeOperation = 'source-over';

      ink.fillStyle = '#ffffff';
      const spring = 0.85 + low * 0.35 + attend * 0.4 - mid * 0.28;
      const speed = place.reach * (0.055 + mid * 0.2 + flux * 0.04);
      for (let i = 0; i < motes.length; i += 1) {
        const mote = motes[i];
        const home = homeOf(mote, place, time, low);
        const flow = curl(mote.x, mote.y, time + mote.seed);
        const loose = mote.group === 2 ? 0.45 : 1;
        const desireX = flow.x * speed * loose + (home.x - mote.x) * spring * loose;
        const desireY = flow.y * speed * loose + (home.y - mote.y) * spring * loose;
        const follow = 1 - Math.exp(-dt * (mote.group === 2 ? 0.8 : 1.7));
        mote.vx += (desireX - mote.vx) * follow;
        mote.vy += (desireY - mote.vy) * follow;
        mote.x += mote.vx * dt;
        mote.y += mote.vy * dt;

        const gleam = gleamAt(mote.rank);
        let alpha;
        if (mote.group === 2) alpha = 0.035 + mote.seed * 0.06 + gleam * 0.12;
        else if (mote.group === 1) alpha = 0.22 + (1 - mote.rank) * 0.4 + gleam * 0.4;
        else if (mote.rank < 0.22) alpha = 0.24 + (0.22 - mote.rank) * 1.3 + gleam * 0.4;
        else if (mote.rank > 0.84) alpha = 0.1 + (mote.rank - 0.84) * 0.45 + gleam * 0.35;
        else alpha = 0.14 + mote.seed * 0.16 + gleam * 0.32;
        alpha = Math.min(0.92, alpha);
        const size = mote.rank < 0.14 || (mote.group === 1 && mote.rank < 0.35) ? 2 : 1;
        ink.globalAlpha = alpha;
        ink.fillRect(mote.x, mote.y, size, size);
      }

      ink.globalCompositeOperation = 'lighter';
      for (let i = 0; i < motes.length; i += 5) {
        const mote = motes[i];
        if (mote.group === 2 || mote.rank > 0.2) continue;
        const span = 18 + (0.2 - mote.rank) * 90 + low * 16;
        ink.globalAlpha = 0.03 + low * 0.025 + attend * 0.015;
        ink.drawImage(glow, mote.x - span, mote.y - span, span * 2, span * 2);
      }

      ink.globalCompositeOperation = 'source-over';
      ink.fillStyle = '#ffffff';
      for (let i = 0; i < cilia.length; i += 1) {
        const hair = cilia[i];
        const edge = skin(hair.angle, time, low);
        const baseR = place.reach * edge * 0.96;
        const bx = place.cx + Math.cos(hair.angle) * baseR;
        const by = place.cy + Math.sin(hair.angle) * baseR;
        const wave = Math.sin(time * (0.8 + mid * 1.5) + hair.phase)
          * (7 + mid * 16 + flux * 6)
          * hair.reach;
        const nx = Math.cos(hair.angle);
        const ny = Math.sin(hair.angle);
        const len = (16 + mid * 34 + body.high * 10) * hair.reach;
        const tipX = bx + nx * len - ny * wave;
        const tipY = by + ny * len + nx * wave;
        for (let step = 0; step < 5; step += 1) {
          const t = step / 4;
          ink.globalAlpha = (1 - t) * (0.16 + hair.hair * 0.22) * (0.7 + mid * 0.4);
          ink.fillRect(
            bx + (tipX - bx) * t,
            by + (tipY - by) * t,
            1,
            1,
          );
        }
        if (sparkBursts > 0 && hair.hair > 0.82) {
          spawnSpark(tipX, tipY, nx, ny, 0.7);
          sparkBursts -= 1;
        }
      }

      if (sparkBursts > 0) {
        const angle = Math.random() * Math.PI * 2;
        const edge = skin(angle, time, low);
        const nx = Math.cos(angle);
        const ny = Math.sin(angle);
        spawnSpark(
          place.cx + nx * place.reach * edge,
          place.cy + ny * place.reach * edge,
          nx,
          ny,
          1,
        );
        sparkBursts -= 1;
      }
      if (body.high > 0.08 && Math.random() < body.high * 0.22 + flux * 0.28) {
        const angle = Math.random() * Math.PI * 2;
        const edge = skin(angle, time, low);
        const depth = 0.25 + Math.random() * 0.7;
        const nx = Math.cos(angle);
        const ny = Math.sin(angle);
        spawnSpark(
          place.cx + nx * place.reach * edge * depth,
          place.cy + ny * place.reach * edge * depth,
          nx * 0.4,
          ny * 0.4,
          body.high * 0.7,
        );
      }

      ink.globalCompositeOperation = 'lighter';
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const spark = sparks[i];
        spark.life -= dt;
        if (spark.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        spark.vx *= Math.exp(-dt * 1.4);
        spark.vy *= Math.exp(-dt * 1.4);
        const fade = spark.life / spark.max;
        ink.globalAlpha = fade * spark.power * 0.85;
        const size = spark.size * (0.7 + fade);
        ink.drawImage(glow, spark.x - size, spark.y - size, size * 2, size * 2);
      }
      ink.globalAlpha = 1;
      ink.globalCompositeOperation = 'source-over';
    }

    function step(now) {
      resize();
      if (!width || !height) return;
      const seconds = now / 1000;
      const dt = last ? Math.min(0.05, Math.max(0, seconds - last)) : 0.016;
      last = seconds;
      const glide = 1 - Math.exp(-dt * 0.75);
      tilt.x = lerp(tilt.x, tilt.tx, glide);
      tilt.y = lerp(tilt.y, tilt.ty, glide);
      body.low = lerp(body.low, heard.low, 1 - Math.exp(-dt * 0.65));
      body.mid = lerp(body.mid, heard.mid, 1 - Math.exp(-dt * 1.7));
      body.high = lerp(body.high, heard.high, 1 - Math.exp(-dt * 4.5));
      body.flux = lerp(body.flux, heard.flux, 1 - Math.exp(-dt * 3.2));
      for (let i = pulses.length - 1; i >= 0; i -= 1) {
        pulses[i].age += dt;
        if (pulses[i].age > 1.35) pulses.splice(i, 1);
      }
      paint(seconds, dt);
    }

    window.addEventListener('resize', resize);
    resize();

    return {
      setTouch(sample) {
        const held = (sample && sample.active ? 1 : 0)
          + (sample && sample.active2 ? 1 : 0)
          + (sample && sample.active3 ? 1 : 0)
          + (sample && sample.active4 ? 1 : 0);
        touch.held = held;
        if (sample && Number.isFinite(sample.x)) touch.x = sample.x;
      },
      setGyro(sample) {
        if (!sample || !Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
        tilt.tx = sample.x;
        tilt.ty = sample.y;
      },
      note(index, level) {
        if (!(level > 0)) return;
        const power = Math.min(1, level / 0.05);
        pulses.push({ age: 0, power });
        if (pulses.length > 4) pulses.shift();
        sparkBursts += 6 + Math.round(power * 5);
      },
      feel(sample) {
        if (!sample) return;
        heard.low = clamp01(sample.low || 0);
        heard.mid = clamp01(sample.mid || 0);
        heard.high = clamp01(sample.high || 0);
        heard.flux = clamp01(sample.flux || 0);
      },
      beat() {},
      pulse() {},
      step,
    };
  },
};

function makeGlow() {
  const size = 96;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const brush = sprite.getContext('2d');
  const light = brush.createRadialGradient(48, 48, 0, 48, 48, 48);
  light.addColorStop(0, 'rgba(255,255,255,0.95)');
  light.addColorStop(0.18, 'rgba(255,255,255,0.32)');
  light.addColorStop(0.42, 'rgba(255,255,255,0.07)');
  light.addColorStop(1, 'rgba(255,255,255,0)');
  brush.fillStyle = light;
  brush.fillRect(0, 0, size, size);
  return sprite;
}

function lerp(from, to, amount) {
  return from + (to - from) * amount;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}
