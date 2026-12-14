import { describe, expect, it } from "vitest";
import type { CustomLayer } from "@/types/custom-layers";
import {
  appendExtension,
  createProject,
  nativeSettlements,
  readForkData,
  restoreProject,
  splitExtension,
  validateProject
} from "./fork-data";
import { decodeProject } from "./project-file";

const serializeForkData = (
  source: { customLayers: CustomLayer[]; archiveWorldId?: string; archiveLegacyNotes?: unknown[] },
  release: string
) =>
  JSON.stringify({
    format: "azgaar-obsidian",
    schemaVersion: 1,
    release,
    customLayers: source.customLayers,
    archiveWorldId: source.archiveWorldId,
    legacyNotes: source.archiveLegacyNotes
  });

const layer: CustomLayer = {
  id: "layer-id",
  name: "Landmark",
  pluralName: "Landmarks",
  geometry: "point",
  icon: "X",
  color: "#ffffff",
  visible: false,
  archiveExport: true,
  fields: [],
  entities: [
    { id: "point-id", name: "Tower", x: 10, y: 20, cell: 3, authority: "authored", notes: "Keep this", values: {} }
  ]
};
const data = (settings: string, slot52: unknown, slot53 = "") => {
  const rows = Array<string>(54).fill("");
  rows[1] = settings;
  rows[52] = JSON.stringify(slot52);
  rows[53] = slot53;
  return rows;
};

describe("fork save compatibility", () => {
  it("moves legacy custom layers into the labelled extension without creating journeys", () => {
    const old = data("km|3|square", [layer], "world-id");
    const notes = [{ id: "regiment9-4", name: "Regiment", legend: "Preserve original text" }];
    old[4] = JSON.stringify(notes);
    const before = [...old];
    const loaded = readForkData(old, "1.153.9");
    expect(loaded).toEqual({
      customLayers: [layer],
      archiveWorldId: "world-id",
      legacyNotes: notes,
      journeys: [],
      migrationVersion: "1.149.2"
    });
    expect(old).toEqual(before);
    const saved = data(
      "{}",
      loaded.journeys,
      serializeForkData({ ...loaded, archiveLegacyNotes: loaded.legacyNotes }, "1.154.0")
    );
    expect(readForkData(saved, "1.153.0")).toEqual({ ...loaded, migrationVersion: "1.153.0" });
  });

  it("preserves journeys and custom layers together through a round trip", () => {
    const journeys = [{ i: 1, name: "Route", segments: [{ points: [[1, 2, 3]] }] }];
    const rows = data(
      "{}",
      journeys,
      serializeForkData({ customLayers: [layer], archiveWorldId: "world-id" }, "1.154.0")
    );
    const loaded = readForkData(rows, "1.153.0");
    expect(loaded.journeys).toEqual(journeys);
    expect(loaded.customLayers).toEqual([layer]);
    expect(readForkData(data("{}", journeys), "1.153.0").customLayers).toEqual([]);
  });

  it("recognizes an empty legacy fork and leaves genuine old upstream versions alone", () => {
    expect(readForkData(data("km|3", []), "1.153.5").migrationVersion).toBe("1.149.2");
    expect(readForkData(data("km|3", []), "1.140.0").migrationVersion).toBe("1.140.0");
  });

  it("rejects unknown extension versions rather than discarding their data", () => {
    expect(() => readForkData(data("{}", [], '{"format":"azgaar-obsidian","schemaVersion":2}'), "1.153.0")).toThrow(
      "Unsupported"
    );
    expect(() => readForkData(data("{}", [layer]), "1.153.0")).toThrow("journey");
  });
});

