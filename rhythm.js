/* ============================================================
   RHYTHM ENGINE: drums, accompaniment and metronome
   Uses these from script.js: audio, bus, volumeNode, initAudio,
   keyEls and $.   Pattern data lives in rhythms.js.

   Everything is scheduled a little ahead of time (see LOOKAHEAD),
   so the beat stays steady even when the page is busy.
   ============================================================ */

const LOOKAHEAD = 0.15;   // seconds of sound scheduled in advance
const TICK_MS = 25;       // how often the scheduler wakes up
const MIN_BPM = 40;
const MAX_BPM = 240;

let bpm = 100;            // tempo, shared by rhythm, metronome and count-in
let timeSig = "4/4";      // chosen time signature
let selecting = false;    // true after pressing Select, until a key is pressed

// Time signatures. "beats" = clicks per bar. "groups" = how the beats are
// grouped: the first beat of each group gets a stronger click.
// With /4 a beat is a quarter note, with /8 it is an eighth note.
const TIME_SIGNATURES = {
  "2/4":  { beats: 2,  groups: [2] },
  "3/4":  { beats: 3,  groups: [3] },
  "4/4":  { beats: 4,  groups: [4] },
  "5/4":  { beats: 5,  groups: [3, 2] },
  "6/8":  { beats: 6,  groups: [3, 3] },
  "7/8":  { beats: 7,  groups: [2, 2, 3] },
  "9/8":  { beats: 9,  groups: [3, 3, 3] },
  "12/8": { beats: 12, groups: [3, 3, 3, 3] }
};

/* ============================================================
   1. WHICH KEY CHOOSES WHAT
   After Select: white keys C3 to G5 pick a rhythm,
   black keys C#3 to F#5 pick an accompaniment.
   ============================================================ */
const SELECT_FIRST = 48;   // C3
const SELECT_LAST = 79;    // G5
const selectMap = {};      // MIDI number -> { name, pattern, acc }

(function mapSelectKeys() {
  let white = 0;
  let black = 0;
  for (let midi = SELECT_FIRST; midi <= SELECT_LAST; midi++) {
    const el = keyEls[midi];
    if (el.classList.contains("black")) {
      const acc = ACCOMPANIMENTS[black++];
      selectMap[midi] = { name: acc.name, pattern: acc.pattern, acc };
    } else {
      const rhythm = RHYTHMS[white++];
      selectMap[midi] = { name: rhythm.name, pattern: rhythm, acc: null };
    }
    // Rhythm name written along the key (shown only while selecting)
    const label = document.createElement("span");
    label.className = "rhy";
    label.textContent = selectMap[midi].name;
    el.appendChild(label);
    el.classList.add("sel");
  }
})();

// A black key hides part of the white keys beside it. Each white key's name is
// centred in the part that stays visible. (Runs again when the key size changes.)
function placeRhythmLabels() {
  for (const name in selectMap) {
    const midi = Number(name);   // object keys are text: make it a number before adding 1
    const key = keyEls[midi];
    if (key.classList.contains("black")) continue;
    const below = keyEls[midi - 1];
    const above = keyEls[midi + 1];
    let from = key.offsetLeft;
    let to = from + key.offsetWidth;
    if (below && below.classList.contains("black")) from = Math.max(from, below.offsetLeft + below.offsetWidth);
    if (above && above.classList.contains("black")) to = Math.min(to, above.offsetLeft);
    key.querySelector(".rhy").style.left = (from + to) / 2 - key.offsetLeft + "px";
  }
}
placeRhythmLabels();
window.addEventListener("resize", placeRhythmLabels);

/* ============================================================
   2. DRUM SOUNDS (made from tones and noise, no sound files)
   ============================================================ */
let rhythmBus = null;     // all rhythm sound goes through here, then into the piano
let noise = null;         // one second of random noise, shared by all drums

