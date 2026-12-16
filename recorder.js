/* ============================================================
   RECORDER: four layered tracks, mixing and export
   Uses from script.js: audio, limiter, volumeNode, initAudio, $
   Uses from rhythm.js: metro, startMetronomeAt, setTempoLocked

   How it works:
   - Recording copies the piano's sound (notes AND rhythm) from the
     "limiter" in the sound path. The metronome and the tracks that
     play back while you record are connected AFTER that point, so
     they are heard but never recorded.
   - Tracks are stored as 16-bit numbers to save memory.
   ============================================================ */

const TRACK_COUNT = 4;
const MAX_SECONDS = 180;   // longest track: 3 minutes

const tracks = Array.from({ length: TRACK_COUNT }, () => ({
  data: null,      // the recording (Int16Array), or null when the track is empty
  muted: false,
  gain: null,      // volume node of this track (made when first played)
  buffer: null     // ready-to-play copy of data (made when first played)
}));

let armedTrack = 0;        // the track that Record will write to
let mode = "idle";         // idle | countin | recording | playing
let rec = null;            // the recording in progress
let playSources = [];      // tracks that are playing right now
let transport = { start: 0, length: 0 };   // while playing: start time and length (seconds)
let uiTimer = null;
let busy = false;          // ignores double clicks while something starts
let workletState = "new";  // new | ready | blocked

const formatTime = (s) =>
  String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(Math.floor(s % 60)).padStart(2, "0");

const say = (text) => { $("status").textContent = text; };
const hasRecordings = () => tracks.some((track) => track.data);
const lengthSeconds = () =>
  Math.max(0, ...tracks.map((track) => (track.data ? track.data.length : 0))) /
  (audio ? audio.sampleRate : 44100);

/* ============================================================
   1. TRACK ROWS
   ============================================================ */
tracks.forEach((track, index) => {
  const row = document.createElement("li");
  row.className = "track";
  row.innerHTML =
    '<label class="arm"><input type="radio" name="arm" value="' + index + '"' +
    (index === 0 ? " checked" : "") + '><span>Track ' + (index + 1) + "</span></label>" +
    '<canvas class="wave" aria-hidden="true"></canvas>' +
    '<span class="len">Empty</span>' +
    '<span class="track-buttons">' +
    '<button class="btn small mute" type="button" aria-pressed="false">Mute</button>' +
    '<button class="btn small clear" type="button">Clear</button></span>';
  $("tracks").appendChild(row);

  track.row = row;
  track.canvas = row.querySelector(".wave");
  track.lenEl = row.querySelector(".len");
  track.muteBtn = row.querySelector(".mute");
  track.clearBtn = row.querySelector(".clear");
  track.radio = row.querySelector("input");

  track.radio.addEventListener("change", () => { armedTrack = index; });

  track.muteBtn.addEventListener("click", () => {
    track.muted = !track.muted;
    track.muteBtn.setAttribute("aria-pressed", track.muted);
    if (track.gain) track.gain.gain.value = track.muted ? 0 : 1;  // works while playing too
  });

  track.clearBtn.addEventListener("click", () => {
    track.data = null;
    track.buffer = null;
    showTrack(track);
    refreshScreen();
    say("Track " + (index + 1) + " cleared.");
  });
});

