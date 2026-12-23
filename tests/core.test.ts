import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import {
  copyRegion,
  extractBar,
  insertBar,
  makeBlock,
  makeNote,
  makeTrack,
  moveNote,
  pasteClip,
  putNote,
  removeBar,
  removeNote,
  setMeter,
} from '../src/core/block.ts';
import { DRUMS, KITS } from '../src/core/drums.ts';
import { applyGroove, GROOVES } from '../src/core/grooves.ts';
import { toMidi, variableLength } from '../src/core/midi.ts';
import { demoProject, emptyProject, parseProject } from '../src/core/project.ts';
import { fromShareHash, hasCustomSounds, toShareHash } from '../src/core/share.ts';
import { blockHits, segmentsSeconds, songSegments, swingTick } from '../src/core/schedule.ts';
import {
  blockTicks,
  cellEnd,
  cellIndex,
  cellsPerBar,
  gridTicks,
  METERS,
  nextPulse,
  pulses,
  snapFloor,
  snapNearest,
} from '../src/core/time.ts';
import type { Block, Project } from '../src/core/types.ts';
import { toWav } from '../src/core/wav.ts';
import { layerFor } from '../src/audio/acoustic.ts';
import { renderDrum } from '../src/audio/synth.ts';

const BAR = 1920;
const kickBlock = (...ticks: number[]): Block =>
  makeBlock('Test', 0, [
    makeTrack(
      'kick',
      ticks.map((tick) => makeNote(tick)),
    ),
  ]);
const ticksOf = (block: Block, track = 0) => block.tracks[track].notes.map((note) => note.tick);

test('la grille a le bon nombre de cases par valeur', () => {
  const cells = (id: string) => cellsPerBar({ beats: 4, beatUnit: 4 }, gridTicks(id));
  assert.deepEqual(
    ['whole', 'half', 'quarter', 'eighth', 'sixteenth', 'thirtysecond', 'sixtyfourth'].map(cells),
    [1, 2, 4, 8, 16, 32, 64],
  );
  assert.equal(cells('eighth-triplet'), 12);
  assert.equal(cells('eighth-dotted'), 6, 'la dernière case pointée est tronquée');
});

test('les cases pointées repartent à zéro à chaque mesure', () => {
  assert.equal(snapFloor(1900, 360, BAR), 1800);
  assert.equal(cellEnd(1800, 360, BAR), BAR);
  assert.equal(snapFloor(BAR + 10, 360, BAR), BAR);
  assert.equal(cellIndex(BAR, 360, { beats: 4, beatUnit: 4 }), 6);
  assert.equal(snapNearest(1900, 360, BAR), BAR);
  assert.equal(snapNearest(100, 120, BAR), 120);
});

test('ajouter, déplacer et retirer une note', () => {
  const block = kickBlock(480);
  const id = block.tracks[0].id;
  const added = putNote(block, id, makeNote(0));
  assert.deepEqual(ticksOf(added), [0, 480]);
  assert.deepEqual(ticksOf(block), [480], "l'original n'est pas modifié");
  assert.deepEqual(ticksOf(moveNote(added, { trackId: id, tick: 0 }, { trackId: id, tick: 480 })), [480]);
  assert.deepEqual(ticksOf(removeNote(added, id, 480)), [0]);
  assert.equal(putNote(block, id, makeNote(BAR)), block, 'hors du bloc : ignoré');
});

test('dupliquer, supprimer et extraire une mesure', () => {
  const two = insertBar(kickBlock(0, 960), 0, true);
  assert.equal(two.bars, 2);
  assert.deepEqual(ticksOf(two), [0, 960, BAR, BAR + 960]);
  const withGap = insertBar(two, 0, false);
  assert.deepEqual(ticksOf(withGap), [0, 960, BAR * 2, BAR * 2 + 960]);
  assert.deepEqual(ticksOf(removeBar(withGap, 1)), ticksOf(two));
  assert.deepEqual(
    ticksOf(extractBar(putNote(two, two.tracks[0].id, makeNote(BAR + 480)), 1, 'x')),
    [0, 480, 960],
  );
});

