/**
 * Génère samples.js, le kit « Acoustique », depuis Virtuosity Drums (CC0) :
 * https://github.com/sfzinstruments/virtuosity_drums
 *
 * Usage : node scripts/build-samples.mjs <dossier-de-cache>   (ffmpeg requis)
 */
import { execFile } from 'node:child_process';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SOURCE = 'https://raw.githubusercontent.com/sfzinstruments/virtuosity_drums/master/Samples';
const RATE = 44100;
const PARALLEL = 6;
const cache = process.argv[2];
if (!cache) throw new Error('Indiquez un dossier de cache.');

const roundRobin = (...levels) => levels.map((level) => [`vl${level}_rr1`, `vl${level}_rr2`]);
const neighbours = (...levels) => levels.map((level) => [`vl${level}`, `vl${level + 1}`]);

/** Trois forces (douce, normale, forte), deux prises chacune ; `mics` donne le dosage des micros. */
const DRUMS = {
  kick: { from: 'kick/kick_snoff', takes: roundRobin(2, 3, 4), mics: { kickmic: 1, oh: 0.5 }, seconds: 0.9 },
  snare: {
    from: 'snare/snare_center',
    takes: neighbours(8, 22, 34),
    mics: { snaremic: 1, oh: 0.8 },
    seconds: 0.9,
  },
  'hihat-closed': {
    from: 'hh/hh_closed',
    takes: roundRobin(1, 3, 4),
    mics: { oh: 1, snaremic: 0.3 },
    seconds: 0.5,
  },
  'hihat-open': {
    from: 'hh/hh_open',
    takes: roundRobin(1, 3, 4),
    mics: { oh: 1, snaremic: 0.3 },
    seconds: 2,
  },
  crash: { from: 'crash/crash_crash', takes: roundRobin(1, 2, 3), mics: { oh: 1 }, seconds: 3.5 },
  ride: { from: 'ride/ride_ride', takes: roundRobin(1, 2, 3), mics: { oh: 1 }, seconds: 2.8 },
  'tom-high': {
    from: 'htom/htom_center',
    takes: neighbours(4, 10, 15),
    mics: { oh: 1, mid: 0.7 },
    seconds: 1.3,
  },
  'tom-low': {
    from: 'ltom/ltom_center',
    takes: neighbours(4, 10, 15),
    mics: { oh: 1, mid: 0.7 },
    seconds: 1.6,
  },
};

async function fetchTake(mic, from, take) {
  const [folder, name] = from.split('/');
  const file = `${mic}_${name}_${take}.flac`;
  const target = path.join(cache, file);
  try {
    await access(target);
  } catch {
    const response = await fetch(`${SOURCE}/${mic}/${folder}/${file}`);
    if (!response.ok) throw new Error(`${file} : HTTP ${response.status}`);
    await writeFile(`${target}.part`, Buffer.from(await response.arrayBuffer()));
    await rename(`${target}.part`, target);
  }
  return target;
}

async function decode(file) {
  const args = ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'];
  const { stdout } = await run('ffmpeg', args, { encoding: 'buffer', maxBuffer: 1 << 28 });
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + (stdout.length & ~3)));
}

const peakOf = (samples) => samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);

async function buildTake(id, { from, mics, seconds }, take) {
  const tracks = await Promise.all(
    Object.entries(mics).map(async ([mic, gain]) => ({
      gain,
      data: await decode(await fetchTake(mic, from, take)),
    })),
  );
  const mix = new Float32Array(Math.max(...tracks.map(({ data }) => data.length)));
  for (const { gain, data } of tracks) data.forEach((sample, index) => (mix[index] += sample * gain));

  const peak = peakOf(mix);
  const onset = mix.findIndex((sample) => Math.abs(sample) > peak * 0.03);
  const start = Math.max(0, onset - Math.round(RATE * 0.001));
  const out = mix.slice(start, start + Math.round(seconds * RATE));
  const fade = Math.min(out.length, Math.round(seconds * 0.4 * RATE));
  for (let i = 0; i < out.length; i++) {
    const left = (out.length - 1 - i) / fade;
    out[i] *= (0.9 / peak) * (left < 1 ? left * left : 1);
  }
  const name = path.join(cache, `${id}_${take}`);
  await writeFile(`${name}.raw`, Buffer.from(out.buffer));
  await run('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'f32le',
    '-ar',
    String(RATE),
    '-ac',
    '1',
    '-i',
    `${name}.raw`,
    '-codec:a',
    'libmp3lame',
    '-q:a',
    '4',
    '-map_metadata',
    '-1',
    `${name}.mp3`,
  ]);
  const mp3 = await readFile(`${name}.mp3`);
  console.log(
    `${id} ${take} : crête source ${peak.toFixed(3)}, ${(out.length / RATE).toFixed(2)} s, ${mp3.length} o`,
  );
  return mp3.toString('base64');
}

await mkdir(cache, { recursive: true });
const jobs = Object.entries(DRUMS).flatMap(([id, drum]) =>
  drum.takes.flatMap((takes, layer) => takes.map((take, index) => ({ id, drum, take, layer, index }))),
);
const result = Object.fromEntries(Object.keys(DRUMS).map((id) => [id, [[], [], []]]));
let next = 0;
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    while (next < jobs.length) {
      const { id, drum, take, layer, index } = jobs[next++];
      result[id][layer][index] = await buildTake(id, drum, take);
    }
  }),
);
const banner =
  '/* Généré par scripts/build-samples.mjs. Sons : Virtuosity Drums (Versilian Studios, Karoryfer Samples), CC0 1.0. */';
await writeFile('samples.js', `${banner}\nwindow.MUSICBOX_SAMPLES=${JSON.stringify(result)};\n`);
