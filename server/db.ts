import fs from 'node:fs/promises';
import path from 'node:path';
import { createInitialState } from '../src/data/seedData.ts';
import type { SonalAppState } from '../src/types/sonal.ts';
import { migrateSonalState } from '../src/utils/schemaMigrations.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'sonal-state.json');

let writeChain: Promise<void> = Promise.resolve();
let cachedState: SonalAppState | null = null;

async function ensureDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

export async function loadState(): Promise<SonalAppState> {
  if (cachedState) return cachedState;
  await ensureDir();
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SonalAppState>;
    if (parsed && Array.isArray(parsed.tasks) && parsed.settings) {
      const seed = createInitialState();
      const { state: migratedState, migrated } = migrateSonalState(parsed, seed);
      cachedState = migratedState;
      if (migrated) {
        await saveState(migratedState);
      }
      return cachedState;
    }
  } catch {
    // Seed initial state on first boot
  }
  const initial = createInitialState();
  await saveState(initial);
  return initial;
}

export async function saveState(nextState: SonalAppState): Promise<SonalAppState> {
  const stamped: SonalAppState = {
    ...nextState,
    lastUpdated: new Date().toISOString(),
  };
  cachedState = stamped;
  writeChain = writeChain.then(async () => {
    await ensureDir();
    const tmpFile = `${STATE_FILE}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(stamped, null, 2), 'utf8');
    await fs.rename(tmpFile, STATE_FILE);
  });
  await writeChain;
  return stamped;
}

export async function resetState(): Promise<SonalAppState> {
  const fresh = createInitialState();
  return saveState(fresh);
}