test('coller remplace la cible, coupe à la fin et crée la piste manquante', () => {
  const source = kickBlock(0, 120);
  const clip = copyRegion(source, { fromTick: 0, toTick: 240, fromTrack: 0, toTrack: 0 });
  assert.deepEqual(ticksOf(pasteClip(kickBlock(480, 600, 720), clip, 540)), [480, 540, 660]);
  assert.deepEqual(ticksOf(pasteClip(kickBlock(), clip, BAR - 120)), [BAR - 120]);
  const other = pasteClip(makeBlock('Autre', 0, [makeTrack('snare')]), clip, 0);
  assert.deepEqual(
    other.tracks.map((track) => track.drum),
    ['snare', 'kick'],
  );
});

test('changer la métrique garde les notes dans leur mesure', () => {
  const waltz = setMeter(insertBar(kickBlock(0, 1440), 0, true), { beats: 3, beatUnit: 4 });
  assert.deepEqual(ticksOf(waltz), [0, 1440]);
  assert.equal(blockTicks(waltz), 2880);
});

test('les métriques en croches se comptent en temps de trois croches', () => {
  const starts = (beats: number) => pulses({ beats, beatUnit: 8 }).map((tick) => tick / 240);
  assert.deepEqual(starts(6), [0, 3]);
  assert.deepEqual(starts(12), [0, 3, 6, 9]);
  assert.deepEqual(starts(5), [0, 2], '2+3');
  assert.deepEqual(starts(7), [0, 2, 4], '2+2+3');
  assert.deepEqual(pulses({ beats: 3, beatUnit: 4 }), [0, 480, 960]);

  const sevenEight = setMeter(insertBar(kickBlock(0, 1440, 1800), 0, true), { beats: 7, beatUnit: 8 });
  assert.deepEqual(ticksOf(sevenEight), [0, 1440, 1680, 3120], 'le dernier demi-temps est coupé');
  assert.equal(blockTicks(sevenEight), 3360);
  assert.equal(cellsPerBar(sevenEight, 480), 4, 'la dernière noire est tronquée');
});

test('le métronome trouve le temps suivant, même au passage de la mesure', () => {
  const meter = { beats: 7, beatUnit: 8 } as const;
  assert.deepEqual(nextPulse(0, meter), { tick: 0, first: true });
  assert.deepEqual(nextPulse(1, meter), { tick: 480, first: false });
  assert.deepEqual(nextPulse(961, meter), { tick: 1680, first: true });
  assert.deepEqual(nextPulse(1690, meter), { tick: 2160, first: false });
});

test('le swing suit les temps, pas le début du bloc', () => {
  const block = { ...kickBlock(), beats: 7, beatUnit: 8 as const, swing: 100 };
  assert.equal(swingTick(240, block), 360);
  assert.equal(swingTick(1680, block), 1680, 'premier temps de la mesure 2');
  assert.equal(swingTick(1920, block), 2040);
  assert.equal(swingTick(720, { ...block, beats: 6 }), 720, 'deuxième temps du 6/8');
});

