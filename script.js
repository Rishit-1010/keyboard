/* ============================================================
   1. SETTINGS
   ============================================================ */
const FIRST_NOTE = 21;    // MIDI number of A0, the lowest piano key
const LAST_NOTE = 108;    // MIDI number of C8, the highest piano key
const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const MAX_SECONDS = 600;  // longest recording: 10 minutes
const MIN_NOTE = 0.12;    // every note sounds at least this long (seconds)
const MAX_VOICES = 32;    // most notes ringing at once, so fast playing never lags
const MAX_ATTACK = 0.04;  // no sound takes longer than this to be heard (seconds)

// Computer keys, in order from the starting C upwards: [key code, label]
const PC_KEYS = [
  // Bottom two rows: first octave
  ["KeyZ","Z"], ["KeyS","S"], ["KeyX","X"], ["KeyD","D"], ["KeyC","C"], ["KeyV","V"],
  ["KeyG","G"], ["KeyB","B"], ["KeyH","H"], ["KeyN","N"], ["KeyJ","J"], ["KeyM","M"],
  // Top two rows: second octave and a few extra keys
  ["KeyQ","Q"], ["Digit2","2"], ["KeyW","W"], ["Digit3","3"], ["KeyE","E"], ["KeyR","R"],
  ["Digit5","5"], ["KeyT","T"], ["Digit6","6"], ["KeyY","Y"], ["Digit7","7"], ["KeyU","U"],
  ["KeyI","I"], ["Digit9","9"], ["KeyO","O"], ["Digit0","0"], ["KeyP","P"],
  ["BracketLeft","["], ["Equal","="], ["BracketRight","]"]
];

/* ============================================================
   2. PAGE ELEMENTS
   ============================================================ */
const $ = (id) => document.getElementById(id);
const keyboard = $("keyboard");
const scroller = $("scroller");
const minimap = $("minimap");
const viewbox = $("viewbox");

/* ============================================================
   3. APP STATE
   ============================================================ */
let octave = 3;              // computer keys start at C3
const keyEls = {};           // MIDI number -> key element
const holders = {};          // MIDI number -> set of fingers/keys holding it
const voices = {};           // MIDI number -> sound currently playing
const pcDown = {};           // computer key code -> MIDI number it started
const pointers = {};         // pointer id -> MIDI number under that finger
let sustainButton = false;   // Sustain button switched on
let sustainSpace = false;    // Space bar held down

/* ============================================================
   4. BUILD THE 88 KEYS AND THE MINI MAP
   ============================================================ */
function buildKeyboard() {
  let whiteCount = 0;

  // Small shift so black keys sit like on a real piano
  const shift = { 1: -0.1, 3: 0.1, 6: -0.13, 8: 0, 10: 0.13 };

  for (let midi = FIRST_NOTE; midi <= LAST_NOTE; midi++) {
    const step = midi % 12;
    const name = NOTE_NAMES[step] + (Math.floor(midi / 12) - 1);
    const isBlack = NOTE_NAMES[step].includes("♯");

    const key = document.createElement("div");
    key.className = "key " + (isBlack ? "black" : "white");
    key.dataset.midi = midi;
    key.setAttribute("aria-label", name);
    key.innerHTML =
      '<span class="pc"></span>' +
      '<span class="note' + (step === 0 ? " c" : "") + '">' +
      (isBlack ? NOTE_NAMES[step] : name) + "</span>";

    const mini = document.createElement("i");
    mini.className = isBlack ? "b" : "w";

    if (isBlack) {
      const offset = whiteCount + shift[step];
      key.style.left = `calc(var(--white-w) * ${offset} - var(--black-w) / 2)`;
      mini.style.left = ((offset - 0.3) / 52) * 100 + "%";
      mini.style.width = (0.6 / 52) * 100 + "%";
    } else {
      key.style.left = `calc(var(--white-w) * ${whiteCount})`;
      mini.style.left = (whiteCount / 52) * 100 + "%";
      mini.style.width = (1 / 52) * 100 + "%";
      whiteCount++;
    }

    keyboard.appendChild(key);
    minimap.appendChild(mini);
    keyEls[midi] = key;
    holders[midi] = new Set();
  }
}

