import { parseProject } from './project.ts';
import type { Project } from './types.ts';

const PREFIX = '#p=';
/** Un lien piégé pourrait se décompresser en gigaoctets. */
const MAX_JSON_BYTES = 4_000_000;

export const isShareHash = (hash: string): boolean => hash.startsWith(PREFIX);

export const hasCustomSounds = (project: Project): boolean =>
  Object.values(project.sounds).some((sound) => sound.sample !== null);

/** Sans les sons importés, trop lourds pour un lien, ni les identifiants propres à cet appareil. */
function toJson(project: Project): string {
  const position = new Map(project.blocks.map((block, index) => [block.id, String(index)]));
  return JSON.stringify({
    version: project.version,
    name: project.name,
    tempo: project.tempo,
    volume: project.volume,
    kit: project.kit,
    sounds: Object.fromEntries(
      Object.entries(project.sounds).map(([drum, sound]) => [drum, { ...sound, sample: null }]),
    ),
    blocks: project.blocks.map((block) => ({
      ...block,
      id: position.get(block.id),
      tracks: block.tracks.map((track) => ({ ...track, id: undefined })),
    })),
    song: project.song.map((item) => ({ blockId: position.get(item.blockId), repeat: item.repeat })),
  });
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));

async function readAll(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error('Projet trop volumineux.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** Le projet voyage dans le fragment de l'adresse, que le navigateur n'envoie à aucun serveur. */
export async function toShareHash(project: Project): Promise<string> {
  const compressed = new Blob([toJson(project)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return PREFIX + toBase64Url(await readAll(compressed, Infinity));
}

/** Projet contenu dans le fragment, avec un nouvel identifiant ; null si le fragment n'en contient pas. */
export async function fromShareHash(hash: string): Promise<Project | null> {
  if (!isShareHash(hash)) return null;
  try {
    const compressed = new Blob([fromBase64Url(hash.slice(PREFIX.length))]).stream();
    const json = await readAll(
      compressed.pipeThrough(new DecompressionStream('deflate-raw')),
      MAX_JSON_BYTES,
    );
    return parseProject({ ...JSON.parse(new TextDecoder().decode(json)), id: undefined });
  } catch {
    throw new Error('Ce lien de partage est incomplet ou abîmé.');
  }
}
