import type { IconSetId } from "@/model/icon-sets";
import { Icons } from "@/model/icons";
import type { ReliefIcon } from "@/model/physical/relief-generator";
import { Relief } from "@/model/physical/relief-generator";
import type { Layer } from "@/renderers/layer";
import { Layers } from "@/renderers/layers";
import {
  type Box,
  boundsIntersect,
  Scene,
  ViewportLayers,
  type ViewportRenderContext
} from "@/renderers/viewport/viewport-renderer";
import { log } from "@/utils/logger";
import { findEl } from "@/utils/node-utils";
import { escapeHtml } from "@/utils/string-utils";
import { prepareReliefPreviews, reliefPreview, stopReliefPreviews } from "./relief-previews";

/** an icon as drawn: `id` is its index in `pack.relief`, the box is the drawn one */
interface ReliefShape extends Box {
  id: string;
  href: string;
  x: number;
  y: number;
  size: number;
}

const scene = new Scene<ReliefShape>(); // an erased layer has no scene, an empty one still draws
const layer = ViewportLayers.register({ id: "relief", render: reconcileRelief });
const rendered = new WeakMap<Element, ReliefShape>();
let drawId = 0;
let preparing = false;
let frameId: number | null = null;

/** the icon sets the layer draws with */
export const getReliefIconSets = (): IconSetId[] =>
  Relief.requiredIconSets(pack.relief ?? [], styles.relief.options.set);

function setPreparing(value: boolean): void {
  preparing = value;
  const status = findEl("reliefRenderStatus");
  if (status) status.hidden = !value;
}

export async function drawRelief(): Promise<void> {
  if (!pack.relief || pack.reliefPending) Relief.generate();
  const id = ++drawId;
  setPreparing(true);
  try {
    const shapes = buildShapes();
    scene.replace(shapes); // drawn from now: an export meanwhile takes the relief and loads its icons
    const sets = getReliefIconSets();
    if (!Icons.areSettled(sets)) await Icons.loadAll(sets); // settled icons draw at once, within the caller's log group

    if (id !== drawId) return;
    const terrain = Layers.get("relief").find();
    if (terrain) {
      const pending = prepareReliefPreviews(terrain, shapes, redrawRelief);
      if (pending) await pending;
    }
  } finally {
    if (id === drawId) setPreparing(false);
  }
  if (id !== drawId) return;
  log.time("drawRelief");
  layer.render();
  log.timeEnd("drawRelief");
}

export const redrawRelief = (): void => {
  if (frameId !== null) return;
  frameId = requestAnimationFrame(() => {
    frameId = null;
    Layers.draw("relief");
  });
};

/** the icon a rendered `<use>` stands for: `data-id` is its index in `pack.relief` as of the last draw */
export const getReliefIcon = (dataId: string): ReliefIcon | undefined => pack.relief?.[Number(dataId)];

export function removeRelief(layer: Layer): void {
  drawId++;
  setPreparing(false);
  stopReliefPreviews();
  scene.invalidate();
  layer.getEl().replaceChildren();
}

function buildShapes(): ReliefShape[] {
  const { set, size } = styles.relief.options; // size is a render multiplier: the stored size stays as it is
  const hrefs = new Map<string, string>(); // a map draws a handful of symbols thousands of times

  return (pack.relief ?? []).map((icon, index) => {
    const drawn = icon.s * size;
    const shift = (drawn - icon.s) / 2; // scale around the icon's centre, so it stays on its cell point
    const x = icon.x - shift;
    const y = icon.y - shift;
    const symbol = Relief.symbolId(icon, set);
    let href = hrefs.get(symbol);
    if (href === undefined) {
      href = Icons.href(symbol);
      hrefs.set(symbol, href);
    }
    return { id: String(index), href, x, y, size: drawn, x0: x, y0: y, x1: x + drawn, y1: y + drawn };
  });
}

/** Keep the icons still in view, add the ones coming into it; the paint order stays the data order */
function reconcileRelief({ root, bounds }: ViewportRenderContext): void {
  const terrain = Layers.get("relief").find(root);
  if (!terrain) return;
  if (!scene.valid || !Layers.isOn("relief")) return void terrain.replaceChildren();

  const live = root === document;
  // Zoom and load can ask for a redraw before the first batch of symbols is ready.
  // A clone always takes the latest data, even while that batch is being prepared.
  if (live && preparing) return;
  const shapes = live ? scene.values() : buildShapes();
  if (!live) terrain.replaceChildren(); // the clone may contain previews. Export from the original vector source.
  const visible: ReliefShape[] = [];
  for (const shape of shapes) {
    if (!boundsIntersect(shape, bounds)) continue;
    const preview = live && reliefPreview(shape.href, shape.size, bounds.scale);
    visible.push(preview ? { ...shape, href: preview } : shape);
  }
  const visibleById = new Map(visible.map(shape => [shape.id, shape]));

  const elements = new Map<string, Element>();
  for (const child of Array.from(terrain.children)) {
    const id = child.getAttribute("data-id");
    const shape = id === null ? undefined : visibleById.get(id);
    if (shape && child.tagName === (shape.href.startsWith("blob:") ? "image" : "use")) elements.set(shape.id, child);
    else child.remove();
  }

  if (!elements.size) {
    terrain.innerHTML = getMarkup(visible); // nothing kept: one parse
    remember(terrain.children, visible);
    return;
  }

  // the new icons are parsed in one go; each goes before the next kept one
  const added = visible.filter(shape => !elements.has(shape.id));
  const parsed = terrain.ownerDocument.createElementNS(terrain.namespaceURI, "g");
  parsed.innerHTML = getMarkup(added);
  const nodes = Array.from(parsed.children);
  remember(nodes, added);

  let next: ChildNode | null = terrain.firstChild;
  let n = 0;
  for (const shape of visible) {
    const element = elements.get(shape.id);
    if (!element) {
      terrain.insertBefore(nodes[n++], next);
      continue;
    }
    if (rendered.get(element) !== shape) update(element, shape); // the data or style changed since it was drawn
    next = element.nextSibling;
  }
}

function getMarkup(shapes: ReliefShape[]): string {
  return shapes
    .map(
      ({ id, href, x, y, size }) =>
        `<${href.startsWith("blob:") ? "image" : "use"} href="${escapeHtml(href)}" data-id="${id}" x="${x}" y="${y}" width="${size}" height="${size}"/>`
    )
    .join("");
}

function remember(elements: ArrayLike<Element>, shapes: ReliefShape[]): void {
  for (let i = 0; i < shapes.length; i++) rendered.set(elements[i], shapes[i]);
}

function update(element: Element, shape: ReliefShape): void {
  const previous = rendered.get(element);
  rendered.set(element, shape);
  const { href, x, y, size } = shape;
  if (previous?.href === href && previous.x === x && previous.y === y && previous.size === size) return;
  element.setAttribute("href", href);
  element.setAttribute("x", String(x));
  element.setAttribute("y", String(y));
  element.setAttribute("width", String(size));
  element.setAttribute("height", String(size));
}