// MIDI number of the note played by the first computer key (Z)
const baseNote = () => (octave + 1) * 12;

// Writes the computer key letters on the piano keys
function updateLabels() {
  for (const midi in keyEls) {
    const entry = PC_KEYS[midi - baseNote()];
    keyEls[midi].querySelector(".pc").textContent = entry ? entry[1] : "";
  }
  $("rangeText").textContent = `C${octave} – G${octave + 2}`;
  $("octDown").disabled = octave === 1;
  $("octUp").disabled = octave === 5;
}

// Scrolls so the keys mapped to the computer keyboard are in view
function scrollToRange(smooth) {
  const first = keyEls[baseNote()];
  const last = keyEls[baseNote() + PC_KEYS.length - 1];
  const middle = (first.offsetLeft + last.offsetLeft + last.offsetWidth) / 2;
  scroller.scrollTo({
    left: keyboard.offsetLeft + middle - scroller.clientWidth / 2,
    behavior: smooth ? "smooth" : "auto"
  });
}

/* ============================================================
   5. SOUND ENGINE (Web Audio: no sound files needed)
   Route: notes -> bus -> compressor -> limiter -> volume -> speakers
                                                \-> recorder
   ============================================================ */
let audio, bus, compressor, limiter, volumeNode;
let instrument = "Piano";  // the sound chosen in the menu
const waves = {};          // harmonic shapes, built once per instrument

// Rounds off any peak above 0.8, so loud moments never crackle
function softClipCurve() {
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 1024 - 1;  // from -1 to 1
    const level = Math.abs(x);
    curve[i] = level < 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((level - 0.8) / 0.2));
  }
  return curve;
}

function initAudio() {
  if (!audio) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    // Use the device's own sample rate: converting it adds delay
    audio = new AudioCtx({ latencyHint: "interactive" });
    if (audio.sampleRate > 48000) {
      audio.close();
      audio = new AudioCtx({ latencyHint: "interactive", sampleRate: 48000 });  // MP3 limit
    }

    bus = audio.createGain();
    bus.gain.value = 0.55;  // headroom so fast, busy playing does not distort
    compressor = audio.createDynamicsCompressor();  // stops chords distorting
    // Gentle settings, so new notes stay clear while others are still ringing
    compressor.threshold.value = -10;
    compressor.knee.value = 6;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.1;
    limiter = audio.createWaveShaper();
    limiter.curve = softClipCurve();
    volumeNode = audio.createGain();
    volumeNode.gain.value = $("volume").value;

    bus.connect(compressor);
    compressor.connect(limiter);
    limiter.connect(volumeNode);
    volumeNode.connect(audio.destination);
    keepAwake();
    Object.keys(INSTRUMENTS).forEach(getWave);  // prepare every sound now, not on first use
  }
  if (audio.state !== "running") audio.resume();
}

// Some devices (especially with Bluetooth) doze off in silence and then swallow
// or delay the next note. A tone far too quiet to hear keeps them ready.
function keepAwake() {
  const tone = audio.createOscillator();
  const level = audio.createGain();
  tone.frequency.value = 30;
  level.gain.value = 0.0001;
  tone.connect(level).connect(audio.destination);  // not recorded
  tone.start();
}

// Turns a list of harmonic strengths into an oscillator shape
function getWave(name) {
  if (!waves[name]) {
    const list = [0, ...INSTRUMENTS[name].harmonics];
    waves[name] = audio.createPeriodicWave(new Float32Array(list.length), new Float32Array(list));
  }
  return waves[name];
}

