window.ConcertoAudio = {
  create(options = {}) {
    const output = options.level > 0 ? options.level : 1;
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
    const melody = [293.66, 329.63, 369.99, 440];
    let ctx = null;
    let master = null;
    let oceanLow = null;
    let oceanAir = null;
    let oceanFilter = null;
    let deepFilter = null;
    let deepGain = null;
    let deepA = null;
    let deepB = null;
    let shore = null;
    let beach = null;
    let beachGain = null;
    let opened = false;
    let held = 0;
    let pendingNotes = [];
    let touches = 0;
    let phrase = 0;
    let nextIdle = 0;
    let lastBell = 0;
    const noteListeners = [];
    const unheard = [];

    function unlock() {
      ensure();
      if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
        const pending = ctx.resume();
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      }
      startBeach();
    }

    function startBeach() {
      if (!beach || !beach.paused) return;
      const pending = beach.play();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    }

    function ensure() {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext || ctx) return;
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);

      shore = makeShore(ctx, 8);
      const low = ctx.createBufferSource();
      const air = ctx.createBufferSource();
      low.buffer = shore;
      air.buffer = shore;
      low.loop = true;
      air.loop = true;
      const lowFilter = ctx.createBiquadFilter();
      lowFilter.type = 'lowpass';
      lowFilter.frequency.value = 280;
      lowFilter.Q.value = 0.4;
      oceanFilter = ctx.createBiquadFilter();
      oceanFilter.type = 'lowpass';
      oceanFilter.frequency.value = 900;
      oceanFilter.Q.value = 0.3;
      oceanLow = ctx.createGain();
      oceanAir = ctx.createGain();
      oceanLow.gain.value = 0.0001;
      oceanAir.gain.value = 0.0001;
      low.connect(lowFilter);
      lowFilter.connect(oceanLow);
      air.connect(oceanFilter);
      oceanFilter.connect(oceanAir);
      oceanLow.connect(master);
      oceanAir.connect(master);
      low.start();
      air.start();

      deepA = ctx.createOscillator();
      deepB = ctx.createOscillator();
      deepA.type = 'sine';
      deepB.type = 'triangle';
      deepA.frequency.value = 73.42;
      deepB.frequency.value = 110;
      deepFilter = ctx.createBiquadFilter();
      deepFilter.type = 'lowpass';
      deepFilter.frequency.value = 420;
      deepGain = ctx.createGain();
      deepGain.gain.value = 0.0001;
      const fifth = ctx.createGain();
      fifth.gain.value = 0.28;
      deepA.connect(deepFilter);
      deepB.connect(fifth);
      fifth.connect(deepFilter);
      deepFilter.connect(deepGain);
      deepGain.connect(master);
      deepA.start();
      deepB.start();

      beach = document.createElement('audio');
      beach.src = '/audio/songjeong.m4a?v=aac';
      beach.loop = true;
      beach.preload = 'auto';
      beach.playsInline = true;
      beach.setAttribute('playsinline', '');
      beach.hidden = true;
      document.body.appendChild(beach);
      const beachSource = ctx.createMediaElementSource(beach);
      const beachFilter = ctx.createBiquadFilter();
      beachFilter.type = 'lowpass';
      beachFilter.frequency.value = 2400;
      beachGain = ctx.createGain();
      beachGain.gain.value = 0.0001;
      beachSource.connect(beachFilter);
      beachFilter.connect(beachGain);
      beachGain.connect(master);
    }

    function setTouch(sample) {
      if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) return;
      touch.tx = sample.x;
      touch.ty = sample.y;
      touch.active = sample.active ? 1 : 0;
      const xs = [];
      if (touch.active) xs.push(sample.x);
      [2, 3, 4].forEach((suffix) => {
        const px = sample[`x${suffix}`];
        if (sample[`active${suffix}`] && Number.isFinite(px)) xs.push(px);
      });
      touch.second = xs.length > 1 ? 1 : 0;
      if (xs.length > held) {
        xs.slice(held).forEach((x, index) => {
          const place = held + index;
          pendingNotes.push({ x, level: place === 0 ? 0.055 : 0.032, hammer: place === 0 });
        });
      }
      held = xs.length;
      touch.held = held;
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

      while (pendingNotes.length) {
        const note = pendingNotes.shift();
        const index = (Math.floor(clamp01(note.x) * 4) + touches) % 4;
        touches += 1;
        phrase = index;
        note.index = index;
        emitNote(index, note.level);
        if (ctx && ctx.state === 'running') soundNote(note);
        else if (unheard.length < 8) unheard.push(note);
      }

      if (!ctx || ctx.state !== 'running') return;
      while (unheard.length) soundNote(unheard.shift());
      const now = ctx.currentTime;
      if (!opened) {
        master.gain.exponentialRampToValueAtTime(output, now + 3.2);
        opened = true;
        nextIdle = now + 5;
      }
      startBeach();
      if (beachGain) beachGain.gain.setTargetAtTime(0.05, now, 2.4);

      const tide = 0.5 + 0.5 * Math.sin(now * 0.23);
      const wash = 0.5 + 0.5 * Math.sin(now * 0.47 + 1.4);
      const tilt = Math.min(1, Math.hypot(gyro.x, gyro.y));
      oceanLow.gain.setTargetAtTime(0.028 + tide * 0.03, now, 1.6);
      oceanAir.gain.setTargetAtTime(0.01 + wash * 0.016 + tilt * 0.004, now, 1.8);
      oceanFilter.frequency.setTargetAtTime(640 + tide * 280, now, 1.5);

      const deepNote = 73.42 * Math.pow(2, (touch.x - 0.5) * 0.16);
      deepA.frequency.setTargetAtTime(deepNote, now, 0.9);
      deepB.frequency.setTargetAtTime(deepNote * 1.5, now, 1);
      deepFilter.frequency.setTargetAtTime(360 + touch.y * 80 + tilt * 40, now, 0.8);
      const deepLevel = 0.015 + touch.active * 0.038 + Math.max(0, (touch.held || 0) - 1) * 0.008;
      deepGain.gain.setTargetAtTime(deepLevel, now, touch.active ? 0.55 : 1.5);

      if (now > nextIdle && now - lastBell > 3) {
        phrase = (phrase + 1) % 4;
        playBell(phrase, 0.016);
        emitNote(phrase, 0.016);
        nextIdle = now + 8.5 + (phrase % 3) * 1.4;
      }
    }

    function emitNote(index, level) {
      noteListeners.forEach((listener) => listener(index, level));
    }

    function soundNote(note) {
      playBell(note.index, note.level);
      if (note.hammer) playHammer();
    }

    function playBell(index, level) {
      if (!ctx || !master) return;
      const freq = melody[index];
      const now = ctx.currentTime;
      lastBell = now;
      const voice = ctx.createGain();
      voice.gain.setValueAtTime(0.0001, now);
      voice.gain.exponentialRampToValueAtTime(Math.max(0.008, level), now + 0.18);
      voice.gain.exponentialRampToValueAtTime(0.0001, now + 4.2);
      voice.connect(master);

      const fundamental = ctx.createOscillator();
      const octave = ctx.createOscillator();
      fundamental.type = 'sine';
      octave.type = 'sine';
      fundamental.frequency.value = freq;
      octave.frequency.value = freq * 2.003;
      const air = ctx.createGain();
      air.gain.value = 0.18;
      fundamental.connect(voice);
      octave.connect(air);
      air.connect(voice);
      fundamental.start(now);
      octave.start(now);
      fundamental.stop(now + 4.4);
      octave.stop(now + 4.4);
    }

    function playHammer() {
      if (!ctx || !shore || !deepFilter) return;
      const now = ctx.currentTime;
      const hammer = ctx.createBufferSource();
      hammer.buffer = shore;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.02, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      hammer.connect(gain);
      gain.connect(deepFilter);
      hammer.start(now);
      hammer.stop(now + 0.18);
    }

    if (!options.defer) unlock();
    return {
      unlock,
      setTouch,
      setGyro,
      step,
      onNote(listener) {
        noteListeners.push(listener);
      },
    };
  },
};

function makeShore(ctx, seconds) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    brown = brown * 0.985 + white * 0.015;
    data[i] = brown * 4.2;
  }
  return buffer;
}

function lerp(from, to, amount) {
  return from + (to - from) * amount;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}
