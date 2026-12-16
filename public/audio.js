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
    const colors = [
      [329.63, 392, 493.88],
      [329.63, 493.88, 587.33],
      [392, 493.88, 587.33],
      [493.88, 587.33, 659.25],
    ];
    let ctx = null;
    let master = null;
    let oceanLow = null;
    let deepFilter = null;
    let deepGain = null;
    let deepA = null;
    let deepB = null;
    let shore = null;
    let beach = null;
    let beachGain = null;
    let house = null;
    let houseGain = null;
    let opened = false;
    let held = 0;
    let pendingNotes = [];
    let touches = 0;
    let phrase = 0;
    let nextIdle = 0;
    let lastBell = 0;
    let flickX = 0;
    let flickY = 0;
    let lastStrike = 0;
    let ear = null;
    let earBins = null;
    let earPrev = null;
    const noteListeners = [];
    const unheard = [];

    function unlock() {
      ensure();
      if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
        const pending = ctx.resume();
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      }
      startBeach();
      startHouse();
    }

    function startHouse() {
      if (!house || !house.paused) return;
      const pending = house.play();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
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
      ear = ctx.createAnalyser();
      ear.fftSize = 2048;
      ear.smoothingTimeConstant = 0.7;
      master.connect(ear);
      earBins = new Uint8Array(ear.frequencyBinCount);
      earPrev = new Uint8Array(ear.frequencyBinCount);

      shore = makeShore(ctx, 8);
      const low = ctx.createBufferSource();
      low.buffer = shore;
      low.loop = true;
      const lowFilter = ctx.createBiquadFilter();
      lowFilter.type = 'lowpass';
      lowFilter.frequency.value = 280;
      lowFilter.Q.value = 0.4;
      oceanLow = ctx.createGain();
      oceanLow.gain.value = 0.0001;
      low.connect(lowFilter);
      lowFilter.connect(oceanLow);
      oceanLow.connect(master);
      low.start();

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

      house = document.createElement('audio');
      house.src = '/audio/ink-wash-house-loop-v2.mp3';
      house.loop = true;
      house.preload = 'auto';
      house.playsInline = true;
      house.setAttribute('playsinline', '');
      house.hidden = true;
      document.body.appendChild(house);
      const houseSource = ctx.createMediaElementSource(house);
      houseGain = ctx.createGain();
      houseGain.gain.value = 0.0001;
      houseSource.connect(houseGain);
      houseGain.connect(master);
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
          pendingNotes.push({ x, level: place === 0 ? 0.05 : 0.03, hammer: false });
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
      startHouse();
      if (beachGain) beachGain.gain.setTargetAtTime(0.05, now, 2.4);
      if (houseGain) houseGain.gain.setTargetAtTime(0.3, now, 2.4);

      const tide = 0.5 + 0.5 * Math.sin(now * 0.23);
      oceanLow.gain.setTargetAtTime(0.028 + tide * 0.03, now, 1.6);
      followShake(now);
    }

    function emitNote(index, level) {
      noteListeners.forEach((listener) => listener(index, level));
    }

    function senseBand(from, to) {
      let sum = 0;
      const last = Math.min(earBins.length, to);
      const start = Math.min(from, last);
      for (let i = start; i < last; i += 1) sum += earBins[i];
      return sum / Math.max(1, last - start) / 255;
    }

    function sense() {
      if (!ear || !ctx || ctx.state !== 'running') {
        return { low: 0, mid: 0, high: 0, flux: 0 };
      }
      ear.getByteFrequencyData(earBins);
      let flux = 0;
      const span = Math.min(earBins.length, 180);
      for (let i = 1; i < span; i += 1) {
        flux += Math.abs(earBins[i] - earPrev[i]);
        earPrev[i] = earBins[i];
      }
      return {
        low: senseBand(1, 12),
        mid: senseBand(12, 56),
        high: senseBand(56, 180),
        flux: Math.min(1, flux / span / 26),
      };
    }

    function followShake(now) {
      const flick = Math.hypot(gyro.tx - flickX, gyro.ty - flickY);
      if (gyro.tx === flickX && gyro.ty === flickY) return;
      flickX = gyro.tx;
      flickY = gyro.ty;
      if (flick < 0.08 || now - lastStrike < 0.85) return;
      lastStrike = now;
      strike();
    }

    function strike() {
      chord([
        [659.25, 659.25],
        [987.77, 987.77],
        [1174.66, 1174.66],
      ], 0.07, 0.7, 1700);
    }

    function soundNote(note) {
      playTone(note.index, note.level);
    }

    function playTone(index, level) {
      const notes = colors[index % colors.length];
      chord(notes.map((freq) => [freq, freq]), level, 1.55, 1500);
    }

    function chord(voices, level, decay, open) {
      if (!ctx || !master) return;
      const now = ctx.currentTime;
      lastBell = now;
      const voice = ctx.createGain();
      const peak = Math.max(0.012, level);
      voice.gain.setValueAtTime(0.0001, now);
      voice.gain.exponentialRampToValueAtTime(peak, now + 0.03);
      voice.gain.exponentialRampToValueAtTime(peak * 0.7, now + 0.18);
      voice.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.setValueAtTime(open, now);
      tone.Q.value = 0.5;
      tone.connect(voice);
      voice.connect(master);
      voices.forEach(([from, to]) => {
        const osc = ctx.createOscillator();
        const part = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(from, now);
        part.gain.value = 0.38;
        osc.connect(part);
        part.connect(tone);
        osc.start(now);
        osc.stop(now + decay + 0.06);
      });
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
      sense,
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
