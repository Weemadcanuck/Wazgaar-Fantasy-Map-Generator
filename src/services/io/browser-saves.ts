// Two quick saves and five rotating autosaves.
import { formatTimestamp } from "@/services/io/file-name";
import { LocalDB } from "@/services/local-db";
import { downloadFile } from "@/utils/file-utils";

const QUICK_SLOT = "lastMap"; // predates the slots: may still hold a bare plain-text Blob
const AUTO_SLOTS = ["autosave-1", "autosave-2", "autosave-3", "autosave-4", "autosave-5"];
const PREVIOUS_SLOT = "previousMap";
const SLOTS = [QUICK_SLOT, PREVIOUS_SLOT, ...AUTO_SLOTS];

export interface MapSnapshot {
  name: string;
  mapId: number;
  version: string;
  data: string | Blob;
}

export interface BrowserSave {
  id: string;
  kind: "quick" | "previous" | "auto";
  name: string;
  mapId: number;
  version: string;
  savedAt: number; // 0 for a save made before the slots
  size: number;
}

interface StoredSave extends Omit<BrowserSave, "id" | "kind" | "size"> {
  blob: Blob;
  archive?: boolean;
}

/** Everything stored, newest first */
async function list(): Promise<BrowserSave[]> {
  const stored = await Promise.all(SLOTS.map(id => LocalDB.get<StoredSave | Blob>(id)));
  const saves = stored.flatMap((record, index) => (record ? [describe(SLOTS[index], record)] : []));
  return saves.sort((a, b) => b.savedAt - a.savedAt);
}

async function latest(): Promise<BrowserSave | null> {
  return (await list())[0] ?? null;
}

// Keep compression and slot selection in request order, including after a failed write.
let pending = Promise.resolve();
function enqueue(operation: () => Promise<void>): Promise<void> {
  const result = pending.then(operation);
  pending = result.catch(() => {});
  return result;
}

const writeQuick = (snapshot: MapSnapshot): Promise<void> => enqueue(() => write(QUICK_SLOT, snapshot));

async function writeAuto(snapshot: MapSnapshot): Promise<void> {
  return enqueue(async () => {
    const autosaves = (await list()).filter(save => save.kind === "auto");
    await write(pickAutosaveSlot(autosaves, snapshot.mapId), snapshot);
  });
}

/** Archives stay binary. Text maps use gzip, except for older bare saves. */
async function read(id: string): Promise<Blob | null> {
  const record = await get(id);
  if (!record) return null;
  return record instanceof Blob ? record : record.blob;
}

async function remove(id: string): Promise<void> {
  if (SLOTS.includes(id)) await LocalDB.remove(id);
}

/** Download the original editable map or project. */
async function download(id: string): Promise<void> {
  const record = await get(id);
  if (!record) return;

  const { name, savedAt } = describe(id, record);
  const file = record instanceof Blob ? record : record.archive ? record.blob : await gunzip(record.blob);
  const extension = (await file.slice(0, 2).text()) === "PK" ? "wmap" : "map";
  downloadFile(file, `${name || "map"} ${formatTimestamp(new Date(savedAt || Date.now()))}.${extension}`);
}

/** An empty slot, else the oldest autosave that is not the last one left of another map */
export function pickAutosaveSlot(autosaves: BrowserSave[], mapId: number): string {
  const free = AUTO_SLOTS.find(id => !autosaves.some(save => save.id === id));
  if (free) return free;

  const oldestFirst = [...autosaves].sort((a, b) => a.savedAt - b.savedAt);
  const newestOfMap = new Map(oldestFirst.map(save => [save.mapId, save.id]));
  const isProtected = (save: BrowserSave) => save.mapId !== mapId && newestOfMap.get(save.mapId) === save.id;
  return (oldestFirst.find(save => !isProtected(save)) ?? oldestFirst[0]).id;
}

const get = async (id: string) => (SLOTS.includes(id) ? LocalDB.get<StoredSave | Blob>(id) : null);

async function write(id: string, { data, ...meta }: MapSnapshot): Promise<void> {
  const payload = typeof data === "string" ? { blob: await gzip(data) } : { blob: data, archive: true };
  const record: StoredSave = { ...meta, savedAt: Date.now(), ...payload };
  await LocalDB.set(id, record, id === QUICK_SLOT ? PREVIOUS_SLOT : undefined);
}

function describe(id: string, record: StoredSave | Blob): BrowserSave {
  const kind = id === QUICK_SLOT ? "quick" : id === PREVIOUS_SLOT ? "previous" : "auto";
  if (record instanceof Blob) return { id, kind, name: "", mapId: 0, version: "", savedAt: 0, size: record.size };

  const { blob, ...meta } = record;
  return { id, kind, ...meta, size: blob.size };
}

const gzip = (data: string): Promise<Blob> => pipe(new Blob([data]), new CompressionStream("gzip"));
const gunzip = (blob: Blob): Promise<Blob> => pipe(blob, new DecompressionStream("gzip"));
const pipe = (blob: Blob, transform: CompressionStream | DecompressionStream): Promise<Blob> =>
  new Response(blob.stream().pipeThrough(transform)).blob();

export const BrowserSaves = { list, latest, writeQuick, writeAuto, read, remove, download };
