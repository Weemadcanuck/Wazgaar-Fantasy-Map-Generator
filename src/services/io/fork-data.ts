import { z } from "zod";
import type { CustomLayer } from "@/types/custom-layers";
import type { Journey } from "@/types/Journey";

const id = z
  .string()
  .min(1)
  .refine(value => value.trim() === value);
const relativePath = z
  .string()
  .refine(
    path =>
      !/[:\\\0]/.test(path) &&
      path.toLowerCase().endsWith(".md") &&
      path.split("/").every(part => part && part !== "." && part !== "..")
  );
const note = z.strictObject({ noteId: id, path: relativePath });
const settlement = z.strictObject({
  i: z.number().int().positive(),
  archiveId: id,
  archiveNote: note.optional()
});
const legacyNote = z.looseObject({ id: z.string(), name: z.string(), legend: z.string() });
export type LegacyNote = z.infer<typeof legacyNote>;
const point = z.looseObject({
  id,
  name: z.string(),
  x: z.number(),
  y: z.number(),
  cell: z.number().int().nonnegative(),
  notes: z.string(),
  authority: z.enum(["authored", "generated", "archive"]),
  values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  icon: z.string().optional(),
  color: z.string().optional()
});
const layer = z.looseObject({
  id,
  name: z.string(),
  pluralName: z.string(),
  geometry: z.literal("point"),
  icon: z.string(),
  color: z.string(),
  visible: z.boolean(),
  archiveExport: z.boolean(),
  fields: z.array(z.looseObject({ id, name: z.string(), type: z.enum(["text", "number", "boolean"]) })),
  entities: z.array(point),
  size: z.number().optional(),
  resizeOnZoom: z.boolean().optional()
});

const version = z.literal(1);
const extension = z.strictObject({
  format: z.literal("wazgaar-archival"),
  schemaVersion: z.literal(2),
  release: id,
  modules: z.strictObject({
    customLayers: z.strictObject({ version, layers: z.array(layer), order: z.number().int().nonnegative().optional() }),
    obsidian: z.strictObject({ version, worldId: id.optional(), settlements: z.array(settlement) }),
    legacyNotes: z.strictObject({ version, notes: z.array(legacyNote).optional() })
  })
});
export type ForkProject = z.infer<typeof extension>;

interface LinkedSettlement {
  i: number;
  archiveId?: string;
  archiveNote?: { noteId: string; path: string };
}

interface ForkSource {
  customLayers?: CustomLayer[];
  archiveWorldId?: string;
  archiveLegacyNotes?: LegacyNote[];
  burgs?: LinkedSettlement[];
}

function unique(values: (string | number)[], what: string): void {
  if (new Set(values).size !== values.length)
    throw new Error(`Duplicate ${what} in map. Resolve the conflict before saving.`);
}

export function validateProject(input: unknown): ForkProject {
  const result = extension.safeParse(input);
  if (!result.success) {
    const at = result.error.issues[0].path.join(".") || "extension";
    throw new Error(`Unsupported or malformed Archive data (${at}). Use a compatible build or recover a backup.`);
  }
  const {
    customLayers: { layers },
    obsidian: { settlements }
  } = result.data.modules;
  unique(
    layers.map(l => l.id),
    "custom layer ID"
  );
  unique(
    layers.flatMap(l => l.entities.map(p => p.id)),
    "point ID"
  );
  for (const l of layers)
    unique(
      l.fields.map(f => f.id),
      "custom field ID"
    );
  unique(
    settlements.map(b => b.i),
    "settlement reference"
  );
  unique(
    settlements.map(b => b.archiveId),
    "settlement UUID"
  );
  return result.data;
}

function linkedSettlements(burgs: LinkedSettlement[]) {
  return burgs.flatMap((b, index) => {
    if (!b || (b.archiveId === undefined && b.archiveNote === undefined)) return [];
    if (b.i !== index) throw new Error("Archive settlement index does not match the map");
    return [{ i: b.i, archiveId: b.archiveId, archiveNote: b.archiveNote }];
  });
}

export function createProject(source: ForkSource, release: string, order?: number): ForkProject {
  return validateProject({
    format: "wazgaar-archival",
    schemaVersion: 2,
    release,
    modules: {
      customLayers: { version: 1, layers: source.customLayers ?? [], order },
      obsidian: { version: 1, worldId: source.archiveWorldId, settlements: linkedSettlements(source.burgs ?? []) },
      legacyNotes: { version: 1, notes: source.archiveLegacyNotes }
    }
  });
}

export function nativeSettlements(burgs: LinkedSettlement[]): string {
  return JSON.stringify(
    burgs.map(b => {
      if (!b || (b.archiveId === undefined && b.archiveNote === undefined)) return b;
      const { archiveId, archiveNote, ...native } = b;
      return native;
    })
  );
}

const marker = "WAZGAAR/";
const signature = `${marker}2 `;
const header = "|wazgaar:2";

