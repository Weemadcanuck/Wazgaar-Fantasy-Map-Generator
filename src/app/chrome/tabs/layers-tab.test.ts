// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { CustomLayers } from "@/model/annotations/custom-layers";
import { ensureEl } from "@/utils/node-utils";

const editor = vi.hoisted(() => ({ open: vi.fn(), create: vi.fn() }));
vi.mock("@/controllers", () => ({ Controllers: { CustomLayersEditor: editor } }));
vi.mock("@/renderers/layers", () => ({ Layers: { all: [], draw: vi.fn(), subscribe: vi.fn() } }));
vi.mock("@/renderers/viewport/viewport-renderer", () => ({ ViewportLayers: {} }));

beforeAll(async () => {
  document.body.innerHTML = '<div id="layersContent"></div>';
  vi.stubGlobal("pack", { customLayers: [] });
  vi.stubGlobal("options", { map: { viewOnly: false }, app: {} });
  await import("./layers-tab");
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  options.map.viewOnly = false;
  CustomLayers.initiate();
});

const button = () => document.querySelector<HTMLButtonElement>("#mapLayers [data-custom-layer]")!;
const edit = () => button().dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));

it("keeps custom layers in sync with the model and renders user names as text", () => {
  const layer = CustomLayers.createLayer({ name: "Site", pluralName: "Red <em>Sites</em>" });
  expect(button().textContent).toBe(layer.pluralName);
  expect(button().childElementCount).toBe(0);
  button().click();
  expect(layer.visible).toBe(false);
  expect(button().getAttribute("aria-pressed")).toBe("false");
  CustomLayers.updateLayer(layer.id, { visible: true, pluralName: "Sites" });
  expect(button().textContent).toBe("Sites");
  expect(button().getAttribute("aria-pressed")).toBe("true");
  CustomLayers.removeLayer(layer.id);
  expect(button()).toBeNull();
});

it("opens the chosen layer without toggling it and keeps editing out of view-only maps", () => {
  const layer = CustomLayers.createLayer({ name: "Site" });
  edit();
  expect(editor.open).toHaveBeenCalledWith(layer.id);
  expect(layer.visible).toBe(true);
  ensureEl("addCustomLayerButton").click();
  options.map.viewOnly = true;
  edit();
  ensureEl("addCustomLayerButton").click();
  expect(editor.open).toHaveBeenCalledOnce();
  expect(editor.create).toHaveBeenCalledOnce();
});
