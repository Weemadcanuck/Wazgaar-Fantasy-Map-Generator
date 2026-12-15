import { type ForkProject, readForkData, restoreProject, splitExtension } from "./fork-data";
import { decodeWmap } from "./wmap";

export async function decodeProject(input: ArrayBuffer) {
  let bytes = new Uint8Array(input);
  if (bytes[0] === 31 && bytes[1] === 139) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  if (bytes[0] === 80 && bytes[1] === 75) {
    const { native, project } = await decodeWmap(bytes);
    const { rows, project: embedded } = splitExtension(mapRows(native));
    if (embedded) throw new Error("Nested Archive metadata inside world.map");
    return { rows, project };
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const content = text.substring(0, 10).includes("|") ? text : decodeURIComponent(atob(text));
  return splitExtension(mapRows(content));
}

/** Separate old fork fields before the native loader interprets 53 as legends. */
export function prepareProject(rows: string[], version: string, project?: ForkProject) {
  const data = rows.slice();
  const fork = readForkData(data, version, project);
  if (project) restoreProject(data, project);

  if (/^1\.153\./.test(version) || fork.migrationVersion !== version) {
    if (data.slice(54).some(Boolean)) throw new Error("Unrecognized legacy map records");
    data[52] = JSON.stringify(fork.journeys);
    data.length = 53;
  }
  if (version.startsWith("1.162.")) {
    if (data.length < 57 || data.slice(57).some(Boolean)) throw new Error("Incomplete or unsupported map records");
    for (const index of [53, 56]) {
      if (!Array.isArray(JSON.parse(data[index]))) throw new Error("Invalid legends or events");
    }
    const count = data[16].split(",").length;
    for (const index of [54, 55]) {
      const values = data[index].split(",");
      if (values.length !== count || values.some(v => !/^\d{1,3}$/.test(v) || Number(v) > 255))
        throw new Error("Incomplete or invalid prosperity or development data");
    }
  }

  return { data, fork };
}

export function mapRows(content: string): string[] {
  // Only the embedded SVG may have had its internal newlines converted by a text editor.
  return content.replace(/<svg[^>]*id="map"[\s\S]*?<\/svg>/, svg => svg.replace(/\r\n/g, "\n")).split("\r\n");
}