export function appendExtension(native: string, project: ForkProject): string {
  const end = native.indexOf("\r\n");
  if (end < 0 || native.slice(0, end).includes("|wazgaar:") || native.includes(`\r\n${marker}`))
    throw new Error("Expected a native map without an Archive extension");
  return `${native.slice(0, end) + header + native.slice(end)}\r\n${signature}${JSON.stringify(project)}`;
}

// Separate the footer before upstream code sees any records. Native rows can grow independently.
export function splitExtension(data: string[]): { rows: string[]; project?: ForkProject } {
  const rows = data.slice();
  const tagged = rows[0]?.includes("|wazgaar:");
  const footer = rows.findIndex(row => row.startsWith(marker));
  if (!tagged && footer < 0) return { rows };
  if (!rows[0].endsWith(header) || footer < 0 || footer !== rows.length - 1 || !rows[footer].startsWith(signature))
    throw new Error(
      "Missing, duplicate or unsupported Archive extension. Recover a complete map or use a compatible build."
    );
  rows[0] = rows[0].slice(0, -header.length);
  const project = validateProject(JSON.parse(rows.pop()!.slice(signature.length)));
  return { rows, project };
}

const oldExtension = z.strictObject({
  format: z.literal("azgaar-obsidian"),
  schemaVersion: version,
  release: id,
  customLayers: z.array(layer),
  archiveWorldId: id.optional(),
  legacyNotes: z.array(legacyNote).optional()
});

export function readForkData(data: string[], mapVersion: string, project?: ForkProject) {
  const modernSettings = data[1]?.trimStart().startsWith("{");
  const slot: unknown = data[52] ? JSON.parse(data[52]) : [];
  const legacyLayers =
    Array.isArray(slot) &&
    slot.length > 0 &&
    slot.every(value => value && value.geometry === "point" && Array.isArray(value.entities));
  const legacy = !modernSettings && (legacyLayers || Boolean(data[53]) || /^1\.153\.\d+$/.test(mapVersion));
  const burgs: LinkedSettlement[] = data[15] ? JSON.parse(data[15]) : [];
  const notes = data[4]?.trimStart().startsWith("[") ? JSON.parse(data[4]) : undefined;
  let migrationVersion = mapVersion;
  if (legacy) {
    if (project || !Array.isArray(slot) || (slot.length > 0 && !legacyLayers))
      throw new Error("Unrecognized legacy fork layer data");
    project = createProject(
      { customLayers: slot as CustomLayer[], archiveWorldId: data[53] || undefined, archiveLegacyNotes: notes, burgs },
      mapVersion
    );
    migrationVersion = "1.149.2";
  } else {
    if (!Array.isArray(slot) || slot.some(value => !value || !Array.isArray(value.segments)))
      throw new Error("Unrecognized journey data");
    // Slot 53 belongs to legends from upstream 1.156 onward. Only the old fork ever owns this position.
    if (data[53] && /^1\.153\.\d+$/.test(mapVersion)) {
      if (project) throw new Error("Duplicate Archive extensions");
      const saved = oldExtension.safeParse(JSON.parse(data[53]));
      if (!saved.success) throw new Error("Unsupported Obsidian fork data. Use a compatible version to preserve it.");
      project = createProject(
        {
          customLayers: saved.data.customLayers,
          archiveWorldId: saved.data.archiveWorldId,
          archiveLegacyNotes: saved.data.legacyNotes,
          burgs
        },
        saved.data.release
      );
    } else if (!project) {
      project = createProject({ burgs, archiveLegacyNotes: notes }, mapVersion);
    }
  }

  const { customLayers, obsidian, legacyNotes } = project.modules;
  return {
    customLayers: customLayers.layers,
    archiveWorldId: obsidian.worldId,
    legacyNotes: legacyNotes.notes,
    journeys: legacy ? [] : (slot as Journey[]),
    migrationVersion
  };
}

// Reattach identities to the exact native record before replacing the current world.
export function restoreProject(data: string[], project: ForkProject): void {
  const { customLayers, obsidian } = project.modules;
  const burgs: LinkedSettlement[] = JSON.parse(data[15]);
  if (linkedSettlements(burgs).length) throw new Error("Duplicate inline settlement metadata");
  for (const { i, archiveId, archiveNote } of obsidian.settlements) {
    const target = burgs[i];
    if (!target || target.i !== i) throw new Error(`Missing settlement ${i} for an Archive link`);
    target.archiveId = archiveId;
    if (archiveNote) target.archiveNote = archiveNote;
  }
  data[15] = JSON.stringify(burgs);
  if (customLayers.order !== undefined && data[50]) {
    const state = JSON.parse(data[50]);
    if (!Array.isArray(state.order) || state.order.includes("customPoints") || customLayers.order > state.order.length)
      throw new Error("Invalid custom layer order");
    state.order.splice(customLayers.order, 0, "customPoints");
    data[50] = JSON.stringify(state);
  }
}