// Draws the sound of one track as a row of bars
function drawWave(track) {
  const canvas = track.canvas;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * ratio);
  const height = Math.round(canvas.clientHeight * ratio);
  if (!width || !height) return;   // hidden right now
  canvas.width = width;
  canvas.height = height;

  const style = getComputedStyle(document.documentElement);
  const pen = canvas.getContext("2d");
  pen.clearRect(0, 0, width, height);

  // Thin centre line, so an empty track still looks like a track
  pen.fillStyle = style.getPropertyValue("--line");
  pen.fillRect(0, Math.floor(height / 2), width, Math.max(1, Math.round(ratio)));
  if (!track.data) return;

  pen.fillStyle = style.getPropertyValue("--accent");
  const barWidth = Math.max(1, Math.round(2 * ratio));
  const bars = Math.floor(width / (barWidth + 1));
  const perBar = track.data.length / bars;
  for (let i = 0; i < bars; i++) {
    // Loudest value inside this bar (looking at up to 200 samples of it)
    const from = Math.floor(i * perBar);
    const to = Math.min(track.data.length, Math.floor((i + 1) * perBar));
    const stride = Math.max(1, Math.floor((to - from) / 200));
    let peak = 0;
    for (let j = from; j < to; j += stride) peak = Math.max(peak, Math.abs(track.data[j]));
    const barHeight = Math.max(2 * ratio, (peak / 32768) * height);
    pen.fillRect(i * (barWidth + 1), (height - barHeight) / 2, barWidth, barHeight);
  }
}

function drawAllWaves() { tracks.forEach(drawWave); }
window.addEventListener("resize", drawAllWaves);

// Updates the length text and the wave of one track
function showTrack(track) {
  track.lenEl.textContent = track.data
    ? formatTime(track.data.length / audio.sampleRate)
    : "Empty";
  drawWave(track);
}

/* ============================================================
   2. BUTTONS AND TIMER (what is enabled, what the timer shows)
   ============================================================ */
const isRecording = () => mode === "countin" || mode === "recording";

function refreshScreen() {
  const recording = isRecording();
  $("recordText").textContent = recording ? "Stop" : "Record";
  $("recordBtn").classList.toggle("on", recording);
  $("playBtn").textContent = mode === "playing" ? "Stop" : "Play";
  $("playBtn").disabled = recording || (!hasRecordings() && mode !== "playing");
  $("mp3Btn").disabled = recording || !hasRecordings();
  $("wavBtn").disabled = recording || !hasRecordings();
  tracks.forEach((track) => {
    track.radio.disabled = recording;
    track.clearBtn.disabled = recording;
  });
  setTempoLocked(recording);

  // The timer only needs to run while something is happening
  if (mode !== "idle" && !uiTimer) uiTimer = setInterval(refreshTimer, 100);
  if (mode === "idle" && uiTimer) { clearInterval(uiTimer); uiTimer = null; }
  refreshTimer();
}

function refreshTimer() {
  const now = audio ? audio.currentTime : 0;
  let text;
  if (mode === "countin") {
    text = "Count-in";
  } else if (mode === "recording") {
    text = formatTime(Math.max(0, now - rec.startTime));
  } else if (mode === "playing") {
    if (now > transport.start + transport.length + 0.05) { stopPlayback(); return; }
    text = formatTime(Math.max(0, now - transport.start)) + " / " + formatTime(transport.length);
  } else {
    text = formatTime(audio ? lengthSeconds() : 0);
  }
  $("timer").textContent = text;

  // Count-in is over: recording has really started
  if (mode === "countin" && now >= rec.startTime) { mode = "recording"; refreshScreen(); }
}

