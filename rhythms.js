/* ============================================================
   RHYTHM DATA
   Each rhythm is one bar of drums, written as text.

   One character = one step of the bar:
     .  rest      -  soft hit      x  normal hit      X  accent

   Drum letters (one line of text per drum):
     k kick   s snare   h closed hi-hat   o open hi-hat   c clap
     r rim / clave   t high tom   l low tom   g conga   m shaker

   perBeat = steps in one beat (4 = sixteenth notes, 3 = triplets)
   beats   = beats in one bar
   Every line must be exactly perBeat x beats characters long.
   ============================================================ */

// The 19 rhythms: played by the WHITE keys after pressing Select (C3 to G5)
const RHYTHMS = [
  { name: "8 Beat 1", perBeat: 4, beats: 4, drums: {
    k: "X.......x.x.....",
    s: "....X.......X...",
    h: "x.x.x.x.x.x.x.x." } },

  { name: "8 Beat 2", perBeat: 4, beats: 4, drums: {
    k: "X.....x.X.x.....",
    s: "....X.......X...",
    h: "x.x.x.x.x.x.x.x.",
    o: "..............x." } },

  { name: "16 Beat 1", perBeat: 4, beats: 4, drums: {
    k: "X.....x.x.x.....",
    s: "....X.......X...",
    h: "Xxx-Xxx-Xxx-Xxx-" } },

  { name: "16 Beat 2", perBeat: 4, beats: 4, drums: {
    k: "X..x..x...x.x...",
    s: "....X..-....X..-",
    h: "Xxx-Xxx-Xxx-Xxx-" } },

  { name: "Disco 1", perBeat: 4, beats: 4, drums: {
    k: "X...X...X...X...",
    s: "....X.......X...",
    h: "x...x...x...x...",
    o: "..x...x...x...x." } },

  { name: "Disco 2", perBeat: 4, beats: 4, drums: {
    k: "X...X...X...X...",
    c: "....X.......X...",
    h: "x-x-x-x-x-x-x-x-",
    o: "..x...x...x...x." } },

  { name: "Disco 3", perBeat: 4, beats: 4, drums: {
    k: "X...X...X...X.x.",
    s: "....X.......X...",
    h: "Xxx-Xxx-Xxx-Xxx-",
    o: "..x...x...x...x.",
    t: "...............x" } },

  { name: "Slow Rock", perBeat: 3, beats: 4, drums: {
    k: "X.....x.....",
    s: "...X.....X..",
    h: "XxxXxxXxxXxx" } },

  { name: "Funk", perBeat: 4, beats: 4, drums: {
    k: "X.....x..x.x....",
    s: "....X..-.-..X..-",
    h: "x-x-x-x-x-x-x-x-",
    o: "..............x." } },

  { name: "Latin", perBeat: 4, beats: 4, drums: {
    k: "X.....x.X.....x.",
    r: "X..x..x...x.x...",
    g: "....x..x....x.x.",
    h: "x.x.x.x.x.x.x.x." } },

  { name: "Pops 1", perBeat: 4, beats: 4, drums: {
    k: "X.......X.x.....",
    s: "....X.......X...",
    h: "x.x.x.x.x.x.x.x.",
    m: "..x...x...x...x." } },

  { name: "Pops 2", perBeat: 4, beats: 4, drums: {
    k: "X.....x.X.....x.",
    s: "....X.......X...",
    h: "Xxx-Xxx-Xxx-Xxx-" } },

  { name: "Jungle", perBeat: 4, beats: 4, drums: {
    k: "X.x.......xx....",
    s: "....X..-.-..X..X",
    h: "x.x.x.x.x.x.x.x." } },

  { name: "March", perBeat: 4, beats: 4, drums: {
    k: "X.......X.......",
    s: "x-x-X-x-x-x-X-x-" } },

  { name: "Waltz", perBeat: 4, beats: 3, drums: {
    k: "X...........",
    r: "....x...x...",
    h: "x.x.x.x.x.x." } },

  { name: "Swing", perBeat: 3, beats: 4, drums: {
    k: "-..-..-..-..",
    s: "-.........-.",
    h: "X..X.xX..X.x" } },

  { name: "Bossa Nova", perBeat: 4, beats: 4, drums: {
    k: "X..x..X...x..X..",
    r: "X..X..X...X..X..",
    h: "x.x.x.x.x.x.x.x." } },

  { name: "Reggae", perBeat: 4, beats: 4, drums: {
    k: "........X.......",
    s: "........X.......",
    h: "x.X.x.X.x.X.x.X." } },

  { name: "Rock and Roll", perBeat: 3, beats: 4, drums: {
    k: "X.....x.....",
    s: "...X.....X..",
    h: "X.xX.xX.xX.x" } }
];

