import { parseProject } from '../core/project.ts';
import type { Project } from '../core/types.ts';

const DATABASE = 'musicbox';
const STORE = 'projects';
const LAST_KEY = 'musicbox:last';

let database: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const transaction = (await open()).transaction(STORE, mode);
  const request = action(transaction.objectStore(STORE));
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function saveProject(project: Project): Promise<void> {
  await run('readwrite', (store) => store.put(project));
  localStorage.setItem(LAST_KEY, project.id);
}

export async function listProjects(): Promise<Project[]> {
  const raw = await run<unknown[]>('readonly', (store) => store.getAll());
  const projects = raw.flatMap((entry) => {
    try {
      return [parseProject(entry)];
    } catch {
      return [];
    }
  });
  return projects.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const deleteProject = (id: string): Promise<undefined> =>
  run('readwrite', (store) => store.delete(id));

export async function lastProject(): Promise<Project | null> {
  const projects = await listProjects();
  const id = localStorage.getItem(LAST_KEY);
  return projects.find((project) => project.id === id) ?? projects[0] ?? null;
}