function getRhythmBus() {
  if (!rhythmBus) {
    rhythmBus = audio.createGain();
    rhythmBus.gain.value = 0.5;   // keeps drums in balance with the piano
    rhythmBus.connect(bus);
  }
  return rhythmBus;
}

function getNoise() {
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

// A drum body: a tone that glides from one pitch to another while fading
function blip(type, from, to, time, length, peak) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, time);
  osc.frequency.exponentialRampToValueAtTime(to, time + length);
  gain.gain.setValueAtTime(peak, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + length);
  osc.connect(gain).connect(getRhythmBus());
  osc.start(time);
  osc.stop(time + length + 0.02);
}

// A drum hiss: filtered noise that fades quickly
function burst(time, length, peak, filterType, freq, q = 0.7) {
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = getNoise();
  filter.type = filterType;
  filter.frequency.value = freq;
  filter.Q.value = q;
  gain.gain.setValueAtTime(peak, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + length);
  source.connect(filter).connect(gain).connect(getRhythmBus());
  source.start(time, Math.random() * 0.5, length + 0.05);  // random start point
}

// Each drum: (time, loudness from 0 to 1)
const DRUMS = {
  k: (t, v) => blip("sine", 160, 45, t, 0.30, 0.95 * v),                    // kick
  s: (t, v) => {                                                            // snare
    burst(t, 0.17, 0.45 * v, "highpass", 1600);
    blip("triangle", 230, 150, t, 0.11, 0.35 * v);
  },
  h: (t, v) => burst(t, 0.045, 0.26 * v, "highpass", 7500),                 // closed hi-hat
  o: (t, v) => burst(t, 0.28, 0.20 * v, "highpass", 7000),                  // open hi-hat
  c: (t, v) => {                                                            // clap
    [0, 0.011, 0.022].forEach((d) => burst(t + d, 0.02, 0.30 * v, "bandpass", 1400, 1.2));
    burst(t + 0.033, 0.14, 0.30 * v, "bandpass", 1400, 1.2);
  },
  r: (t, v) => {                                                            // rim / clave
    blip("triangle", 1800, 1500, t, 0.05, 0.30 * v);
    burst(t, 0.02, 0.15 * v, "highpass", 3000);
  },
  t: (t, v) => blip("sine", 260, 170, t, 0.22, 0.60 * v),                   // high tom
  l: (t, v) => blip("sine", 150, 90, t, 0.30, 0.70 * v),                    // low tom
  g: (t, v) => blip("sine", 340, 290, t, 0.16, 0.55 * v),                   // conga
  m: (t, v) => burst(t, 0.06, 0.16 * v, "highpass", 6000)                   // shaker
};

const LEVELS = { "-": 0.45, x: 0.8, X: 1 };   // loudness of . - x X hits

/* ============================================================
   3. BASS AND CHORDS (for accompaniments)
   ============================================================ */
const midiToFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

function playBass(midi, time, length, level) {
  const osc = audio.createOscillator();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  osc.type = "triangle";
  osc.frequency.value = midiToFreq(midi);
  filter.type = "lowpass";
  filter.frequency.value = 700;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.5 * level, time + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, time + length);
  osc.connect(filter).connect(gain).connect(getRhythmBus());
  osc.start(time);
  osc.stop(time + length + 0.02);
}

function playChord(root, type, time, length, level) {
  // Lowest chord note sits between G3 and F#4, so chords stay close together
  const base = 55 + ((root + 5) % 12);
  CHORD_TYPES[type].forEach((interval) => {
    const osc = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    osc.type = "sawtooth";
    osc.frequency.value = midiToFreq(base + interval);
    filter.type = "lowpass";
    filter.frequency.value = 1800;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.085 * level, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, time + length);
    osc.connect(filter).connect(gain).connect(getRhythmBus());
    osc.start(time);
    osc.stop(time + length + 0.02);
  });
}

/* ============================================================
   4. THE RHYTHM PLAYER
   ============================================================ */
