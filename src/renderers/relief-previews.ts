import { findEl } from "@/utils/node-utils";
import { escapeHtml } from "@/utils/string-utils";

// Store repeated artwork once. The live view may use it while the original vectors remain the source for edits and exports.
const side = 160;
const maxIcons = 64;
const minRelief = 4000;
let palette = "";
let images = new Map<string, string>();
let generation = 0;
let observer: MutationObserver | undefined;
let watching: SVGGElement | undefined;
let requested = "";
let pending: Promise<void> | undefined;

async function rasterize(href: string, color: string): Promise<string | undefined> {
  const symbol = findEl<SVGSymbolElement>(href.slice(1));
  if (symbol?.tagName !== "symbol" || symbol.querySelector("use, image")) return;
  const markup = new XMLSerializer().serializeToString(symbol);
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" stroke="${escapeHtml(color)}"><defs>${markup}</defs><use href="${escapeHtml(href)}" width="${side}" height="${side}"/></svg>`;
  const url = URL.createObjectURL(new Blob([source], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(image, 0, 0);
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
    if (png) return URL.createObjectURL(png);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function clearImages(): void {
  generation++;
  pending = undefined;
  requested = "";
  for (const url of images.values()) URL.revokeObjectURL(url);
  images = new Map();
}

export function stopReliefPreviews(): void {
  observer?.disconnect();
  watching = undefined;
  clearImages();
}

export function prepareReliefPreviews(
  terrain: SVGGElement,
  shapes: readonly { href: string }[],
  refresh: () => void
): Promise<void> | undefined {
  if (shapes.length < minRelief || !globalThis.Image?.prototype.decode) {
    stopReliefPreviews();
    return;
  }
  const color = terrain.getAttribute("stroke") ?? "none";
  if (terrain !== watching) {
    stopReliefPreviews();
    watching = terrain;
    observer = new MutationObserver(refresh);
    observer.observe(terrain, { attributes: true, attributeFilter: ["stroke", "class"] });
  }
  if (palette !== color) {
    clearImages();
    palette = color;
  }
  // Only the bundled relief sets. Custom icons may carry their own images and change in place.
  const keys = [...new Set(shapes.map(shape => shape.href))]
    .filter(key => key.startsWith("#relief-"))
    .slice(0, maxIcons);
  const signature = keys.join(" ");
  if (requested === signature) return pending;
  clearImages();
  requested = signature;
  const epoch = generation;
  const next = new Map<string, string>();
  pending = Promise.all(
    keys.map(async key => {
      try {
        const url = await rasterize(key, color);
        if (!url) return;
        if (epoch === generation) next.set(key, url);
        else URL.revokeObjectURL(url);
      } catch {
        // A platform that cannot decode this symbol keeps drawing its vector.
      }
    })
  ).then(() => {
    if (epoch === generation) {
      images = next;
      pending = undefined;
    } else {
      for (const url of next.values()) URL.revokeObjectURL(url);
    }
  });
  return pending;
}

export function reliefPreview(href: string, size: number, scale: number): string | undefined {
  if (!images.size || !watching || watching.classList.contains("draggable")) return;
  if (size * scale * window.devicePixelRatio > side) return;
  return images.get(href);
}