test('un projet passe par un lien, sans ses sons importés', async () => {
  const demo = demoProject();
  const custom = { ...demo.sounds.kick, tune: 3, sample: { name: 'a.wav', data: 'AAAA' } };
  const project = { ...demo, name: 'Été 🥁', sounds: { ...demo.sounds, kick: custom } };
  const hash = await toShareHash(project);
  assert.match(hash, /^#p=[\w-]+$/);
  assert.ok(hash.length < 2000, `${hash.length} caractères`);
  const copy = (await fromShareHash(hash))!;
  assert.equal(copy.name, project.name);
  assert.notEqual(copy.id, project.id);
  assert.equal(copy.sounds.kick.tune, 3);
  assert.ok(hasCustomSounds(project) && !hasCustomSounds(copy));
  const heard = (from: Project) =>
    songSegments(from).map(({ block }) => [block.name, blockTicks(block), blockHits(block)]);
  assert.deepEqual(heard(copy), heard(project));
});

test('un lien abîmé est refusé, une ancre ordinaire ignorée', async () => {
  assert.equal(await fromShareHash(''), null);
  assert.equal(await fromShareHash('#aide'), null);
  const hash = await toShareHash(demoProject());
  for (const broken of ['#p=', '#p=%%%', hash.slice(0, -20)]) await assert.rejects(fromShareHash(broken));
  const bomb = new Blob([new Uint8Array(5_000_000)])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  const packed = Buffer.from(await new Response(bomb).arrayBuffer()).toString('base64url');
  await assert.rejects(fromShareHash(`#p=${packed}`));
});

test('la métrique est relue, et 4/4 remplace une valeur inconnue', () => {
  const read = (raw: object) => {
    const { beats, beatUnit } = parseProject({ version: 2, blocks: [raw] }).blocks[0];
    return [beats, beatUnit];
  };
  for (const { beats, beatUnit } of METERS) assert.deepEqual(read({ beats, beatUnit }), [beats, beatUnit]);
  assert.deepEqual(read({ beats: 3 }), [3, 4], 'projet enregistré avant les croches');
  assert.deepEqual(read({ beats: 1e9, beatUnit: 8 }), [4, 4]);
});

test('swing, mute, solo et roulement', () => {
  const block = { ...kickBlock(0, 240), swing: 67 };
  assert.ok(Math.abs(swingTick(240, block) - 320) <= 1, '67 % tombe sur le triolet');
  assert.equal(swingTick(480, block), 480);
  assert.equal(swingTick(320, block), 320, 'un vrai triolet ne bouge pas');

  const kick = block.tracks[0];
  const snare = makeTrack('snare', [makeNote(0, { roll: 240 })]);
  const drums = (tracks: Block['tracks']) => blockHits({ ...block, tracks }).map((hit) => hit.drum);
  assert.deepEqual(drums([{ ...kick, muted: true }, snare]), Array(4).fill('snare'));
  assert.deepEqual(drums([{ ...kick, solo: true }, snare]), ['kick', 'kick']);
});

test('chaque groove est complet et tient dans sa mesure', () => {
  for (const groove of GROOVES) {
    const block = applyGroove(makeBlock('g'), groove);
    const cells = blockTicks(block) / groove.step;
    for (const [drum, row] of Object.entries(groove.rows)) {
      assert.equal(row.replaceAll(' ', '').length, cells, `${groove.id}/${drum}`);
    }
    assert.ok(blockHits(block).length > 3);
  }
});

test('le morceau déplie les répétitions', () => {
  const project = demoProject();
  const segments = songSegments(project);
  assert.equal(
    segments.length,
    project.song.reduce((sum, item) => sum + item.repeat, 0),
  );
  const bars = segments.reduce((sum, { block }) => sum + block.bars, 0);
  assert.equal(segmentsSeconds(segments, 120), bars * 2);
});

test('un projet survit à un aller-retour JSON', () => {
  const project = demoProject();
  const copy = parseProject(JSON.parse(JSON.stringify(project)));
  const strip = (value: unknown) => JSON.stringify(value, (key, inner) => (key === 'id' ? undefined : inner));
  assert.equal(strip(copy), strip(project));
  assert.equal(copy.id, project.id);
});

test('un fichier abîmé est refusé ou réparé', () => {
  for (const raw of [null, 3, [], {}, { version: 1, blocks: [] }]) assert.throws(() => parseProject(raw));
  const repaired = parseProject({
    version: 2,
    tempo: 9999,
    kit: 'inconnu',
    blocks: [
      {
        id: 'a',
        bars: 500,
        tracks: [{ drum: 'triangle' }, { drum: 'kick', notes: [{ tick: -4 }, { tick: 0 }, { tick: 'x' }] }],
      },
    ],
    song: [{ blockId: 'absent' }, { blockId: 'a', repeat: 1e9 }],
  });
  assert.equal(repaired.tempo, 300);
  assert.equal(repaired.kit, 'default');
  assert.equal(repaired.blocks[0].bars, 8);
  assert.deepEqual(ticksOf(repaired.blocks[0]), [0]);
  assert.deepEqual(
    repaired.song.map((item) => item.repeat),
    [32],
  );
  assert.equal(parseProject({ version: 2, blocks: [] }).blocks.length, 1);
});

test('le MIDI est bien formé', () => {
  assert.deepEqual(variableLength(0), [0]);
  assert.deepEqual(variableLength(480), [0x83, 0x60]);
  const block = kickBlock(0, 480);
  const bytes = toMidi([{ block, itemId: '' }], 120, 'Test');
  const view = new DataView(bytes.buffer);
  assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'MThd');
  assert.equal(view.getUint16(12), 480);
  assert.equal(view.getUint32(18), bytes.length - 22, 'longueur de piste exacte');
  assert.deepEqual([...bytes.slice(-3)], [0xff, 0x2f, 0]);
  const noteOns = [...bytes].filter((byte, index) => byte === 0x99 && bytes[index + 1] === 36).length;
  assert.equal(noteOns, 2);
  const sixEight = toMidi([{ block: { ...block, beats: 6, beatUnit: 8 }, itemId: '' }], 120, '');
  assert.ok(Buffer.from(sixEight).includes(Buffer.from([0xff, 0x58, 4, 6, 3, 36, 8])), 'signature 6/8');
});