/* ============================================================
   ACCOMPANIMENTS
   Drums + bass + chords together, played by the BLACK keys
   after pressing Select (C#3 to F#5).

   rhythm = name of the drum pattern from the list above
   prog   = chords, one per bar, as [root note, chord type].
            Root: 0 = C, 2 = D, 4 = E, 5 = F, 7 = G, 9 = A
   bass   = r root   f fifth   o octave above   . rest
   chords = x chord hit   X accent   - soft   . rest
   bass and chords need one character per step of the rhythm.
   ============================================================ */

// Notes of each chord type, counted in semitones from the root
const CHORD_TYPES = {
  maj:  [0, 4, 7],
  min:  [0, 3, 7],
  dom7: [0, 4, 7, 10],
  min7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11]
};

const ACCOMPANIMENTS = [
  { name: "Pop Ballad", rhythm: "Pops 1",
    prog: [[0, "maj"], [7, "maj"], [9, "min"], [5, "maj"]],
    bass: "r.......f.......", chords: "X.......x......." },

  { name: "Rock Anthem", rhythm: "8 Beat 2",
    prog: [[0, "maj"], [5, "maj"], [7, "maj"], [5, "maj"]],
    bass: "r.r.r.r.r.r.r.r.", chords: "X...x...X...x..." },

  { name: "Disco Fever", rhythm: "Disco 2",
    prog: [[9, "min7"], [2, "min7"], [7, "dom7"], [0, "maj7"]],
    bass: "r.or.or.r.or.or.", chords: "..x...x...x...x." },

  { name: "Latin Night", rhythm: "Latin",
    prog: [[9, "min"], [2, "min"], [4, "maj"], [9, "min"]],
    bass: "r..r..f...r.f...", chords: "x..x..x...x.x..." },

  { name: "Funk Groove", rhythm: "Funk",
    prog: [[0, "dom7"], [5, "dom7"], [0, "dom7"], [7, "dom7"]],
    bass: "r..r..r.o..r.f.r", chords: "..x...x..x..x..." },

  { name: "Reggae Sun", rhythm: "Reggae",
    prog: [[0, "maj"], [5, "maj"], [0, "maj"], [7, "maj"]],
    bass: "r.....r.....f.r.", chords: "..x...x...x...x." },

  { name: "Jazz Walk", rhythm: "Swing",
    prog: [[2, "min7"], [7, "dom7"], [0, "maj7"], [0, "maj7"]],
    bass: "r..f..o..f..", chords: "x.....-....." },

  { name: "Bossa Lounge", rhythm: "Bossa Nova",
    prog: [[0, "maj7"], [2, "min7"], [7, "dom7"], [0, "maj7"]],
    bass: "r..f..r...f..r..", chords: "x..x..x...x..x.." },

  { name: "Country Road", rhythm: "8 Beat 1",
    prog: [[0, "maj"], [5, "maj"], [7, "maj"], [0, "maj"]],
    bass: "r.......f.......", chords: "..x...x...x...x." },

  { name: "Techno Pulse", rhythm: "Disco 1",
    prog: [[9, "min"], [9, "min"], [5, "maj"], [7, "maj"]],
    bass: "r.rr.rr.r.rr.rr.", chords: "x...x...x...x..." },

  { name: "Waltz Garden", rhythm: "Waltz",
    prog: [[0, "maj"], [9, "min"], [5, "maj"], [7, "maj"]],
    bass: "r...........", chords: "....x...x..." },

  { name: "Blues Shuffle", rhythm: "Rock and Roll",
    prog: [[0, "dom7"], [5, "dom7"], [0, "dom7"], [7, "dom7"]],
    bass: "r..f..r..f..", chords: "x..x..x..x.." },

  { name: "March Parade", rhythm: "March",
    prog: [[0, "maj"], [7, "maj"], [0, "maj"], [7, "maj"]],
    bass: "r.......f.......", chords: "x.......x......." }
];

// Link each accompaniment to its drum pattern once, when the page loads
ACCOMPANIMENTS.forEach((acc) => {
  acc.pattern = RHYTHMS.find((rhythm) => rhythm.name === acc.rhythm);
});
