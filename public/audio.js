window.ConcertoAudio = {
  create() {
    const touch = {
      x: 0.5,
      y: 0.5,
      tx: 0.5,
      ty: 0.5,
      y2: 0.5,
      ty2: 0.5,
      active: 0,
      second: 0,
      speed: 0,
    };
    const gyro = { x: 0, y: 0, tx: 0, ty: 0 };
    let ctx = null;
    let touchGain = null;
    let tone = null;
    let brush = null;
    let gyroGain = null;
    let gyroFilter = null;
    let droneA = null;
    let droneB = null;

    function unlock() {
      ensure();
      if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
      const pending = ctx.resume();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    }

    function ensure() {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext || ctx) return;
      ctx = new AudioContext();

      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;

      brush = ctx.createBufferSource();
      brush.buffer = noise;
      brush.loop = true;
      const brushFilter = ctx.createBiquadFilter();
      brushFilter.type = 'bandpass';
      brushFilter.frequency.value = 480;
      brushFilter.Q.value = 6;
      touchGain = ctx.createGain();
      touchGain.gain.value = 0;
      brush.connect(brushFilter);
      brushFilter.connect(touchGain);

      tone = ctx.createOscillator();
      tone.type = 'sine';
      const toneGain = ctx.createGain();
      toneGain.gain.value = 0.35;
      tone.connect(toneGain);
      toneGain.connect(touchGain);
      touchGain.connect(ctx.destination);

      droneA = ctx.createOscillator();
      droneB = ctx.createOscillator();
      droneA.type = 'triangle';
      droneB.type = 'sine';
      droneA.frequency.value = 98;
      droneB.frequency.value = 146.8;
      gyroFilter = ctx.createBiquadFilter();
      gyroFilter.type = 'lowpass';
      gyroFilter.frequency.value = 280;
      gyroGain = ctx.createGain();
      gyroGain.gain.value = 0;
      droneA.connect(gyroFilter);
      droneB.connect(gyroFilter);
      gyroFilter.connect(gyroGain);
      gyroGain.connect(ctx.destination);

      brush.start();
      tone.start();
      droneA.start();
      droneB.start();

      touch.filter = brushFilter;
    }

    function setTouch(sample) {
      if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
      touch.tx = sample.x;
      touch.ty = sample.y;
      touch.active = sample.active ? 1 : 0;
      touch.second = sample.active2 && Number.isFinite(sample.y2) ? 1 : 0;
      if (touch.second) touch.ty2 = sample.y2;
    }

    function setGyro(sample) {
      if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
      gyro.tx = sample.x;
      gyro.ty = sample.y;
    }

    function step() {
      const previousX = touch.x;
      const previousY = touch.y;
      touch.x = lerp(touch.x, touch.tx, 0.22);
      touch.y = lerp(touch.y, touch.ty, 0.22);
      const instant = Math.min(1, Math.hypot(touch.x - previousX, touch.y - previousY) * 8);
      touch.y2 = lerp(touch.y2, touch.ty2, 0.22);
      touch.speed = lerp(touch.speed, touch.active ? instant : 0, 0.18);
      gyro.x = lerp(gyro.x, gyro.tx, 0.06);
      gyro.y = lerp(gyro.y, gyro.ty, 0.06);

      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const note = pentatonic(touch.x);
      tone.frequency.setTargetAtTime(note, now, 0.08);
      const brightness = touch.second ? touch.y2 : touch.y;
      touch.filter.frequency.setTargetAtTime(240 + (1 - brightness) * 1800, now, 0.08);
      const touchLevel = touch.active ? 0.025 + touch.speed * 0.14 + touch.second * 0.02 : 0;
      touchGain.gain.setTargetAtTime(touchLevel, now, touch.active ? 0.05 : 0.18);

      const bend = Math.pow(2, gyro.x * 0.45);
      droneA.frequency.setTargetAtTime(98 * bend, now, 0.2);
      droneB.frequency.setTargetAtTime(146.8 * bend * (1 + gyro.y * 0.03), now, 0.2);
      gyroFilter.frequency.setTargetAtTime(220 + Math.abs(gyro.y) * 1400, now, 0.15);
      const tilt = Math.min(1, Math.hypot(gyro.x, gyro.y));
      gyroGain.gain.setTargetAtTime(tilt * 0.07, now, 0.2);
    }

    unlock();
    return { unlock, setTouch, setGyro, step };
  },
};

function pentatonic(amount) {
  const scale = [0, 2, 4, 7, 9];
  const span = scale.length * 2;
  const step = Math.max(0, Math.min(span - 0.001, amount * span));
  const index = Math.floor(step);
  const semitone = scale[index % scale.length] + 12 * Math.floor(index / scale.length);
  return 196 * Math.pow(2, semitone / 12);
}

function lerp(from, to, amount) {
  return from + (to - from) * amount;
}