function startSound(midi) {
  initAudio();
  stopSound(midi, 0.02, 0);  // restart cleanly if it is still ringing
  makeRoom();

  const tone = INSTRUMENTS[instrument];
  const now = audio.currentTime;
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  const peak = tone.volume;
  const attack = Math.min(tone.attack, MAX_ATTACK);

  // Loudness over time
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(peak, now + attack);

  let length;
  if (tone.ring) {
    // Struck or plucked: fades by itself, low notes ring longer
    length = Math.max(0.15, (9 - (midi - FIRST_NOTE) / 11) * tone.ring);
    gain.gain.exponentialRampToValueAtTime(peak * 0.4, now + Math.min(0.25, length / 3));
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);
  } else {
    // Blown or bowed: stays while the key is held (30 seconds at most)
    length = 30;
    gain.gain.setTargetAtTime(peak * tone.hold, now + attack, 0.15);
    gain.gain.setTargetAtTime(0, now + length - 0.5, 0.1);
  }

  // Filter: shapes how sharp the sound is
  const filter = audio.createBiquadFilter();
  filter.type = "lowpass";
  const bright = Math.min(freq * tone.bright, 12000);
  const dull = Math.min(freq * tone.dull, 10000);
  if (tone.swell) {
    // Brass opens up as the note begins
    filter.frequency.setValueAtTime(Math.min(freq * 1.5, 8000), now);
    filter.frequency.linearRampToValueAtTime(bright, now + attack * 2);
    filter.frequency.linearRampToValueAtTime(dull, now + 1);
  } else {
    filter.frequency.setValueAtTime(bright, now);
    filter.frequency.exponentialRampToValueAtTime(dull, now + 1);
  }

  // The damper silences the note when the key is let go
  const damper = audio.createGain();
  filter.connect(gain).connect(damper).connect(bus);

  // One oscillator, or two slightly apart for a wider sound
  const oscs = (tone.detune ? [-tone.detune / 2, tone.detune / 2] : [0]).map((cents) => {
    const osc = audio.createOscillator();
    osc.setPeriodicWave(getWave(instrument));
    osc.frequency.value = freq;
    osc.detune.value = cents;
    osc.connect(filter);
    return osc;
  });

  // Vibrato: a slow second oscillator that bends the pitch
  if (tone.vibrato) {
    const [speed, depth] = tone.vibrato;
    const lfo = audio.createOscillator();
    const amount = audio.createGain();
    lfo.frequency.value = speed;
    amount.gain.value = depth;
    lfo.connect(amount);
    oscs.forEach((osc) => amount.connect(osc.detune));
    oscs.push(lfo);  // starts and stops with the others
  }

  oscs[0].onended = () => damper.disconnect();  // tidy up finished notes
  oscs.forEach((osc) => {
    osc.start(now);
    osc.stop(now + length);
  });

  voices[midi] = {
    oscs, damper, start: now,
    release: tone.release,
    shortest: MIN_NOTE
  };
}

// "shortest" stops a very quick tap from being cut off before it is heard
function stopSound(midi, release, shortest) {
  const voice = voices[midi];
  if (!voice) return;
  if (release === undefined) release = voice.release;
  if (shortest === undefined) shortest = voice.shortest;
  const when = Math.max(audio.currentTime, voice.start + shortest);

  voice.damper.gain.setValueAtTime(1, when);
  voice.damper.gain.setTargetAtTime(0, when, release / 4);  // fade without clicks
  voice.oscs.forEach((osc) => osc.stop(when + release * 2));
  delete voices[midi];
}

// Too many notes ringing: fade out the oldest, preferring ones not held down
function makeRoom() {
  const ringing = Object.keys(voices);
  if (ringing.length < MAX_VOICES) return;
  const free = ringing.filter((midi) => holders[midi].size === 0);
  const list = free.length ? free : ringing;
  const oldest = list.reduce((a, b) => (voices[a].start <= voices[b].start ? a : b));
  stopSound(oldest, 0.05, 0);
}

/* ============================================================
   6. PRESSING AND RELEASING NOTES
   "source" says who is holding the note (a finger or a key)
   ============================================================ */
