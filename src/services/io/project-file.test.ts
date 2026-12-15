import { describe, expect, it } from "vitest";
import { appendExtension, createProject } from "./fork-data";
import { decodeProject, prepareProject } from "./project-file";
import { encodeWmap } from "./wmap";

const version = "1.162.0";
const project = createProject(
  {
    archiveWorldId: "coast",
    burgs: [{ i: 0 }, { i: 1, archiveId: "burg-a", archiveNote: { noteId: "harbour", path: "Towns/Port.md" } }],
    archiveLegacyNotes: [{ id: "burg1", name: "Port", legend: "Old port" }]
  },
  version,
  1
);

function world() {
  const rows = Array<string>(57).fill("");
  rows[0] = `${version}|example`;
  rows[1] = "{}";
  rows[15] = '[0,{"i":1,"name":"Port"}]';
  rows[16] = "0,1,2";
  rows[49] = "[]";
  rows[50] = '{"order":["ocean","labels"],"active":["ocean"]}';
  rows[52] = '[{"i":1,"name":"Passage","segments":[]}]';
  rows[53] = '[{"name":"Coast","items":[[1,"#112233","Harbour"]]}]';
  rows[54] = "0,45,255";
  rows[55] = "1,3,4";
  rows[56] = '[{"i":1,"type":"custom","name":"Settlement","start":"140"}]';
  return rows;
}

describe("1.162 project migration", () => {
  it.each(["native", "obsidian", "archival"])("preserves legends, events and every cell field in %s", async format => {
    const rows = world();
    const native = rows.join("\r\n");
    const blob =
      format === "archival"
        ? await encodeWmap(native, project)
        : new Blob([format === "obsidian" ? appendExtension(native, project) : native]);
    const decoded = await decodeProject(await blob.arrayBuffer());
    const { data, fork } = prepareProject(decoded.rows, version, decoded.project);
    expect(data.slice(52)).toEqual(rows.slice(52));
    expect(data[49]).toBe("[]");
    expect(fork.journeys).toEqual(JSON.parse(rows[52]));
    expect(decoded.rows).toEqual(rows);
    if (format === "native") expect(fork.archiveWorldId).toBeUndefined();
    else {
      expect(fork.archiveWorldId).toBe("coast");
      expect(JSON.parse(data[15])[1].archiveNote.path).toBe("Towns/Port.md");
      expect(JSON.parse(data[50]).order).toEqual(["ocean", "customPoints", "labels"]);
    }
  });
  it("removes a schema 1 fork object before the engine reads legends", () => {
    const rows = world().slice(0, 54);
    rows[53] = JSON.stringify({
      format: "azgaar-obsidian",
      schemaVersion: 1,
      release: "1.154.9",
      archiveWorldId: "kept",
      customLayers: []
    });
    const { data, fork } = prepareProject(rows, "1.153.0");
    expect(data[53]).toBeUndefined();
    expect(data[52]).toBe(rows[52]);
    expect(fork.archiveWorldId).toBe("kept");
    expect(rows[53]).toContain("kept");
  });
  it.each([
    [53, "{}"],
    [54, "0,5"],
    [55, "0,1,256"],
    [56, "null"]
  ] as const)("rejects invalid record %i before loading", (index, value) => {
    const rows = world();
    rows[index] = value;
    expect(() => prepareProject(rows, version)).toThrow();
  });
  it("rejects partial input and extra records the current writer would lose", () => {
    expect(() => prepareProject(world().slice(0, -1), version)).toThrow();
    expect(() => prepareProject([...world(), "unexpected"], version)).toThrow();
  });
});