/* ============================================================
   3. RECORDING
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
      if (this.on && channel) {
        const copy = channel.slice(0);
        // "f" = position of this piece of sound, counted in samples since the page started
        this.port.postMessage({ f: currentFrame, d: copy }, [copy.buffer]);
      }
      return this.on;
    }
  }
  registerProcessor("recorder", Recorder);
`;

async function prepareRecorder() {
  if (workletState !== "new") return;
  try {
    // A data: link works even when index.html is opened straight from a folder
    await audio.audioWorklet.addModule("data:text/javascript," + encodeURIComponent(WORKLET_CODE));
    workletState = "ready";
  } catch (error) {
    workletState = "blocked";   // older method is used instead
  }
}

function createRecorderNode() {
  if (workletState === "ready") {
    const node = new AudioWorkletNode(audio, "recorder");
    node.port.onmessage = (event) => {
      if (event.data === "done") finishRecording();
      else takeChunk(event.data.f, event.data.d);
    };
    return node;
  }
  const node = audio.createScriptProcessor(4096, 1, 1);
  node.onaudioprocess = (event) =>
    takeChunk(Math.round(event.playbackTime * audio.sampleRate), event.inputBuffer.getChannelData(0).slice(0));
  return node;
}

// Keeps one piece of recorded sound. Anything before the start (the count-in) is dropped.
function takeChunk(frame, data) {
  if (!rec) return;
  let position = frame - rec.startFrame;
  if (position + data.length <= 0) return;
  if (position < 0) {
    data = data.subarray(-position);
    position = 0;
  }
  rec.chunks.push({ position, data });
  rec.end = Math.max(rec.end, position + data.length);

  if (rec.end >= MAX_SECONDS * audio.sampleRate) stopRecording();
}

async function startRecording() {
  initAudio();
  await prepareRecorder();
  const countIn = $("countIn").checked;
  const sampleRate = audio.sampleRate;

  // Everything starts together a moment from now
  const begin = audio.currentTime + 0.12;
  const startTime = startMetronomeAt(begin, countIn);   // after the count-in bar

  // The sound takes a moment to reach the speakers. You play along with what you HEAR,
  // so the recording is shifted to line up with the other tracks.
  const latency = Math.min(0.3, audio.outputLatency || audio.baseLatency || 0);

  rec = {
    node: createRecorderNode(),
    chunks: [],
    end: 0,                       // length recorded so far, in samples
    startTime,
    startFrame: Math.round((startTime + latency) * sampleRate),
    stopping: false
  };
  limiter.connect(rec.node);
  rec.node.connect(audio.destination);   // makes it run (it gives out silence)

  // The other tracks play along (the one being recorded is replaced, so it stays silent)
  playBacking(startTime, armedTrack);

  mode = countIn ? "countin" : "recording";
  say(countIn ? "Count-in, then recording track " + (armedTrack + 1) + "." : "Recording track " + (armedTrack + 1) + ".");
  refreshScreen();
}

function stopRecording() {
  if (!rec || rec.stopping) return;
  rec.stopping = true;
  stopSources();
  if (rec.node.port) rec.node.port.postMessage("stop");   // the worklet answers "done"
  else setTimeout(finishRecording, 150);                  // let the last piece arrive
}

function finishRecording() {
  if (!rec) return;
  limiter.disconnect(rec.node);
  rec.node.disconnect();
  if (!rec.node.port) rec.node.onaudioprocess = null;
  const finished = rec;
  rec = null;

  const track = tracks[armedTrack];
  if (finished.end > audio.sampleRate * 0.05) {
    // Join all pieces into one track of 16-bit numbers
    const data = new Int16Array(finished.end);
    for (const { position, data: piece } of finished.chunks) {
      for (let i = 0; i < piece.length; i++) {
        const s = Math.max(-1, Math.min(1, piece[i]));
        data[position + i] = s < 0 ? s * 32768 : s * 32767;
      }
    }
    track.data = data;
    track.buffer = null;
    showTrack(track);
    say("Track " + (armedTrack + 1) + " recorded (" + formatTime(finished.end / audio.sampleRate) + ").");
  } else {
    say("Nothing was recorded, so track " + (armedTrack + 1) + " is unchanged.");
  }

  // A cancelled count-in must not leave the metronome clicking
  if (!metro.on) metro.active = false;
  mode = "idle";
  refreshScreen();
}

/* ============================================================
   4. PLAYING TRACKS
   Tracks go straight to the volume control, not through the
   recording path, so they are never recorded again.
   ============================================================ */
function trackGain(track) {
  if (!track.gain) {
    track.gain = audio.createGain();
    track.gain.connect(volumeNode);
  }
  track.gain.gain.value = track.muted ? 0 : 1;
  return track.gain;
}

function trackBuffer(track) {
  if (!track.buffer) {
    track.buffer = audio.createBuffer(1, track.data.length, audio.sampleRate);
    const samples = track.buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = track.data[i] / 32768;
  }
  return track.buffer;
}

