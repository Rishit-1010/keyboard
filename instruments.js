/* ============================================================
   INSTRUMENT SOUNDS (listed A to Z)
   All sounds are made by the browser: no sound files needed.

   What each setting does:
     harmonics  strength of the 1st, 2nd, 3rd ... overtone (the "colour")
     attack     seconds to reach full loudness
     ring       struck or plucked sounds: how long they fade (1 = piano)
     hold       blown or bowed sounds: loudness while the key is held (0 to 1)
     release    seconds to fade after letting go
     bright     filter opening at the start (higher = sharper)
     dull       filter opening one second later
     volume     loudness balance between instruments
     detune     adds a second, slightly off-tune voice (in cents)
     vibrato    gentle wobble: [speed per second, depth in cents]
   ============================================================ */

// Harmonic "colours" shared by several instruments
const SINE   = [1];
const SOFT   = [1, 0.3, 0.1, 0.05];
const HOLLOW = [1, 0, 0.55, 0, 0.3, 0, 0.18, 0, 0.1];          // clarinet-like
const REED   = [1, 0.7, 0.8, 0.55, 0.45, 0.3, 0.2, 0.15, 0.1];
const NASAL  = [0.5, 0.8, 1, 0.8, 0.45, 0.3, 0.2, 0.1];
const RICH   = [1, 0.5, 0.33, 0.25, 0.2, 0.17, 0.14, 0.12, 0.1, 0.09];  // bowed, brass
const BRIGHT = [1, 0.8, 0.7, 0.6, 0.55, 0.5, 0.4, 0.35, 0.3, 0.25, 0.2];
const PIANO  = [1, 0.45, 0.25, 0.12, 0.08, 0.05, 0.03, 0.02];

