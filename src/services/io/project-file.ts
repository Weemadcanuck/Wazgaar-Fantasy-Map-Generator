import { splitExtension } from "./fork-data";

export async function decodeProject(input: ArrayBuffer) {
  let bytes = new Uint8Array(input);
  if (bytes[0] === 31 && bytes[1] === 139) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  if (bytes[0] === 80 && bytes[1] === 75) throw new Error("Open .wmap projects in the Archival edition.");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const content = text.substring(0, 10).includes("|") ? text : decodeURIComponent(atob(text));
  return splitExtension(mapRows(content));
}

export function mapRows(content: string): string[] {
  // Only the embedded SVG may have had its internal newlines converted by a text editor.
  return content.replace(/<svg[^>]*id="map"[\s\S]*?<\/svg>/, svg => svg.replace(/\r\n/g, "\n")).split("\r\n");
}
