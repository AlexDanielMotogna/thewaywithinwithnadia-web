// Run via `pnpm payload:seed-test-music`.
//
// TESTING ONLY. Uploads placeholder tracks that this script synthesises
// itself (soft, seamlessly looping chords — no third-party audio, so no
// licence question):
// - one as the site's background music (Site Settings, switched on);
// - three into the session-room library (Tracks), set as the default
//   playlist of every session room.
// So both players can be tried before real tracks are licensed
// (PENDING.md #6, #24). Replace them in the admin once licences are clear.
//
// `--off` switches music off again (the uploaded file is kept).
import config from "@payload-config";
import { getPayload } from "payload";

const FILENAME = "test-track-generated.wav";
const SAMPLE_RATE = 22050;
const SECONDS = 48;

// Every frequency is a multiple of 1/SECONDS Hz, so each wave completes a
// whole number of cycles and the loop point is inaudible.
const snap = (hz: number) => Math.round(hz * SECONDS) / SECONDS;
type Voice = { hz: number; gain: number; lfoPeriod: number };
const chord = (notes: number[]): Voice[] =>
  notes.map((hz, index) => ({
    hz: snap(hz),
    gain: [0.9, 0.7, 0.55, 0.4, 0.35][index] ?? 0.3,
    lfoPeriod: [48, 24, 16, 12, 8][index] ?? 6,
  }));
const D_MAJOR = chord([73.42, 110, 146.83, 185, 220]);
const G_MAJOR = chord([98, 146.83, 196, 246.94, 293.66]);
const A_SUS = chord([110, 164.81, 220, 293.66, 329.63]);

function synthesiseWav(voices: Voice[]): Buffer {
  const frames = SAMPLE_RATE * SECONDS;
  const samples = new Float64Array(frames);
  let peak = 0;
  for (let i = 0; i < frames; i += 1) {
    const t = i / SAMPLE_RATE;
    let value = 0;
    for (const [index, voice] of voices.entries()) {
      const swell =
        0.6 + 0.4 * Math.sin((2 * Math.PI * t) / voice.lfoPeriod + index);
      const tone =
        Math.sin(2 * Math.PI * voice.hz * t) +
        0.25 * Math.sin(2 * Math.PI * 2 * voice.hz * t);
      value += voice.gain * swell * tone;
    }
    samples[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }

  const dataSize = frames * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16); // PCM header size
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  wav.writeUInt16LE(2, 32); // block align
  wav.writeUInt16LE(16, 34); // bits per sample
  wav.write("data", 36);
  wav.writeUInt32LE(dataSize, 40);
  const scale = (0.4 / peak) * 32767;
  for (let i = 0; i < frames; i += 1) {
    wav.writeInt16LE(Math.round((samples[i] ?? 0) * scale), 44 + i * 2);
  }
  return wav;
}

const payload = await getPayload({ config });

if (process.argv.includes("--off")) {
  await payload.updateGlobal({
    slug: "site-settings",
    data: { music: { enabled: false } },
  });
  console.log("Music switched off.");
  process.exit(0);
}

const existing = await payload.find({
  collection: "media",
  where: { filename: { equals: FILENAME } },
  limit: 1,
});

let trackId = existing.docs[0]?.id;
if (trackId === undefined) {
  const data = synthesiseWav(D_MAJOR);
  const created = await payload.create({
    collection: "media",
    data: {
      alt: "Test track (generated tone) — replace with the licensed track",
    },
    file: { data, mimetype: "audio/wav", name: FILENAME, size: data.length },
  });
  trackId = created.id;
  console.log(`Uploaded ${FILENAME} (media #${String(trackId)}).`);
} else {
  console.log(`Reusing ${FILENAME} (media #${String(trackId)}).`);
}

await payload.updateGlobal({
  slug: "site-settings",
  data: { music: { enabled: true, track: trackId } },
});
console.log("Music switched on with the test track.");

const ROOM_TRACKS = [
  { file: "test-room-1-d.wav", title: "Test tone 1 (D)", voices: D_MAJOR },
  { file: "test-room-2-g.wav", title: "Test tone 2 (G)", voices: G_MAJOR },
  { file: "test-room-3-a.wav", title: "Test tone 3 (A)", voices: A_SUS },
];
const playlist: number[] = [];
for (const track of ROOM_TRACKS) {
  const found = await payload.find({
    collection: "tracks",
    where: { filename: { equals: track.file } },
    limit: 1,
  });
  const foundId = found.docs[0]?.id;
  if (foundId !== undefined) {
    playlist.push(foundId);
    continue;
  }
  const data = synthesiseWav(track.voices);
  const created = await payload.create({
    collection: "tracks",
    data: {
      title: track.title,
      artist: "Generated test tone",
      source:
        "Synthesised by scripts/seed-test-music.ts. No third-party rights.",
    },
    file: { data, mimetype: "audio/wav", name: track.file, size: data.length },
  });
  playlist.push(created.id);
  console.log(`Uploaded ${track.file} (track #${String(created.id)}).`);
}
await payload.updateGlobal({
  slug: "session-room-settings",
  data: { defaultPlaylist: playlist },
});
console.log("Session rooms: default playlist set to the test tones.");
process.exit(0);
