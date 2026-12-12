const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let audioContext;
let masterGain;
const channelGains = {};
const mixerState = { master: 0.72, crossfader: 0.5 };
let sessionSeconds = 0;
const musicLibrary = [
  { title: "Midnight Motion", artist: "Glass Houses", src: "assets/midnight-motion.wav", bpm: 128, key: "AM", duration: 48 },
  { title: "Neon Skyline", artist: "Mira Lane", src: "assets/neon-skyline.wav", bpm: 124, key: "F♯M", duration: 48 },
  { title: "Chrome Pulse", artist: "Night Circuit", src: "assets/chrome-pulse.wav", bpm: 132, key: "CM", duration: 48 }
];
const deckState = {
  A: { playing: false, progress: 84, elapsed: 84, duration: 48, gain: 0.68, step: 0, timer: null, trackIndex: 0, audio: null, mediaSource: null },
  B: { playing: false, progress: 48, elapsed: 48, duration: 48, gain: 0.62, step: 0, timer: null, trackIndex: 1, audio: null, mediaSource: null }
};

function createWaveform(id) {
  const el = document.getElementById(id);
  const bars = 64;
  let seed = id === "waveformA" ? 17 : 41;
  for (let i = 0; i < bars; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    const height = 8 + (seed / 233280) * 34;
    const bar = document.createElement("div");
    bar.className = "wave-bar";
    bar.style.height = `${height}px`;
    el.appendChild(bar);
  }
}

createWaveform("waveformA");
createWaveform("waveformB");

function ensureAudio() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioContext.createGain();
    masterGain.connect(audioContext.destination);
    ["A", "B"].forEach(deck => {
      channelGains[deck] = audioContext.createGain();
      channelGains[deck].connect(masterGain);
    });
    updateMixerLevels();
  }
  if (audioContext.state === "suspended") audioContext.resume();
}

function loadTrack(deck, trackIndex) {
  const state = deckState[deck];
  window.clearTimeout(state.timer);
  state.audio?.pause();
  state.playing = false;
  const track = musicLibrary[trackIndex];
  state.trackIndex = trackIndex;
  state.elapsed = 0;
  state.duration = track.duration;
  state.rotation = 0;

  const audio = new Audio(track.src);
  audio.loop = true;
  audio.preload = "auto";
  state.audio = audio;
  state.mediaSource = null;
  audio.addEventListener("loadedmetadata", () => {
    if (state.audio === audio && Number.isFinite(audio.duration)) {
      state.duration = audio.duration;
      updateDeck(deck);
    }
  }, { once: true });

  document.getElementById(`track${deck}Name`).textContent = track.title;
  document.getElementById(`track${deck}Artist`).textContent = track.artist;
  document.getElementById(`bpm${deck}`).textContent = `${track.bpm.toFixed(1)}`;
  document.querySelector(`.deck-${deck.toLowerCase()} .track-key`).textContent = track.key;
  $("#audioStatus").textContent = "AUDIO ENGINE READY";
  $("#audioStatus").classList.remove("error");
  syncDeckControls(deck);
  updateDeck(deck);
}

function connectTrackAudio(deck) {
  const state = deckState[deck];
  if (!state.mediaSource) {
    state.mediaSource = audioContext.createMediaElementSource(state.audio);
    state.mediaSource.connect(channelGains[deck]);
  }
}

function syncDeckControls(deck) {
  const state = deckState[deck];
  document.getElementById(`platter${deck}`).classList.toggle("spinning", state.playing);
  document.getElementById(`play${deck}`).classList.toggle("paused", state.playing);
  document.querySelector(`.deck-${deck.toLowerCase()} .cue-light`).classList.toggle("on", state.playing);
}

function showPlaybackError(error) {
  console.error("Track playback failed:", error);
  const status = $("#audioStatus");
  status.textContent = "TRACK PLAYBACK FAILED";
  status.classList.add("error");
}

function updateMixerLevels() {
  if (!audioContext) return;
  const crossfadeA = Math.cos(mixerState.crossfader * Math.PI / 2);
  const crossfadeB = Math.sin(mixerState.crossfader * Math.PI / 2);
  masterGain.gain.setTargetAtTime(mixerState.master, audioContext.currentTime, 0.025);
  channelGains.A.gain.setTargetAtTime(deckState.A.gain * crossfadeA, audioContext.currentTime, 0.025);
  channelGains.B.gain.setTargetAtTime(deckState.B.gain * crossfadeB, audioContext.currentTime, 0.025);
}

