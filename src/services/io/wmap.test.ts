import zip from "jszip";
import { describe, expect, it } from "vitest";
import { createProject, restoreProject } from "./fork-data";
import { decodeProject } from "./project-file";
import { decodeWmap, encodeWmap } from "./wmap";

const project = createProject(
  {
    archiveWorldId: "jotun",
    archiveLegacyNotes: [{ id: "old", name: "Harbor", legend: "Mélange 🏔\nSecond line" }],
    burgs: [{ i: 0 }, { i: 1, archiveId: "unchanged", archiveNote: { noteId: "original", path: "Cities/Örn.md" } }]
  },
  "1.155.0"
);
const rows = Array<string>(53).fill("");
rows[0] = "1.153.0|test";
rows[15] = '[0,{"i":1,"name":"Harbor"}]';
rows[52] = "[]";
const native = rows.join("\r\n");

const archive = async () => zip.loadAsync(await (await encodeWmap(native, project)).arrayBuffer());
const bytes = async (container: InstanceType<typeof zip>) =>
  new Uint8Array(await container.generateAsync({ type: "arraybuffer" }));

describe("Archival portable projects", () => {
  it("stores a clean, separately recoverable world and restores the project exactly", async () => {
    const blob = await encodeWmap(native, project);
    const loaded = await decodeProject(await blob.arrayBuffer());
    expect(loaded.project).toEqual(project);
    expect(loaded.rows).toEqual(rows);
    restoreProject(loaded.rows, loaded.project!);
    expect(JSON.parse(loaded.rows[15])[1].archiveNote.path).toBe("Cities/Örn.md");
    const files = await archive();
    expect(Object.keys(files.files).sort()).toEqual([
      "archive/customLayers.json",
      "archive/legacyNotes.json",
      "archive/obsidian.json",
      "manifest.json",
      "world.map"
    ]);
    expect(await files.file("world.map")!.async("string")).toBe(native);
  });
  it("refuses a truncated archive and a missing module", async () => {
    const raw = await bytes(await archive());
    await expect(decodeWmap(raw.slice(0, -7))).rejects.toThrow("Incomplete");
    const broken = await archive();
    broken.remove("archive/obsidian.json");
    await expect(decodeWmap(await bytes(broken))).rejects.toThrow("missing");
  });
  it("detects content tampering even after ZIP checksums were recalculated", async () => {
    const modified = await archive();
    modified.file("world.map", native.replace("Harbor", "Harbou"));
    await expect(decodeWmap(await bytes(modified))).rejects.toThrow("Damaged");
  });
  it("checks the manifest version and decompressed sizes before using data", async () => {
    const modified = await archive();
    const manifest = JSON.parse(await modified.file("manifest.json")!.async("string"));
    modified.file("manifest.json", JSON.stringify({ ...manifest, schemaVersion: 4 }));
    await expect(decodeWmap(await bytes(modified))).rejects.toThrow("unsupported");
    manifest.files["world.map"].bytes = 1;
    modified.file("manifest.json", JSON.stringify(manifest));
    await expect(decodeWmap(await bytes(modified))).rejects.toThrow("size limit");
  });
});