const INSTRUMENTS = {
  "Accordion":        { harmonics: REED,   attack: 0.04,  hold: 0.9,  release: 0.12, bright: 9,  dull: 8,  volume: 0.20, detune: 14 },
  "Bagpipe":          { harmonics: BRIGHT, attack: 0.05,  hold: 1,    release: 0.10, bright: 10, dull: 10, volume: 0.17, detune: 6 },
  "Bassoon":          { harmonics: NASAL,  attack: 0.05,  hold: 0.85, release: 0.12, bright: 4,  dull: 3.5, volume: 0.26 },
  "Brass Ensemble":   { harmonics: RICH,   attack: 0.07,  hold: 0.85, release: 0.18, bright: 8,  dull: 6,  volume: 0.22, detune: 10, swell: true },
  "Brass Hit":        { harmonics: BRIGHT, attack: 0.01,  ring: 0.15, release: 0.10, bright: 10, dull: 3,  volume: 0.26, detune: 18 },
  "Brass Strings":    { harmonics: RICH,   attack: 0.12,  hold: 0.85, release: 0.35, bright: 8,  dull: 6,  volume: 0.21, detune: 15, swell: true },
  "Cello":            { harmonics: RICH,   attack: 0.10,  hold: 0.85, release: 0.20, bright: 5,  dull: 4,  volume: 0.26, vibrato: [5, 12] },
  "Chorus":           { harmonics: SOFT,   attack: 0.20,  hold: 0.9,  release: 0.45, bright: 5,  dull: 4,  volume: 0.24, detune: 16, vibrato: [5, 10] },
  "Church Organ":     { harmonics: [1, 0.8, 0.5, 0.6, 0, 0.3, 0, 0.4], attack: 0.05, hold: 1, release: 0.40, bright: 14, dull: 14, volume: 0.20, detune: 4 },
  "Clarinet":         { harmonics: HOLLOW, attack: 0.04,  hold: 0.9,  release: 0.10, bright: 7,  dull: 6,  volume: 0.24 },
  "Electric Guitar":  { harmonics: RICH,   attack: 0.005, ring: 0.6,  release: 0.12, bright: 9,  dull: 3,  volume: 0.28, detune: 7 },
  "Electric Organ":   { harmonics: [1, 0.6, 0.4, 0.3, 0, 0.2], attack: 0.01, hold: 1, release: 0.06, bright: 10, dull: 10, volume: 0.22 },
  "Electric Piano":   { harmonics: [1, 0.2, 0.05, 0.25], attack: 0.005, ring: 0.8, release: 0.14, bright: 10, dull: 3, volume: 0.30, detune: 4 },
  "English Horn":     { harmonics: NASAL,  attack: 0.06,  hold: 0.85, release: 0.12, bright: 5,  dull: 4,  volume: 0.24, vibrato: [5, 8] },
  "Flute":            { harmonics: SOFT,   attack: 0.07,  hold: 0.9,  release: 0.12, bright: 5,  dull: 4,  volume: 0.28 },
  "Flute Vibrato":    { harmonics: SOFT,   attack: 0.07,  hold: 0.9,  release: 0.14, bright: 5,  dull: 4,  volume: 0.28, vibrato: [5.5, 28] },
  "Harmonica":        { harmonics: REED,   attack: 0.03,  hold: 0.9,  release: 0.10, bright: 7,  dull: 6,  volume: 0.20, detune: 8, vibrato: [6, 10] },
  "Harpsichord":      { harmonics: BRIGHT, attack: 0.002, ring: 0.4,  release: 0.08, bright: 16, dull: 6,  volume: 0.24 },
  "Honky-Tonk Piano": { harmonics: PIANO,  attack: 0.005, ring: 0.8,  release: 0.12, bright: 10, dull: 2,  volume: 0.26, detune: 24 },
  "Jazz Guitar":      { harmonics: SOFT,   attack: 0.008, ring: 0.45, release: 0.12, bright: 5,  dull: 2,  volume: 0.32 },
  "Jazz Organ":       { harmonics: [1, 0.8, 0.6, 0, 0, 0.3, 0, 0.3], attack: 0.008, hold: 1, release: 0.05, bright: 12, dull: 12, volume: 0.21, vibrato: [6.5, 7] },
  "Marimba Ringtone": { harmonics: [1, 0, 0, 0.35, 0, 0, 0, 0, 0, 0.08], attack: 0.002, ring: 0.18, release: 0.25, bright: 14, dull: 4, volume: 0.36 },
  "Metal Guitar":     { harmonics: BRIGHT, attack: 0.005, ring: 0.9,  release: 0.12, bright: 12, dull: 7,  volume: 0.22, detune: 12 },
  "Mute Guitar":      { harmonics: RICH,   attack: 0.003, ring: 0.08, release: 0.05, bright: 5,  dull: 1.5, volume: 0.34 },
  "Oboe":             { harmonics: NASAL,  attack: 0.04,  hold: 0.9,  release: 0.10, bright: 8,  dull: 7,  volume: 0.22, vibrato: [5, 9] },
  "Ocarina":          { harmonics: [1, 0.08, 0.03], attack: 0.04, hold: 0.95, release: 0.10, bright: 4, dull: 4, volume: 0.30 },
  "Piano":            { harmonics: PIANO,  attack: 0.005, ring: 1,    release: 0.12, bright: 10, dull: 2,  volume: 0.30 },
  "Pipe Organ":       { harmonics: [1, 0.7, 0, 0.5, 0, 0, 0, 0.3], attack: 0.06, hold: 1, release: 0.30, bright: 12, dull: 12, volume: 0.22 },
  "Quena":            { harmonics: [1, 0.4, 0.2], attack: 0.06, hold: 0.85, release: 0.12, bright: 5, dull: 4, volume: 0.28, vibrato: [5, 18] },
  "Samba Whistle":    { harmonics: SINE,   attack: 0.01,  hold: 1,    release: 0.06, bright: 4,  dull: 4,  volume: 0.24, vibrato: [18, 70] },
  "Slap Bass":        { harmonics: RICH,   attack: 0.002, ring: 0.35, release: 0.08, bright: 14, dull: 1.5, volume: 0.34 },
  "Street Organ":     { harmonics: HOLLOW, attack: 0.03,  hold: 1,    release: 0.10, bright: 9,  dull: 9,  volume: 0.20, detune: 18, vibrato: [6, 8] },
  "Strings":          { harmonics: RICH,   attack: 0.15,  hold: 0.9,  release: 0.35, bright: 7,  dull: 6,  volume: 0.21, detune: 12, vibrato: [5, 7] },
  "Trumpet":          { harmonics: RICH,   attack: 0.03,  hold: 0.85, release: 0.10, bright: 10, dull: 8,  volume: 0.24, vibrato: [5, 7], swell: true },
  "Tuba":             { harmonics: SOFT,   attack: 0.07,  hold: 0.9,  release: 0.15, bright: 4,  dull: 3,  volume: 0.34, swell: true },
  "Violin":           { harmonics: RICH,   attack: 0.09,  hold: 0.9,  release: 0.16, bright: 9,  dull: 7,  volume: 0.22, vibrato: [5.8, 16] },
  "Violin and Piano": { harmonics: RICH,   attack: 0.008, hold: 0.5,  release: 0.20, bright: 10, dull: 4,  volume: 0.25, detune: 8, vibrato: [5.5, 10] },
  "Warm Brass":       { harmonics: RICH,   attack: 0.10,  hold: 0.85, release: 0.22, bright: 4,  dull: 3.5, volume: 0.27, detune: 8, swell: true },
  "Warm Strings":     { harmonics: RICH,   attack: 0.22,  hold: 0.9,  release: 0.50, bright: 4,  dull: 3.5, volume: 0.25, detune: 14 },
  "Whistle":          { harmonics: SINE,   attack: 0.05,  hold: 0.95, release: 0.10, bright: 4,  dull: 4,  volume: 0.24, vibrato: [5, 14] },
  "Wind Ensemble":    { harmonics: NASAL,  attack: 0.07,  hold: 0.9,  release: 0.18, bright: 7,  dull: 5.5, volume: 0.22, detune: 11, vibrato: [5, 7] }
};
