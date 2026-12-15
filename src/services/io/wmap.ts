import { z } from "zod";
import { type ForkProject, validateProject } from "./fork-data";

const loadZip = async () => (await import("jszip")).default;

const WORLD = "world.map";
const MANIFEST = "manifest.json";
const modules = ["customLayers", "obsidian", "legacyNotes"] as const;
const fileFor = (name: string) => `archive/${name}.json`;
const files = [WORLD, ...modules.map(fileFor)];
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const maxBytes = 512 * 1024 * 1024;

const descriptor = z.strictObject({
  bytes: z.number().int().positive().max(maxBytes),
  sha256: z.string().regex(/^[a-f0-9]{64}$/)
});
const manifest = z.strictObject({
  format: z.literal("wazgaar-archival"),
  schemaVersion: z.literal(2),
  release: z.string().min(1),
  nativeVersion: z.string().min(1),
  files: z.record(z.string(), descriptor)
});

async function hash(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export async function encodeWmap(native: string, project: ForkProject): Promise<Blob> {
  const JSZip = await loadZip();
  const zip = new JSZip();
  const index: z.infer<typeof manifest> = {
    format: project.format,
    schemaVersion: project.schemaVersion,
    release: project.release,
    nativeVersion: native.slice(0, native.indexOf("|")),
    files: {}
  };
  let total = 0;
  async function add(name: string, content: string) {
    const bytes = encoder.encode(content);
    total += bytes.length;
    if (total > maxBytes) throw new Error("Project exceeds the 512 MiB uncompressed limit");
    index.files[name] = { bytes: bytes.length, sha256: await hash(bytes) };
    zip.file(name, bytes, { createFolders: false });
  }
  await add(WORLD, native);
  for (const name of modules) await add(fileFor(name), JSON.stringify(project.modules[name], null, 2));
  zip.file(MANIFEST, JSON.stringify(index, null, 2));
  return zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 3 },
    mimeType: "application/zip"
  });
}

interface EntryStream {
  on(event: "data", fn: (chunk: Uint8Array) => void): EntryStream;
  on(event: "end", fn: () => void): EntryStream;
  on(event: "error", fn: (error: Error) => void): EntryStream;
  resume(): void;
  pause(): void;
}
interface ArchiveMember {
  internalStream(type: "uint8array"): EntryStream;
}

// Bound actual output as well as declared sizes before parsing or applying any map data.
function readBytes(member: ArchiveMember, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const out = new Uint8Array(limit);
    const stream = member.internalStream("uint8array");
    let cursor = 0;
    stream
      .on("data", chunk => {
        if (cursor + chunk.length > limit) {
          stream.pause();
          reject(new Error("Project member exceeds its size limit"));
          return;
        }
        out.set(chunk, cursor);
        cursor += chunk.length;
      })
      .on("error", reject)
      .on("end", () => resolve(out.subarray(0, cursor)))
      .resume();
  });
}

export async function decodeWmap(bytes: Uint8Array<ArrayBuffer>): Promise<{ native: string; project: ForkProject }> {
  const JSZip = await loadZip();
  // This format emits a single unannotated ZIP with one entry per file. JSZip folds duplicate names.
  if (bytes.length < 22) throw new Error("Incomplete .wmap container");
  const end = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 22, 22);
  if (
    end.getUint32(0, true) !== 0x06054b50 ||
    end.getUint16(10, true) !== files.length + 1 ||
    end.getUint16(20, true) !== 0
  )
    throw new Error("Incomplete or unsupported .wmap container. Check for missing or duplicate files.");
  const zip = await JSZip.loadAsync(bytes);
  if (
    Object.keys(zip.files).length !== files.length + 1 ||
    ![MANIFEST, ...files].every(name => Object.hasOwn(zip.files, name))
  )
    throw new Error("Unexpected or missing files in .wmap container");
  // JSZip 3 exposes internalStream at runtime but omits it from JSZipObject's type.
  const members = zip.files as unknown as Record<string, ArchiveMember>;
  const info = manifest.safeParse(JSON.parse(decoder.decode(await readBytes(members[MANIFEST], 65536))));
  if (!info.success) throw new Error("Invalid or unsupported .wmap manifest");
  const index = info.data;
  if (
    Object.keys(index.files).length !== files.length ||
    !files.every(name => Object.hasOwn(index.files, name)) ||
    Object.values(index.files).reduce((sum, entry) => sum + entry.bytes, 0) > maxBytes
  )
    throw new Error("Invalid project file list or excessive size");
  async function read(name: string) {
    const entry = index.files[name];
    const content = await readBytes(members[name], entry.bytes);
    if (content.length !== entry.bytes || (await hash(content)) !== entry.sha256)
      throw new Error(`Damaged .wmap member ${name}. Open a backup copy.`);
    return decoder.decode(content);
  }
  const native = await read(WORLD);
  if (!native.startsWith(`${index.nativeVersion}|`)) throw new Error("Map version and manifest disagree");
  const loaded: Record<string, unknown> = {};
  for (const name of modules) loaded[name] = JSON.parse(await read(fileFor(name)));
  return {
    native,
    project: validateProject({
      format: index.format,
      schemaVersion: index.schemaVersion,
      release: index.release,
      modules: loaded
    })
  };
}