describe("independent Archive records", () => {
  const linked = {
    i: 1,
    name: "Harbor",
    archiveId: "stable-id",
    archiveNote: { noteId: "known", path: "Lore/Harbor.md" }
  };
  const source = { archiveWorldId: "jotun", customLayers: [layer], burgs: [{ i: 0 }, linked] };
  const input = () => {
    const rows = data("{}", []).slice(0, 53);
    rows[0] = "1.153.0|Test";
    rows[15] = nativeSettlements(source.burgs);
    rows[50] = JSON.stringify({ order: ["ocean", "labels"], active: ["ocean"] });
    return rows;
  };

  it("keeps native records byte-for-byte at any extension offset, including legends, economy and events", () => {
    const project = createProject(source, "1.155.0", 1);
    for (const extra of [[], ['[{"id":1}]', "1,2", "3,4", '[{"kind":"event"}]'], Array(20).fill("future record")]) {
      const rows = input().concat(extra);
      rows[0] = "1.162.0|Test";
      const native = rows.join("\r\n");
      const parsed = splitExtension(appendExtension(native, project).split("\r\n"));
      expect(parsed.rows).toEqual(rows);
      expect(parsed.project).toEqual(project);
      const fork = readForkData(parsed.rows, "1.162.0", parsed.project);
      expect(fork.customLayers).toEqual([layer]);
      expect(fork.archiveWorldId).toBe("jotun");
      expect(fork.migrationVersion).toBe("1.162.0");
    }
  });

  it("restores settlement UUIDs, vault links and layer order without modifying the live settlement", () => {
    const rows = input();
    expect(rows[15].includes("archive")).toBe(false);
    expect(rows[15].includes("Harbor.md")).toBe(false);
    const project = createProject(source, "1.155.0", 1);
    restoreProject(rows, project);
    expect(JSON.parse(rows[15])[1]).toEqual(linked);
    expect(JSON.parse(rows[50]).order).toEqual(["ocean", "customPoints", "labels"]);
    expect(() => restoreProject(rows, project)).toThrow("Duplicate");
  });

  it("rejects missing or duplicate extensions, damaged records and unknown module versions", () => {
    const project = createProject(source, "1.155.0");
    const rows = appendExtension(input().join("\r\n"), project).split("\r\n");
    expect(() => splitExtension(rows.slice(0, -1))).toThrow("Missing");
    expect(() => splitExtension([...rows, rows.at(-1)!])).toThrow("duplicate");
    expect(() => splitExtension([...rows.slice(0, -1), "WAZGAAR/2 {"])).toThrow();
    expect(() => splitExtension(rows.map(r => r.replace("WAZGAAR/2", "WAZGAAR/3")))).toThrow("unsupported");
    expect(() => validateProject({ ...project, modules: { ...project.modules, extra: { version: 1 } } })).toThrow(
      "Unsupported"
    );
    expect(() => validateProject({ ...project, schemaVersion: 3 })).toThrow("Unsupported");
    expect(() =>
      validateProject({ ...project, modules: { ...project.modules, obsidian: { version: 2, settlements: [] } } })
    ).toThrow("Unsupported");
  });

  it("rejects identity collisions, orphaned links and nonportable paths", () => {
    expect(() => createProject({ ...source, customLayers: [layer, layer] }, "1")).toThrow("Duplicate");
    expect(() => createProject({ burgs: [{ i: 0 }, linked, { ...linked, i: 2 }] }, "1")).toThrow("Duplicate");
    const missing = input();
    missing[15] = "[0]";
    expect(() => restoreProject(missing, createProject(source, "1"))).toThrow("Missing settlement");
    for (const path of ["../out.md", "C:\\private.md", "/tmp/other.md", "bad.txt"])
      expect(() =>
        createProject({ burgs: [{ i: 0 }, { ...linked, archiveNote: { noteId: "x", path } }] }, "1")
      ).toThrow("Unsupported");
  });

  it("decodes native, base64 and gzipped projects through the same reader", async () => {
    const full = appendExtension(input().join("\r\n"), createProject(source, "1"));
    const raw = new Blob([full]);
    const gzip = new Response(raw.stream().pipeThrough(new CompressionStream("gzip")));
    for (const payload of [raw, new Blob([btoa(encodeURIComponent(full))]), gzip]) {
      const parsed = await decodeProject(await payload.arrayBuffer());
      expect(parsed.rows).toEqual(input());
      expect(parsed.project?.modules.obsidian.worldId).toBe("jotun");
    }
    expect((await decodeProject(await new Blob([input().join("\r\n")]).arrayBuffer())).project).toBeUndefined();
  });
});