const isSustaining = () => sustainButton || sustainSpace;

function press(midi, source) {
  if (!keyEls[midi] || holders[midi].has(source)) return;
  holders[midi].add(source);
  keyEls[midi].classList.add("active");
  startSound(midi);
}

function release(midi, source) {
  if (!keyEls[midi] || !holders[midi].delete(source)) return;
  if (holders[midi].size > 0) return;  // still held by something else
  keyEls[midi].classList.remove("active");
  if (!isSustaining()) stopSound(midi);
}

// When sustain ends, silence every note that is no longer held
function sustainChanged() {
  $("sustainBtn").setAttribute("aria-pressed", isSustaining());
  if (isSustaining()) return;
  for (const midi in voices) {
    if (holders[midi].size === 0) stopSound(midi);
  }
}

// Releases everything (used when the window loses focus)
function releaseAll() {
  for (const midi in holders) {
    holders[midi].clear();
    keyEls[midi].classList.remove("active");
  }
  for (const code in pcDown) delete pcDown[code];
  for (const id in pointers) delete pointers[id];
  sustainSpace = false;
  sustainChanged();
  for (const midi in voices) if (!sustainButton) stopSound(midi);
}

/* ============================================================
   7. MOUSE AND TOUCH
   ============================================================ */
function noteAt(x, y) {
  const el = document.elementFromPoint(x, y);
  const key = el && el.closest(".key");
  return key ? Number(key.dataset.midi) : null;
}

// Moves one finger (or the mouse) to a point, changing notes if needed
function movePointer(id, x, y) {
  const pointer = pointers[id];
  const midi = noteAt(x, y);
  pointer.x = x;
  pointer.y = y;
  if (midi === pointer.midi) return;
  if (pointer.midi !== null) release(pointer.midi, "p" + id);
  if (midi !== null) press(midi, "p" + id);
  pointer.midi = midi;
}

keyboard.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  pointers[event.pointerId] = { midi: null, x: 0, y: 0 };
  movePointer(event.pointerId, event.clientX, event.clientY);
});

// Sliding across keys plays each one (glissando).
// A fast swipe jumps far between two events, so we also check the points between.
window.addEventListener("pointermove", (event) => {
  const id = event.pointerId;
  if (!(id in pointers)) return;
  const { x, y } = pointers[id];
  const dx = event.clientX - x;
  const dy = event.clientY - y;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8));  // one check every 8px
  for (let i = 1; i <= steps; i++) {
    movePointer(id, x + (dx * i) / steps, y + (dy * i) / steps);
  }
});

function pointerEnd(event) {
  const id = event.pointerId;
  if (!(id in pointers)) return;
  if (pointers[id].midi !== null) release(pointers[id].midi, "p" + id);
  delete pointers[id];
}
window.addEventListener("pointerup", pointerEnd);
window.addEventListener("pointercancel", pointerEnd);
keyboard.addEventListener("contextmenu", (event) => event.preventDefault());

// Wake the sound engine at the very first touch, click or key press,
// so no later note has to wait for it
["pointerdown", "pointerup", "touchend", "keydown"].forEach((type) =>
  document.addEventListener(type, initAudio, true)
);

/* ============================================================
   8. COMPUTER KEYBOARD
   ============================================================ */
window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;  // keep browser shortcuts

  if (event.code === "Space") {
    event.preventDefault();
    sustainSpace = true;
    sustainChanged();
    return;
  }
  if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
    event.preventDefault();
    changeOctave(event.code === "ArrowLeft" ? -1 : 1);
    return;
  }

  const index = PC_KEYS.findIndex(([code]) => code === event.code);
  if (index === -1) return;
  event.preventDefault();
  if (event.repeat) return;
  pcDown[event.code] = baseNote() + index;
  press(pcDown[event.code], event.code);
});

window.addEventListener("keyup", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    sustainSpace = false;
    sustainChanged();
  }
  if (event.code in pcDown) {
    release(pcDown[event.code], event.code);
    delete pcDown[event.code];
  }
});