function playTone(deck, padIndex = 0) {
  ensureAudio();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const filter = audioContext.createBiquadFilter();
  const base = deck === "A" ? 55 : 48;
  const frequencies = [55, 65.41, 73.42, 82.41, 98, 110, 130.81, 146.83];
  oscillator.type = padIndex % 3 === 0 ? "square" : padIndex % 3 === 1 ? "sawtooth" : "triangle";
  oscillator.frequency.value = frequencies[padIndex % frequencies.length] || base;
  filter.type = "lowpass";
  filter.frequency.value = 900 + padIndex * 260;
  gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.16, audioContext.currentTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.18);
  oscillator.connect(filter);
  filter.connect(gain);
  gain.connect(channelGains[deck]);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.2);
}

function playKick(deck, time) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(135, time);
  oscillator.frequency.exponentialRampToValueAtTime(48, time + 0.12);
  gain.gain.setValueAtTime(0.85, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
  oscillator.connect(gain);
  gain.connect(channelGains[deck]);
  oscillator.start(time);
  oscillator.stop(time + 0.25);
}

function playNoise(deck, time, duration, level, frequency, type) {
  const buffer = audioContext.createBuffer(1, Math.ceil(audioContext.sampleRate * duration), audioContext.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  source.buffer = buffer;
  filter.type = type;
  filter.frequency.value = frequency;
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(channelGains[deck]);
  source.start(time);
  source.stop(time + duration);
}

function playBass(deck, time, step) {
  const notesA = [55, 55, 65.41, 55, 73.42, 65.41, 55, 82.41];
  const notesB = [49, 49, 58.27, 49, 65.41, 58.27, 49, 73.42];
  const oscillator = audioContext.createOscillator();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  oscillator.type = "triangle";
  oscillator.frequency.value = (deck === "A" ? notesA : notesB)[step];
  filter.type = "lowpass";
  filter.frequency.value = 360;
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.exponentialRampToValueAtTime(0.14, time + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
  oscillator.connect(filter);
  filter.connect(gain);
  gain.connect(channelGains[deck]);
  oscillator.start(time);
  oscillator.stop(time + 0.21);
}

function playScratchSound(deck, delta) {
  ensureAudio();
  const now = audioContext.currentTime;
  const speed = Math.min(20, Math.max(0.8, Math.abs(delta) * 2));
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const filter = audioContext.createBiquadFilter();
  oscillator.type = "sawtooth";
  oscillator.frequency.setValueAtTime(delta >= 0 ? 180 + speed * 18 : 140 + speed * 12, now);
  oscillator.frequency.exponentialRampToValueAtTime(delta >= 0 ? 420 + speed * 25 : 55 + speed * 8, now + 0.055);
  filter.type = "bandpass";
  filter.frequency.value = 600 + speed * 80;
  filter.Q.value = 1.8;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.13, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
  oscillator.connect(filter);
  filter.connect(gain);
  gain.connect(channelGains[deck]);
  oscillator.start(now);
  oscillator.stop(now + 0.065);
}

function startDeckLoop(deck) {
  const state = deckState[deck];
  const bpm = Number(document.getElementById(`bpm${deck}`).textContent);
  const stepDuration = 60000 / bpm / 2;
  const tick = () => {
    if (!state.playing) return;
    const time = audioContext.currentTime + 0.015;
    if (state.scratching) {
      state.timer = window.setTimeout(tick, stepDuration);
      return;
    }
    const step = state.step % 8;
    if (step === 0 || step === 4) playKick(deck, time);
    if (step === 2 || step === 6) playNoise(deck, time, 0.14, 0.2, 1800, "lowpass");
    playNoise(deck, time, 0.045, step % 2 === 0 ? 0.085 : 0.045, 7600, "highpass");
    if (step % 2 === 0) playBass(deck, time, step);
    state.step++;
    state.timer = window.setTimeout(tick, stepDuration);
  };
  tick();
}

function pulseMeter(deck) {
  const meter = document.getElementById(`meter${deck}`);
  const value = 30 + Math.random() * 58;
  meter.style.setProperty("--level", `${value}%`);
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatSession(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map(v => String(v).padStart(2, "0")).join(":");
}

function updateDeck(deck) {
  const state = deckState[deck];
  const progress = (state.elapsed / state.duration) * 100;
  document.getElementById(`time${deck}`).textContent = formatTime(state.elapsed);
  document.getElementById(`remaining${deck}`).textContent = `-${formatTime(state.duration - state.elapsed)}`;
  document.getElementById(`progress${deck}`).style.width = `${progress}%`;
  const waveform = document.getElementById(`waveform${deck}`);
  [...waveform.children].forEach((bar, i) => {
    bar.classList.toggle("live", i / waveform.children.length * 100 <= progress);
  });
}

function togglePlay(deck) {
  const state = deckState[deck];
  if (state.playing) {
    state.playing = false;
    window.clearTimeout(state.timer);
    state.audio?.pause();
    syncDeckControls(deck);
    return;
  }

  if (!state.audio) loadTrack(deck, state.trackIndex);
  ensureAudio();
  state.audio.playbackRate = 1;
  audioContext.resume().then(() => {
    connectTrackAudio(deck);
    return state.audio.play();
  }).then(() => {
    state.playing = true;
    syncDeckControls(deck);
    $("#audioStatus").textContent = "AUDIO ENGINE READY";
    $("#audioStatus").classList.remove("error");
  }).catch(error => {
    state.playing = false;
    syncDeckControls(deck);
    showPlaybackError(error);
  });
}

function triggerPad(button) {
  button.classList.add("active");
  const deck = button.dataset.deck;
  playTone(deck, Number(button.dataset.pad));
  window.setTimeout(() => button.classList.remove("active"), 160);
}

function enablePlatterScratch(deck) {
  const platter = document.getElementById(`platter${deck}`);
  const state = deckState[deck];
  let previousAngle = null;

  const angleAt = event => {
    const rect = platter.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    return Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180 / Math.PI;
  };

  const normalizeDelta = delta => {
    if (delta > 180) return delta - 360;
    if (delta < -180) return delta + 360;
    return delta;
  };

  platter.addEventListener("pointerdown", event => {
    event.preventDefault();
    platter.setPointerCapture(event.pointerId);
    platter.classList.add("scratching");
    platter.classList.remove("spinning");
    state.scratching = true;
    ensureAudio();
    previousAngle = angleAt(event);
  });

  platter.addEventListener("pointermove", event => {
    if (previousAngle === null) return;
    const angle = angleAt(event);
    const delta = normalizeDelta(angle - previousAngle);
    previousAngle = angle;
    state.rotation = (state.rotation || 0) + delta;
    platter.style.transform = `rotate(${state.rotation}deg)`;

    const secondsMoved = delta / 360 * state.duration;
    state.elapsed = Math.max(0, Math.min(state.duration, state.elapsed + secondsMoved));
    if (state.audio) {
      state.audio.currentTime = state.elapsed;
      state.audio.playbackRate = Math.max(0.35, Math.min(2.5, 1 + delta / 12));
      if (state.playing && state.audio.paused) state.audio.play().catch(() => {});
    }
    updateDeck(deck);
    playScratchSound(deck, delta);
  });

  const stopScratching = event => {
    if (previousAngle === null) return;
    if (platter.hasPointerCapture(event.pointerId)) platter.releasePointerCapture(event.pointerId);
    previousAngle = null;
    platter.classList.remove("scratching");
    state.scratching = false;
    if (state.audio) {
      state.audio.playbackRate = 1;
      if (state.playing) state.audio.play().catch(() => {});
    }
    platter.style.transform = "";
    if (state.playing) platter.classList.add("spinning");
  };

  platter.addEventListener("pointerup", stopScratching);
  platter.addEventListener("pointercancel", stopScratching);
}

["A", "B"].forEach(deck => {
  document.getElementById(`play${deck}`).addEventListener("click", () => togglePlay(deck));
  document.getElementById(`cue${deck}`).addEventListener("click", () => {
    deckState[deck].elapsed = 0;
    if (deckState[deck].audio) deckState[deck].audio.currentTime = 0;
    updateDeck(deck);
  });
  document.getElementById(`prev${deck}`).addEventListener("click", () => {
    deckState[deck].elapsed = Math.max(0, deckState[deck].elapsed - 8);
    if (deckState[deck].audio) deckState[deck].audio.currentTime = deckState[deck].elapsed;
    updateDeck(deck);
  });
  enablePlatterScratch(deck);
});

$$(".pads button").forEach(button => button.addEventListener("pointerdown", () => triggerPad(button)));

window.addEventListener("keydown", event => {
  if (event.repeat) return;
  const key = event.key.toLowerCase();
  if (key === " ") {
    event.preventDefault();
    togglePlay(deckState.A.playing ? "A" : "B");
  }
  const padKeys = ["q","w","e","r","a","s","d","f","u","i","o","p","j","k","l",";"];
  const index = padKeys.indexOf(key);
  if (index >= 0) triggerPad($$(`.pads button`)[index]);
  if (key === "1") togglePlay("A");
  if (key === "2") togglePlay("B");
});

$$(".eq-knob").forEach(knob => {
  knob.addEventListener("click", () => {
    knob.animate([{ transform:`rotate(${knob.style.getPropertyValue("--angle")}) scale(1)` },{ transform:"rotate(0deg) scale(.92)" },{ transform:`rotate(${knob.style.getPropertyValue("--angle")}) scale(1)` }], { duration:220 });
  });
});

let xfaderValue = 50;
const xfader = document.getElementById("xfader");
const masterVolume = document.getElementById("masterVolume");
masterVolume.addEventListener("input", () => {
  mixerState.master = Number(masterVolume.value) / 100;
  document.getElementById("masterVolumeValue").textContent = `${masterVolume.value}%`;
  updateMixerLevels();
});

["A", "B"].forEach(deck => {
  const gainControl = document.getElementById(`gain${deck}`);
  const gainFill = document.getElementById(`gainFill${deck}`);
  gainControl.addEventListener("input", () => {
    deckState[deck].gain = Number(gainControl.value) / 100;
    gainFill.style.setProperty("--gain", `${gainControl.value}%`);
    updateMixerLevels();
  });
  gainFill.style.setProperty("--gain", `${gainControl.value}%`);
});

xfader.addEventListener("pointerdown", event => {
  xfader.setPointerCapture(event.pointerId);
  const track = xfader.parentElement.getBoundingClientRect();
  const move = moveEvent => {
    xfaderValue = Math.max(0, Math.min(100, ((moveEvent.clientX - track.left) / track.width) * 100));
    xfader.style.setProperty("--xfader", `${xfaderValue}%`);
    mixerState.crossfader = xfaderValue / 100;
    updateMixerLevels();
  };
  xfader.addEventListener("pointermove", move);
  xfader.addEventListener("pointerup", () => xfader.removeEventListener("pointermove", move), { once:true });
});

window.setInterval(() => {
  ["A", "B"].forEach(deck => {
    if (deckState[deck].playing) {
      if (deckState[deck].audio) {
        deckState[deck].elapsed = deckState[deck].audio.currentTime % deckState[deck].duration;
      } else {
        deckState[deck].elapsed = (deckState[deck].elapsed + 1) % deckState[deck].duration;
      }
      updateDeck(deck);
    }
    pulseMeter(deck);
  });
  sessionSeconds++;
  $("#sessionTime").textContent = formatSession(sessionSeconds);
}, 1000);

updateDeck("A");
updateDeck("B");

$("#libraryToggle").addEventListener("click", () => {
  const panel = $("#libraryPanel");
  panel.classList.toggle("open");
  panel.setAttribute("aria-hidden", panel.classList.contains("open") ? "false" : "true");
});

$("#libraryClose").addEventListener("click", () => {
  $("#libraryPanel").classList.remove("open");
  $("#libraryPanel").setAttribute("aria-hidden", "true");
});

$$(".load-track").forEach(button => {
  button.addEventListener("click", () => {
    const deck = button.dataset.deck;
    const trackIndex = Number(button.dataset.track);
    loadTrack(deck, trackIndex);
    $$(".load-track").forEach(loader => {
      if (loader.dataset.deck === deck) loader.classList.remove("loaded");
    });
    button.classList.add("loaded");
  });
});

loadTrack("A", 0);
loadTrack("B", 1);