// Starts every recorded track at the same moment (except the one in "skip")
function playBacking(start, skip) {
  stopSources();
  tracks.forEach((track, index) => {
    if (!track.data || index === skip) return;
    const source = audio.createBufferSource();
    source.buffer = trackBuffer(track);
    source.connect(trackGain(track));
    source.start(start);
    playSources.push(source);
  });
}

function stopSources() {
  playSources.forEach((source) => { try { source.stop(); } catch (error) { /* already ended */ } });
  playSources = [];
}

function startPlayback() {
  initAudio();
  const start = audio.currentTime + 0.1;
  playBacking(start, -1);
  transport = { start, length: lengthSeconds() };
  if (metro.on) startMetronomeAt(start, false);   // beat 1 lines up with the tracks
  mode = "playing";
  refreshScreen();
}

function stopPlayback() {
  stopSources();
  mode = "idle";
  refreshScreen();
}

/* ============================================================
   5. MIXING AND EXPORT
   ============================================================ */
// Adds all tracks that are not muted into one list of samples
function mixTracks() {
  const list = tracks.filter((track) => track.data && !track.muted);
  if (!list.length) return null;

  const mix = new Float32Array(Math.max(...list.map((track) => track.data.length)));
  for (const track of list) {
    for (let i = 0; i < track.data.length; i++) mix[i] += track.data[i] / 32768;
  }

  // Layered tracks can add up to more than the maximum: turn the mix down if so
  let peak = 0;
  for (let i = 0; i < mix.length; i++) peak = Math.max(peak, Math.abs(mix[i]));
  if (peak > 0.98) {
    const scale = 0.98 / peak;
    for (let i = 0; i < mix.length; i++) mix[i] *= scale;
  }
  return mix;
}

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

// Long mixes take a while, so the page is given a breath now and then
async function makeMp3(samples, rate) {
  const encoder = new lamejs.Mp3Encoder(1, rate, 192);  // mono, 192 kbps
  const data = toInt16(samples);
  const parts = [];
  for (let i = 0, block = 0; i < data.length; i += 1152, block++) {
    const part = encoder.encodeBuffer(data.subarray(i, i + 1152));
    if (part.length) parts.push(part);
    if (block % 150 === 0) {
      say("Making your MP3… " + Math.round((i / data.length) * 100) + "%");
      await new Promise((resolve) => setTimeout(resolve));
    }
  }
  parts.push(encoder.flush());
  return new Blob(parts, { type: "audio/mpeg" });
}

// <save-file>
// Saves a file to the visitor's device
function saveFile(blob, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  say("Saved " + filename);
}
// </save-file>

async function exportMix(kind) {
  if (busy) return;
  busy = true;
  try {
    const mix = mixTracks();
    if (!mix) {
      say("Nothing to export. Unmute a track or record something first.");
      return;
    }
    if (kind === "wav") {
      saveFile(makeWav(mix, audio.sampleRate), "keyweave-mix.wav");
    } else if (!window.lamejs) {
      say("The MP3 tool did not load. Reload the page and try again, or export WAV.");
    } else {
      saveFile(await makeMp3(mix, audio.sampleRate), "keyweave-mix.mp3");
    }
  } catch (error) {
    console.error(error);
    say("The file could not be made. Please try again.");
  } finally {
    busy = false;
  }
}

/* ============================================================
   6. BUTTONS
   ============================================================ */
$("recordBtn").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  try {
    if (isRecording()) stopRecording();
    else await startRecording();
  } catch (error) {
    console.error(error);
    say("Recording is not supported in this browser.");
    mode = "idle";
    refreshScreen();
  }
  busy = false;
});

$("playBtn").addEventListener("click", () => {
  if (mode === "playing") stopPlayback();
  else if (!isRecording() && hasRecordings()) startPlayback();
});

$("wavBtn").addEventListener("click", () => exportMix("wav"));
$("mp3Btn").addEventListener("click", () => exportMix("mp3"));

drawAllWaves();
refreshScreen();