window.addEventListener("blur", releaseAll);

/* ============================================================
   9. TOOLBAR: octave, sustain, volume, theme
   ============================================================ */
function changeOctave(direction) {
  octave = Math.min(5, Math.max(1, octave + direction));
  updateLabels();
  scrollToRange(true);
}

$("octDown").addEventListener("click", () => changeOctave(-1));
$("octUp").addEventListener("click", () => changeOctave(1));

$("sustainBtn").addEventListener("click", () => {
  sustainButton = !sustainButton;
  sustainChanged();
});

// Sound menu: filled from instruments.js in A to Z order
const soundMenu = $("sound");
Object.keys(INSTRUMENTS)
  .sort((a, b) => a.localeCompare(b))
  .forEach((name) => soundMenu.add(new Option(name, name)));
soundMenu.value = instrument;

soundMenu.addEventListener("change", () => {
  instrument = soundMenu.value;
  releaseAll();
  soundMenu.blur();  // so the computer keys play notes again
});

$("volume").addEventListener("input", (event) => {
  if (volumeNode) volumeNode.gain.value = event.target.value;
});

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("themeBtn").textContent = theme === "dark" ? "Light mode" : "Dark mode";
  try { localStorage.setItem("theme", theme); } catch (e) { /* storage blocked */ }
}

$("themeBtn").addEventListener("click", () => {
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});

// Remember the last theme, otherwise follow the device setting
let savedTheme = null;
try { savedTheme = localStorage.getItem("theme"); } catch (e) { /* storage blocked */ }
setTheme(savedTheme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

/* ============================================================
   10. MINI MAP
   ============================================================ */
function updateViewbox() {
  const total = scroller.scrollWidth;
  viewbox.style.left = (scroller.scrollLeft / total) * 100 + "%";
  viewbox.style.width = (scroller.clientWidth / total) * 100 + "%";
}

function jumpTo(event) {
  const box = minimap.getBoundingClientRect();
  const ratio = (event.clientX - box.left) / box.width;
  scroller.scrollLeft = ratio * scroller.scrollWidth - scroller.clientWidth / 2;
}

minimap.addEventListener("pointerdown", (event) => {
  minimap.setPointerCapture(event.pointerId);
  jumpTo(event);
});
minimap.addEventListener("pointermove", (event) => {
  if (minimap.hasPointerCapture(event.pointerId)) jumpTo(event);
});
scroller.addEventListener("scroll", updateViewbox);
window.addEventListener("resize", updateViewbox);

/* ============================================================
   11. RECORDING
   A small "worklet" copies the raw sound while you play.
   ============================================================ */
const WORKLET_CODE = `
  class Recorder extends AudioWorkletProcessor {
    constructor() {
      super();
      this.on = true;
      this.port.onmessage = () => { this.on = false; this.port.postMessage("done"); };
    }
    process(inputs) {
      const channel = inputs[0][0];
      if (this.on && channel) this.port.postMessage(channel.slice(0));
      return this.on;
    }
  }
  registerProcessor("recorder", Recorder);
`;

let recorder = null;     // the active worklet node
let chunks = [];         // recorded pieces of sound
let timerId = null;
let startTime = 0;
let moduleLoaded = false;
let busy = false;        // ignores double clicks while starting
let recording = null;    // finished recording (Float32Array)
let previewUrl = null;

const formatTime = (s) =>
  String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(Math.floor(s % 60)).padStart(2, "0");

async function startRecording() {
  initAudio();
  if (!moduleLoaded) {
    // A data: link works even when index.html is opened straight from a folder
    await audio.audioWorklet.addModule(
      "data:text/javascript," + encodeURIComponent(WORKLET_CODE)
    );
    moduleLoaded = true;
  }

  chunks = [];
  recorder = new AudioWorkletNode(audio, "recorder");
  recorder.port.onmessage = (event) => {
    if (event.data === "done") finishRecording();
    else chunks.push(event.data);
  };
  limiter.connect(recorder);
  recorder.connect(audio.destination);  // keeps it running (it outputs silence)

  startTime = Date.now();
  timerId = setInterval(() => {
    const seconds = (Date.now() - startTime) / 1000;
    $("timer").textContent = formatTime(seconds);
    if (seconds >= MAX_SECONDS) stopRecording();
  }, 200);

  $("recordBtn").classList.add("on");
  $("recordText").textContent = "Stop";
  $("result").hidden = true;
}

function stopRecording() {
  clearInterval(timerId);
  recorder.port.postMessage("stop");  // worklet answers "done"
}

function finishRecording() {
  limiter.disconnect(recorder);
  recorder.disconnect();
  recorder = null;
  $("recordBtn").classList.remove("on");
  $("recordText").textContent = "Record";

  // Join all the pieces into one long list of samples
  recording = new Float32Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let position = 0;
  for (const chunk of chunks) {
    recording.set(chunk, position);
    position += chunk.length;
  }

  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(makeWav(recording, audio.sampleRate));
  $("player").src = previewUrl;
  $("status").textContent =
    "Recording ready (" + formatTime(Math.ceil(recording.length / audio.sampleRate)) + ")";
  $("result").hidden = false;
}

$("recordBtn").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  try {
    if (recorder) stopRecording();
    else await startRecording();
  } catch (error) {
    console.error(error);
    $("status").textContent = "Recording is not supported in this browser.";
    $("result").hidden = false;
  }
  busy = false;
});

