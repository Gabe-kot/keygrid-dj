const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let audioContext;
let masterGain;
let sessionSeconds = 0;
const deckState = {
  A: { playing: false, progress: 84, elapsed: 84, duration: 240 },
  B: { playing: false, progress: 48, elapsed: 48, duration: 240 }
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
    masterGain.gain.value = 0.055;
    masterGain.connect(audioContext.destination);
  }
  if (audioContext.state === "suspended") audioContext.resume();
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
  gain.connect(masterGain);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.2);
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
  state.playing = !state.playing;
  document.getElementById(`platter${deck}`).classList.toggle("spinning", state.playing);
  document.getElementById(`play${deck}`).classList.toggle("paused", state.playing);
  document.querySelector(`.deck-${deck.toLowerCase()} .cue-light`).classList.toggle("on", state.playing);
  ensureAudio();
}

function triggerPad(button) {
  button.classList.add("active");
  const deck = button.dataset.deck;
  playTone(deck, Number(button.dataset.pad));
  window.setTimeout(() => button.classList.remove("active"), 160);
}

["A", "B"].forEach(deck => {
  document.getElementById(`play${deck}`).addEventListener("click", () => togglePlay(deck));
  document.getElementById(`cue${deck}`).addEventListener("click", () => {
    deckState[deck].elapsed = 0;
    updateDeck(deck);
  });
  document.getElementById(`prev${deck}`).addEventListener("click", () => {
    deckState[deck].elapsed = Math.max(0, deckState[deck].elapsed - 8);
    updateDeck(deck);
  });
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
xfader.addEventListener("pointerdown", event => {
  xfader.setPointerCapture(event.pointerId);
  const track = xfader.parentElement.getBoundingClientRect();
  const move = moveEvent => {
    xfaderValue = Math.max(0, Math.min(100, ((moveEvent.clientX - track.left) / track.width) * 100));
    xfader.style.setProperty("--xfader", `${xfaderValue}%`);
  };
  xfader.addEventListener("pointermove", move);
  xfader.addEventListener("pointerup", () => xfader.removeEventListener("pointermove", move), { once:true });
});

window.setInterval(() => {
  ["A", "B"].forEach(deck => {
    if (deckState[deck].playing) {
      deckState[deck].elapsed = (deckState[deck].elapsed + 1) % deckState[deck].duration;
      updateDeck(deck);
    }
    pulseMeter(deck);
  });
  sessionSeconds++;
  $("#sessionTime").textContent = formatSession(sessionSeconds);
}, 1000);

updateDeck("A");
updateDeck("B");
