/* Pacote de sons da Mesada (v2.3.1): WebAudio procedural, sem arquivos.
 * Família soft/glass, volume baixo, limiter no master, cooldown por cue e
 * deduplicação por prioridade. Inspirado por padrões públicos de earcons
 * WebAudio (foley/apsoundly/earcons/tiks/ZzFX/jsfxr), reimplementado aqui
 * em vanilla, sem dependência e sem copiar presets.
 *
 * iOS: arm() desbloqueia no primeiro gesto. O alerta de atualização pode
 * surgir antes disso; nesse caso fica pendente e toca uma vez no primeiro
 * gesto com o banner visível. Sons de ações só tocam em eventos novos da
 * sessão. Falha de áudio nunca bloqueia a ação. */
(function (g) {
  'use strict';

  const STORAGE_KEY = 'mesada-lili:sounds:v1';
  const MUSIC_STORAGE_KEY = 'mesada-lili:music:v1';
  const MUSIC_BASE_GAIN = 0.16;
  const MUSIC_BAR_SECONDS = 3.6; // ~67 bpm, 4 compassos = loop de 14,4s
  const MUSIC_CHORDS = [
    { bass: 130.81, pad: [261.63, 329.63, 493.88], melody: [523.25, 659.25, 783.99, 987.77] }, // Cmaj7
    { bass: 110, pad: [220, 261.63, 392], melody: [440, 523.25, 659.25, 783.99] },          // Am7
    { bass: 87.31, pad: [174.61, 220, 329.63], melody: [349.23, 440, 523.25, 659.25] },       // Fmaj7
    { bass: 98, pad: [196, 246.94, 293.66], melody: [392, 493.88, 587.33, 783.99] }           // G
  ];
  const DEDUPE_MS = 900;
  const CATALOG = {
    update:        { priority: 50, cooldown: 60000, notes: [[659.25, 0, .22, .055, 'sine'], [880, .16, .34, .06, 'sine']] },
    success:       { priority: 40, cooldown: 700, notes: [[523.25, 0, .16, .045, 'sine'], [659.25, .09, .2, .05, 'sine'], [783.99, .18, .26, .045, 'triangle']] },
    transfer:      { priority: 70, cooldown: 700, notes: [[1318.51, 0, .09, .032, 'triangle'], [1760, .07, .11, .03, 'triangle'], [2093, .15, .16, .026, 'sine']] },
    money:         { priority: 80, cooldown: 900, notes: [[523.25, 0, .16, .045, 'triangle'], [659.25, .1, .18, .045, 'triangle'], [783.99, .2, .2, .045, 'triangle'], [1046.5, .32, .32, .05, 'sine']] },
    goal:          { priority: 90, cooldown: 1200, notes: [[659.25, 0, .18, .05, 'sine'], [783.99, .12, .2, .05, 'sine'], [1046.5, .26, .3, .055, 'triangle'], [1318.51, .44, .38, .045, 'sine']] },
    medal:         { priority: 100, cooldown: 1500, notes: [[523.25, 0, .18, .05, 'triangle'], [659.25, .13, .2, .05, 'triangle'], [783.99, .27, .24, .055, 'triangle'], [1046.5, .43, .34, .06, 'sine'], [1318.51, .62, .42, .045, 'sine']] },
    choreSent:     { priority: 55, cooldown: 800, notes: [[440, 0, .14, .04, 'sine'], [554.37, .09, .16, .04, 'sine'], [659.25, .19, .22, .045, 'triangle']] },
    choreApproved: { priority: 65, cooldown: 900, notes: [[659.25, 0, .16, .045, 'sine'], [880, .11, .2, .05, 'sine'], [1108.73, .24, .3, .045, 'triangle']] },
    bankLock:      { priority: 60, cooldown: 800, notes: [[392, 0, .16, .04, 'triangle'], [523.25, .12, .28, .045, 'sine']] },
    bankRedeem:    { priority: 62, cooldown: 800, notes: [[523.25, 0, .16, .04, 'triangle'], [783.99, .12, .3, .045, 'sine']] },
    interest:      { priority: 58, cooldown: 5000, notes: [[1318.51, 0, .12, .028, 'sine'], [1567.98, .1, .16, .028, 'sine'], [1975.53, .22, .26, .026, 'sine']] },
    wishReady:     { priority: 68, cooldown: 10000, notes: [[880, 0, .16, .04, 'sine'], [1108.73, .12, .2, .04, 'sine'], [1318.51, .26, .32, .04, 'triangle']] },
    correct:       { priority: 45, cooldown: 350, notes: [[659.25, 0, .13, .04, 'triangle'], [987.77, .09, .2, .04, 'sine']] },
    wrong:         { priority: 35, cooldown: 500, notes: [[440, 0, .16, .035, 'sine'], [349.23, .13, .24, .032, 'sine']] },
    error:         { priority: 30, cooldown: 700, notes: [[293.66, 0, .15, .038, 'triangle'], [220, .12, .24, .034, 'sine']] }
  };

  function create(env) {
    env = env || g;
    let ctx = null, master = null, musicGain = null, unsupported = false;
    let gestureSeen = false, bannerVisible = false;
    let updatePending = false, updatePlayed = false, pendingPlay = null;
    let armedTarget = null, lastPlayedAt = 0, lastPriority = -1, activeNodes = [];
    const lastByCue = {};
    let musicScene = 'other', musicPlaying = false, musicTimer = null, musicManualHold = false;
    let nextBarTime = 0, barIndex = 0; const musicNodes = new Set();
    const now = () => { try { return typeof env.now === 'function' ? env.now() : Date.now(); } catch (e) { return Date.now(); } };
    function storage() { try { return env.localStorage || null; } catch (e) { return null; } }
    function isEnabled() { try { const s = storage(); return !s || s.getItem(STORAGE_KEY) !== 'off'; } catch (e) { return true; } }
    function setEnabled(enabled) {
      try { const s = storage(); if (s) s.setItem(STORAGE_KEY, enabled ? 'on' : 'off'); } catch (e) {}
      if (!enabled) { updatePending = false; pendingPlay = null; stopActive(); }
      else if (bannerVisible && !updatePlayed) { gestureSeen = true; notifyUpdateVisible(); }
      return isEnabled();
    }
    function isMusicEnabled() { try { const s = storage(); return !s || s.getItem(MUSIC_STORAGE_KEY) !== 'off'; } catch (e) { return true; } }
    function setMusicEnabled(enabled) {
      try { const s = storage(); if (s) s.setItem(MUSIC_STORAGE_KEY, enabled ? 'on' : 'off'); } catch (e) {}
      if (!enabled) stopMusic();
      else { musicManualHold = false; maybeStartMusic(); }
      return isMusicEnabled();
    }
    function audioCtor() { try { return env.AudioContext || env.webkitAudioContext || null; } catch (e) { return null; } }
    function ensureContext() {
      if (ctx || unsupported) return ctx;
      const Ctor = audioCtor();
      if (!Ctor) { unsupported = true; return null; }
      try {
        ctx = new Ctor();
        master = ctx.createGain(); master.gain.value = 0.9;
        let output = master;
        if (ctx.createDynamicsCompressor) {
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -18; limiter.knee.value = 18; limiter.ratio.value = 12;
          limiter.attack.value = 0.003; limiter.release.value = 0.18;
          master.connect(limiter); output = limiter;
        }
        output.connect(ctx.destination);
        musicGain = ctx.createGain(); musicGain.gain.value = 0; musicGain.connect(master);
      } catch (e) { ctx = null; master = null; musicGain = null; }
      return ctx;
    }
    function stopActive() {
      activeNodes.forEach(node => { try { node.stop(); } catch (e) {} try { node.disconnect(); } catch (e) {} });
      activeNodes = [];
    }
    function schedule(name) {
      const cue = CATALOG[name], start = ctx.currentTime + 0.01;
      const pitchHuman = 1 + ((Math.random() * 0.008) - 0.004);
      const volumeHuman = 1 + ((Math.random() * 0.1) - 0.05);
      const nodes = [];
      cue.notes.forEach(([frequency, at, duration, volume, type]) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        const from = start + at, to = from + duration;
        osc.type = type;
        osc.frequency.setValueAtTime(frequency * pitchHuman, from);
        gain.gain.setValueAtTime(0.0001, from);
        gain.gain.exponentialRampToValueAtTime(Math.min(0.08, volume * volumeHuman), from + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, to);
        osc.connect(gain); gain.connect(master || ctx.destination);
        osc.start(from); osc.stop(to + 0.02); nodes.push(osc);
      });
      activeNodes = nodes;
    }
    function playNow(name, opts) {
      opts = opts || {};
      const cue = CATALOG[name];
      if (!cue || !isEnabled()) return false;
      const t = now();
      if (!opts.force) {
        if (lastByCue[name] && t - lastByCue[name] < cue.cooldown) return false;
        if (t - lastPlayedAt < DEDUPE_MS && cue.priority <= lastPriority) return false;
      }
      const audio = ensureContext();
      if (!audio) return false;
      if (audio.state !== 'running') {
        if (gestureSeen || opts.force) pendingPlay = { name, force: !!opts.force, expiresAt: t + 2500 };
        try {
          const resumed = audio.resume && audio.resume();
          if (resumed && resumed.then) resumed.then(flushPending).catch(() => {});
          else if (resumed && resumed.catch) resumed.catch(() => {});
        } catch (e) {}
        return false;
      }
      try {
        if (t - lastPlayedAt < DEDUPE_MS && cue.priority > lastPriority) stopActive();
        if (cue.priority >= 50) duckMusic();
        schedule(name);
        lastPlayedAt = t; lastPriority = cue.priority; lastByCue[name] = t;
        if (name === 'update') { updatePlayed = true; updatePending = false; }
        return true;
      } catch (e) { return false; }
    }

    function duckMusic() {
      if (!musicPlaying || !musicGain || !ctx) return;
      try {
        const t = ctx.currentTime;
        musicGain.gain.cancelScheduledValues(t);
        musicGain.gain.setTargetAtTime(MUSIC_BASE_GAIN * 0.32, t, 0.04);
        musicGain.gain.setTargetAtTime(MUSIC_BASE_GAIN, t + 0.75, 0.35);
      } catch (e) {}
    }
    function musicShouldPlay() {
      const doc = env.document;
      const visible = !doc || !doc.visibilityState || doc.visibilityState === 'visible';
      return isMusicEnabled() && gestureSeen && musicScene === 'kid' && visible && !musicManualHold;
    }
    function musicVoice(osc) {
      musicNodes.add(osc);
      osc.onended = () => musicNodes.delete(osc);
      return osc;
    }
    function schedulePad(freq, at, duration, volume, type) {
      const osc = musicVoice(ctx.createOscillator());
      const gain = ctx.createGain();
      let output = gain;
      if (ctx.createBiquadFilter) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass'; filter.frequency.value = 1250; filter.Q.value = 0.4;
        gain.connect(filter); output = filter;
      }
      osc.type = type; osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.8);
      gain.gain.setValueAtTime(volume, at + duration - 0.9);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      osc.connect(gain); output.connect(musicGain);
      osc.start(at); osc.stop(at + duration + 0.05);
    }
    function schedulePluck(freq, at) {
      if (musicNodes.size > 48) return;
      const osc = musicVoice(ctx.createOscillator());
      const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.035, at + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.65);
      osc.connect(gain); gain.connect(musicGain);
      osc.start(at); osc.stop(at + 0.7);
    }
    function scheduleBar(index, at) {
      const chord = MUSIC_CHORDS[index % MUSIC_CHORDS.length];
      const cycle = Math.floor(index / MUSIC_CHORDS.length);
      chord.pad.forEach(freq => schedulePad(freq, at, MUSIC_BAR_SECONDS + 0.25, 0.026, 'triangle'));
      schedulePad(chord.bass, at, MUSIC_BAR_SECONDS, 0.032, 'sine');
      [0, 0.9, 1.8, 2.7].forEach((offset, i) => {
        if ((index + i + cycle) % 5 === 4) return; // respiro esparso, variação leve por ciclo
        schedulePluck(chord.melody[(i + cycle) % chord.melody.length], at + offset);
      });
    }
    function scheduleMusic() {
      if (!musicPlaying || !ctx) return;
      while (nextBarTime < ctx.currentTime + 0.9) {
        scheduleBar(barIndex, nextBarTime);
        nextBarTime += MUSIC_BAR_SECONDS;
        barIndex++;
      }
    }
    function maybeStartMusic() {
      if (!musicShouldPlay() || musicTimer) return false;
      const audio = ensureContext();
      if (!audio) return false;
      if (audio.state !== 'running') {
        try {
          const resumed = audio.resume && audio.resume();
          if (resumed && resumed.then) resumed.then(maybeStartMusic).catch(() => {});
        } catch (e) {}
        return false;
      }
      try {
        musicPlaying = true;
        const t = ctx.currentTime;
        musicGain.gain.cancelScheduledValues(t);
        musicGain.gain.setTargetAtTime(MUSIC_BASE_GAIN, t, 0.45);
        nextBarTime = t + 0.05;
        scheduleMusic();
        const setTimer = env.setInterval || setInterval;
        musicTimer = setTimer(scheduleMusic, 250);
        return true;
      } catch (e) { musicPlaying = false; return false; }
    }
    function stopMusic() {
      const wasPlaying = musicPlaying;
      musicPlaying = false;
      if (musicTimer) {
        const clearTimer = env.clearInterval || clearInterval;
        clearTimer(musicTimer); musicTimer = null;
      }
      if (ctx && musicGain) {
        try {
          const t = ctx.currentTime;
          musicGain.gain.cancelScheduledValues(t);
          musicGain.gain.setTargetAtTime(0.0001, t, 0.18);
        } catch (e) {}
      }
      if (wasPlaying) {
        const stopNodes = () => {
          musicNodes.forEach(node => { try { node.stop(); } catch (e) {} try { node.disconnect(); } catch (e) {} });
          musicNodes.clear();
        };
        const setTimer = env.setTimeout || setTimeout;
        setTimer(stopNodes, 650);
      }
    }
    function setMusicScene(scene) {
      musicScene = scene || 'other';
      if (musicScene === 'kid') maybeStartMusic();
      else stopMusic();
    }
    function startMusic() { musicManualHold = false; gestureSeen = true; return maybeStartMusic(); }
    function pauseMusic() { musicManualHold = true; stopMusic(); }
    function musicState() {
      return { enabled: isMusicEnabled(), playing: musicPlaying, scene: musicScene,
        scheduler: !!musicTimer, voices: musicNodes.size, barIndex };
    }

    function flushPending() {
      if (updatePending && bannerVisible && !updatePlayed && isEnabled() && playNow('update', { force: true })) return;
      if (!pendingPlay) return;
      const pending = pendingPlay; pendingPlay = null;
      if (now() <= pending.expiresAt) playNow(pending.name, { force: pending.force });
    }
    function unlock() {
      const audio = ensureContext(); if (!audio) return;
      if (audio.state === 'running') { flushPending(); maybeStartMusic(); return; }
      try {
        const resumed = audio.resume && audio.resume();
        if (resumed && resumed.then) resumed.then(() => { flushPending(); maybeStartMusic(); }).catch(() => {});
        else { flushPending(); maybeStartMusic(); }
      } catch (e) {}
    }
    function onGesture() { gestureSeen = true; unlock(); }
    function arm(target) {
      const doc = target || env.document;
      if (!doc || !doc.addEventListener || armedTarget === doc) return;
      armedTarget = doc;
      if (doc.addEventListener) doc.addEventListener('visibilitychange', () => {
        if (doc.visibilityState === 'hidden') stopMusic();
        else maybeStartMusic();
      });
      ['pointerdown', 'touchend', 'keydown'].forEach(type => {
        try { doc.addEventListener(type, onGesture, { passive: true }); }
        catch (e) { doc.addEventListener(type, onGesture); }
      });
    }
    function notifyUpdateVisible() {
      bannerVisible = true;
      if (updatePlayed || !isEnabled()) return false;
      if (gestureSeen || (ctx && ctx.state === 'running')) return playNow('update', { force: true });
      updatePending = true; return false;
    }
    function hideUpdate() { bannerVisible = false; updatePending = false; }
    function state() {
      return { enabled: isEnabled(), gestureSeen, bannerVisible, updatePending, updatePlayed,
        contextState: ctx ? ctx.state : (unsupported ? 'unsupported' : 'none'), lastPriority, music: musicState() };
    }
    return { arm, play: playNow, audition: name => playNow(name, { force: true }), isEnabled, setEnabled,
      notifyUpdateVisible, notifyVisible: notifyUpdateVisible, hideUpdate, hide: hideUpdate, state,
      isMusicEnabled, setMusicEnabled, setMusicScene, startMusic, pauseMusic, stopMusic, musicState,
      catalog: CATALOG, _onGesture: onGesture };
  }

  const api = create(g);
  api.create = create; api.CATALOG = CATALOG; api.STORAGE_KEY = STORAGE_KEY; api.MUSIC_STORAGE_KEY = MUSIC_STORAGE_KEY; api.MUSIC_CHORDS = MUSIC_CHORDS;
  g.Sounds = api; g.UpdateAlertSound = api;
})(typeof window !== 'undefined' ? window : globalThis);