const rhythmState = {
  item: null,    // the playing { name, pattern, acc }, or null when stopped
  step: 0,       // position in the bar
  bar: 0,        // bars played (picks the chord of an accompaniment)
  next: 0        // audio time of the next step
};

function startRhythm(item, midi) {
  initAudio();
  rhythmState.item = item;
  rhythmState.step = 0;
  rhythmState.bar = 0;
  rhythmState.next = audio.currentTime + 0.06;
  markPlayingKey(midi);
  showRhythmName();
}

function stopRhythm() {
  rhythmState.item = null;
  markPlayingKey(null);
  showRhythmName();
}

// Plays every sound that belongs to one step of the bar
function playStep(item, step, bar, time, stepLength) {
  const { pattern, acc } = item;

  for (const drum in pattern.drums) {
    const hit = pattern.drums[drum][step];
    if (hit !== ".") DRUMS[drum](time, LEVELS[hit]);
  }

  if (acc) {
    const [root, type] = acc.prog[bar % acc.prog.length];
    const noteLength = Math.min(0.5, stepLength * 3);

    const bassNote = acc.bass[step];
    if (bassNote !== ".") {
      const offset = bassNote === "f" ? 7 : bassNote === "o" ? 12 : 0;
      playBass(36 + root + offset, time, noteLength, 1);
    }

    const chordHit = acc.chords[step];
    if (chordHit !== ".") playChord(root, type, time, noteLength * 1.6, LEVELS[chordHit]);
  }
}

function rhythmTick() {
  const state = rhythmState;
  if (!state.item) return;
  const pattern = state.item.pattern;
  const stepsInBar = pattern.perBeat * pattern.beats;

  while (state.next < audio.currentTime + LOOKAHEAD) {
    const stepLength = 60 / bpm / pattern.perBeat;   // tempo may change at any time
    playStep(state.item, state.step, state.bar, state.next, stepLength);
    state.next += stepLength;
    if (++state.step >= stepsInBar) {
      state.step = 0;
      state.bar++;
    }
  }
}

/* ============================================================
   5. METRONOME
   Its clicks go to the volume control only, never through the
   piano's recording path. So they are heard but never recorded.
   ============================================================ */
const metro = {
  on: false,        // the Metronome button is switched on
  active: false,    // clicks are being scheduled right now
  next: 0,          // audio time of the next click
  beat: 0,          // beat inside the bar
  countLeft: 0      // clicks left of a count-in
};

function metroClick(time, strength) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  // Strong click on beat 1, medium on the start of a group, light otherwise
  osc.frequency.value = strength === 2 ? 1760 : strength === 1 ? 1320 : 990;
  gain.gain.setValueAtTime(strength === 2 ? 0.5 : strength === 1 ? 0.38 : 0.28, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
  osc.connect(gain).connect(volumeNode);   // NOT the recording path
  osc.start(time);
  osc.stop(time + 0.06);
}

// Strength of a beat: 2 = first beat of the bar, 1 = first beat of a group
function beatStrength(beat) {
  let groupStart = 0;
  for (const size of TIME_SIGNATURES[timeSig].groups) {
    if (beat === groupStart) return groupStart === 0 ? 2 : 1;
    groupStart += size;
  }
  return 0;
}

function metroTick() {
  if (!metro.active) return;
  const beats = TIME_SIGNATURES[timeSig].beats;

  while (metro.next < audio.currentTime + LOOKAHEAD) {
    metro.beat %= beats;  // the time signature may have just changed
    metroClick(metro.next, beatStrength(metro.beat));
    metro.next += 60 / bpm;
    metro.beat = (metro.beat + 1) % beats;

    // A count-in ends after one bar, unless the Metronome button is on
    if (metro.countLeft > 0 && --metro.countLeft === 0 && !metro.on) {
      metro.active = false;
      break;
    }
  }
}

