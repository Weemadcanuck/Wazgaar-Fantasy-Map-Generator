// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareReliefPreviews, reliefPreview, stopReliefPreviews } from "./relief-previews";

const key = "#relief-simple-hill-1";
const shapes = Array.from({ length: 4000 }, () => ({ href: key }));
const terrain = document.createElementNS("http://www.w3.org/2000/svg", "g");
let urls = 0;

beforeEach(() => {
  terrain.classList.remove("draggable");
  terrain.setAttribute("stroke", "#222222");
  document.body.innerHTML = '<svg><defs><symbol id="relief-simple-hill-1"><path d="M2 2"/></symbol></defs></svg>';
  urls = 0;
  vi.stubGlobal(
    "Image",
    class {
      async decode() {}
    }
  );
  vi.stubGlobal("URL", { createObjectURL: () => `blob:${++urls}`, revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage() {}
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(cb => cb(new Blob()));
});

afterEach(() => {
  stopReliefPreviews();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("shares one preview and keeps edits, custom icons, small maps and close zooms in vector form", async () => {
  await prepareReliefPreviews(terrain, shapes.slice(0, 10), vi.fn());
  expect(urls).toBe(0);
  await prepareReliefPreviews(terrain, shapes, vi.fn());
  expect(reliefPreview(key, 15, 2)).toBe("blob:2");
  expect(reliefPreview("#custom-me", 15, 2)).toBeUndefined();
  expect(reliefPreview(key, 30, 10)).toBeUndefined();
  terrain.classList.add("draggable");
  expect(reliefPreview(key, 15, 2)).toBeUndefined();
  expect(urls).toBe(2);
});

it("discards outdated artwork on a stroke change and releases its URLs on erase", async () => {
  const pending = prepareReliefPreviews(terrain, shapes, vi.fn());
  terrain.setAttribute("stroke", "#000099");
  await prepareReliefPreviews(terrain, shapes, vi.fn());
  await pending;
  expect(reliefPreview(key, 10, 1)).toBe("blob:4");
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:3");
  stopReliefPreviews();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:4");
  expect(reliefPreview(key, 10, 1)).toBeUndefined();
});

it("falls back to the original icon if decoding fails", async () => {
  vi.spyOn(Image.prototype, "decode").mockRejectedValue(new Error("unsupported"));
  await prepareReliefPreviews(terrain, shapes, vi.fn());
  expect(reliefPreview(key, 15, 2)).toBeUndefined();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
});
