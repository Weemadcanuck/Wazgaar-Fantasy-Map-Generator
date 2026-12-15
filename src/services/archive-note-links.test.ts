import { describe, expect, it } from "vitest";
import type { Burg } from "@/model/political/burgs-generator";
import { attachArchiveNote } from "./archive-note-links";
import { type ArchiveWorldSnapshot, buildArchiveExportPlan } from "./io/archive-export";

describe("settlement Archive links", () => {
  it("preserves identity through a map round trip, settlement rename, and repeated export", () => {
    const burg: Burg = { i: 1, cell: 0, x: 10, y: 20, name: "Harbor" };
    attachArchiveNote(burg, { noteId: "note-uuid", path: "10_Lore/Harbor (City).md" });
    const identity = burg.archiveId;
    const snapshot: ArchiveWorldSnapshot = {
      info: { mapName: "Test" },
      pack: { burgs: [burg], states: [], provinces: [], cultures: [], religions: [], cells: [] }
    };
    const before = buildArchiveExportPlan(snapshot, { worldId: "test" });
    const restored = JSON.parse(JSON.stringify(burg)) as Burg;
    restored.name = "Renamed Harbor";
    attachArchiveNote(restored, { noteId: "note-uuid", path: "10_Lore/Renamed (City).md" });
    expect(restored.archiveId).toBe(identity);
    snapshot.pack.burgs = [restored];
    const after = buildArchiveExportPlan(snapshot, { worldId: "test" });
    expect(Object.keys(after.manifest.entities)).toEqual(Object.keys(before.manifest.entities));
    const note = after.files.find(file => file.entityKey === "test:burg:1")!;
    expect(note.content.includes(`Archive_entity_id: "${identity}"`)).toBe(true);
    expect(note.content.includes('Archive_note_path: "10_Lore/Renamed (City).md"')).toBe(true);
    expect(buildArchiveExportPlan(snapshot, { worldId: "test" }).files).toEqual(after.files);
  });
});