// Starts the clicks so that beat 1 falls exactly on "time".
// With countIn, one full bar is clicked first; the time AFTER that bar is returned
// (this is where recording should begin).
function startMetronomeAt(time, countIn) {
  const beats = TIME_SIGNATURES[timeSig].beats;
  metro.next = time;
  metro.beat = 0;
  metro.countLeft = countIn ? beats : 0;
  metro.active = countIn || metro.on;
  return time + (countIn ? (beats * 60) / bpm : 0);
}

/* ============================================================
   6. SCHEDULER: one timer drives rhythm and metronome
   ============================================================ */
setInterval(() => {
  if (!audio || audio.state !== "running") return;
  rhythmTick();
  metroTick();
}, TICK_MS);

/* ============================================================
   7. SCREEN: Select, Stop, tempo, time signature, metronome
   ============================================================ */
const keyboardEl = $("keyboard");

function showSelecting() {
  document.body.classList.toggle("selecting", selecting);
  $("selectBtn").setAttribute("aria-pressed", selecting);
}

function showRhythmName() {
  const item = rhythmState.item;
  $("rhythmName").textContent = item
    ? (item.acc ? "Accompaniment: " : "Rhythm: ") + item.name
    : "No rhythm playing";
}

// Marks the key whose rhythm is playing
function markPlayingKey(midi) {
  document.querySelectorAll(".key.rhythm-on").forEach((el) => el.classList.remove("rhythm-on"));
  if (midi != null) keyEls[midi].classList.add("rhythm-on");
}

// Called by press() in script.js while Select is switched on.
// Returns true when the key picked a rhythm (so no note is played).
function handleSelectKey(midi) {
  selecting = false;
  showSelecting();
  const item = selectMap[midi];
  if (!item) return false;   // a key outside the rhythm keys: just play the note

  startRhythm(item, midi);
  keyEls[midi].classList.add("picked");
  setTimeout(() => keyEls[midi].classList.remove("picked"), 250);
  return true;
}

$("selectBtn").addEventListener("click", () => {
  selecting = !selecting;
  showSelecting();
});

$("rhythmStopBtn").addEventListener("click", () => {
  selecting = false;
  showSelecting();
  stopRhythm();
});

window.addEventListener("keydown", (event) => {
  if (event.code === "Escape" && selecting) {
    selecting = false;
    showSelecting();
  }
});

// ----- Tempo -----
function setBpm(value) {
  bpm = Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(Number(value) || bpm)));
  $("bpm").value = bpm;
  $("bpmSlider").value = bpm;
}

$("bpmDown").addEventListener("click", () => setBpm(bpm - 1));
$("bpmUp").addEventListener("click", () => setBpm(bpm + 1));
$("bpmSlider").addEventListener("input", (event) => setBpm(event.target.value));
$("bpm").addEventListener("change", (event) => setBpm(event.target.value));
$("bpm").addEventListener("keydown", (event) => {
  if (event.key === "Enter") event.target.blur();
});

// ----- Time signature -----
Object.keys(TIME_SIGNATURES).forEach((name) => $("timeSig").add(new Option(name, name)));
$("timeSig").value = timeSig;
$("timeSig").addEventListener("change", (event) => {
  timeSig = event.target.value;
  event.target.blur();   // so the computer keys play notes again
});

// ----- Metronome -----
$("metroBtn").addEventListener("click", () => {
  metro.on = !metro.on;
  $("metroBtn").setAttribute("aria-pressed", metro.on);
  if (metro.on) {
    initAudio();
    startMetronomeAt(audio.currentTime + 0.06, false);
  } else if (metro.countLeft === 0) {
    metro.active = false;
  }
});

// Tempo and time signature cannot change while recording (the recorder calls this)
function setTempoLocked(locked) {
  ["bpm", "bpmSlider", "bpmDown", "bpmUp", "timeSig", "countIn"].forEach((id) => {
    $(id).disabled = locked;
  });
}

setBpm(bpm);
showRhythmName();
