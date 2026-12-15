// @vitest-environment jsdom
import { expect, it } from "vitest";
import { setViewportTransform } from "@/renderers/viewport/viewport";
import { drawCustomPoints, resizeCustomPoints } from "./draw-custom-points";

it("resizes the full-map clone independently of live zoom and preserves fixed-size items", () => {
  document.body.innerHTML = '<svg><g id="customPoints"></g></svg>';
  globalThis.pack = {
    customLayers: [
      {
        id: "layer-1",
        icon: "custom-test",
        visible: true,
        size: 30,
        entities: [{ id: "item-1", name: "Test", x: 60, y: 70 }]
      },
      {
        id: "layer-2",
        icon: "◆",
        visible: true,
        size: 18,
        resizeOnZoom: false,
        entities: [{ id: "item-2", name: "Fixed", x: 80, y: 90 }]
      }
    ]
  } as unknown as typeof pack;
  setViewportTransform(3, 0, 0);
  drawCustomPoints();
  const root = document.querySelector<SVGGElement>("#customPoints")!;
  const clone = root.cloneNode(true) as SVGGElement;
  resizeCustomPoints(clone, 1);
  expect(root.querySelector("use")?.getAttribute("href")).toBe("#custom-test");
  expect(root.querySelector("svg")?.getAttribute("width")).toBe("14");
  expect(clone.querySelector("svg")?.getAttribute("width")).toBe("30");
  expect(clone.querySelector("svg")?.getAttribute("y")).toBe("40");
  expect(clone.querySelector('[data-custom-point-id="item-2"]')?.getAttribute("width")).toBe("18");
});