// So that Space means "sustain" and does not click the last button again
document.querySelectorAll("button").forEach((button) =>
  button.addEventListener("click", () => button.blur())
);

/* ============================================================
   12. SAVING AS WAV AND MP3
   ============================================================ */
// Converts sound from the -1..1 range to 16-bit numbers
function toInt16(samples) {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? s * 32768 : s * 32767;
  }
  return out;
}

// A WAV file is a 44-byte header followed by the samples
function makeWav(samples, rate) {
  const data = toInt16(samples);
  const view = new DataView(new ArrayBuffer(44));
  const text = (at, str) => [...str].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));

  text(0, "RIFF");
  view.setUint32(4, 36 + data.byteLength, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);        // size of this section
  view.setUint16(20, 1, true);         // uncompressed audio
  view.setUint16(22, 1, true);         // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);  // bytes per second
  view.setUint16(32, 2, true);         // bytes per sample
  view.setUint16(34, 16, true);        // bits per sample
  text(36, "data");
  view.setUint32(40, data.byteLength, true);

  return new Blob([view, data], { type: "audio/wav" });
}

function makeMp3(samples, rate) {
  const encoder = new lamejs.Mp3Encoder(1, rate, 192);  // mono, 192 kbps
  const data = toInt16(samples);
  const parts = [];
  for (let i = 0; i < data.length; i += 1152) {
    const part = encoder.encodeBuffer(data.subarray(i, i + 1152));
    if (part.length) parts.push(part);
  }
  parts.push(encoder.flush());
  return new Blob(parts, { type: "audio/mpeg" });
}

function download(blob, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

$("wavBtn").addEventListener("click", () => {
  download(makeWav(recording, audio.sampleRate), "my-recording.wav");
});

$("mp3Btn").addEventListener("click", () => {
  if (!window.lamejs) {
    $("status").textContent = "MP3 needs an internet connection. Reload and try again, or use WAV.";
    return;
  }
  $("status").textContent = "Making your MP3…";
  // Short delay so the message appears before the heavy work starts
  setTimeout(() => {
    download(makeMp3(recording, audio.sampleRate), "my-recording.mp3");
    $("status").textContent = "MP3 downloaded.";
  }, 50);
});

/* ============================================================
   13. START THE APP
   ============================================================ */
initAudio();  // build the sound engine before the first note
buildKeyboard();
updateLabels();
scrollToRange(false);
updateViewbox();