test('le MIDI séparé a une piste nommée par élément joué, avec les mêmes frappes', () => {
  const segments = songSegments(demoProject());
  const read = (bytes: Uint8Array) => {
    const file = Buffer.from(bytes);
    const tracks: Buffer[] = [];
    let at = 14;
    while (at < file.length) {
      assert.equal(file.toString('latin1', at, at + 4), 'MTrk');
      const length = file.readUInt32BE(at + 4);
      tracks.push(file.subarray(at + 8, at + 8 + length));
      at += 8 + length;
    }
    assert.equal(at, file.length);
    assert.equal(file.readUInt16BE(10), tracks.length);
    return { format: file.readUInt16BE(8), tracks };
  };
  const strikes = (track: Buffer) => track.filter((byte, i) => byte === 0x99 && track[i + 1] < 0x80).length;
  const whole = read(toMidi(segments, 120, 'Test'));
  const split = read(toMidi(segments, 120, 'Test', true));
  assert.deepEqual([whole.format, whole.tracks.length, split.format], [0, 1, 1]);
  const played = DRUMS.filter(({ id }) =>
    segments.some(({ block }) => blockHits(block).some((hit) => hit.drum === id)),
  );
  assert.equal(split.tracks.length, played.length + 1);
  const [timing, ...drums] = split.tracks;
  assert.equal(strikes(timing), 0);
  played.forEach((drum, i) => {
    assert.ok(drums[i].includes(Buffer.from(drum.name)));
    const pitches = [...drums[i]].filter((_, at) => drums[i][at - 1] === 0x99);
    assert.deepEqual([...new Set(pitches)], [drum.midi]);
  });
  assert.equal(
    drums.reduce((sum, track) => sum + strikes(track), 0),
    strikes(whole.tracks[0]),
  );
});

test('le WAV a un en-tête cohérent', () => {
  const buffer = toWav([new Float32Array([0, 1, -2]), new Float32Array(3)], 44100);
  const view = new DataView(buffer);
  assert.equal(buffer.byteLength, 44 + 12);
  assert.equal(view.getUint32(40, true), 12);
  assert.equal(view.getInt16(48, true), 32767);
  assert.equal(view.getInt16(52, true), -32767, 'écrêté');
});

test('tous les sons de tous les kits sont audibles, sans saturation ni clic final', () => {
  for (const kit of KITS) {
    if (kit.id === 'acoustic') continue;
    for (const drum of DRUMS) {
      const samples = renderDrum(kit.id, drum.id, 22050);
      const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
      assert.ok(peak > 0.3 && peak <= 1, `${kit.id}/${drum.id} : ${peak}`);
      assert.equal(Math.abs(samples[samples.length - 1]), 0);
    }
  }
});

test('un nouveau projet est vide mais jouable', () => {
  const project = emptyProject();
  assert.equal(blockHits(project.blocks[0]).length, 0);
  assert.equal(project.blocks[0].tracks.length, 3);
});

test('le kit acoustique a trois forces et deux prises par élément enregistré', () => {
  assert.deepEqual([0.28, 0.75, 0.85, 1].map(layerFor), [0, 1, 1, 2]);
  const window: { MUSICBOX_SAMPLES?: Record<string, string[][]> } = {};
  vm.runInNewContext(readFileSync(new URL('../samples.js', import.meta.url), 'utf8'), { window });
  const library = window.MUSICBOX_SAMPLES!;
  assert.equal(Object.keys(library).length, 8);
  for (const [drum, layers] of Object.entries(library)) {
    assert.deepEqual(
      [...layers].map((takes) => takes.length),
      [2, 2, 2],
      drum,
    );
    for (const take of layers.flat()) assert.ok(Buffer.from(take, 'base64').length > 2000, drum);
  }
});
