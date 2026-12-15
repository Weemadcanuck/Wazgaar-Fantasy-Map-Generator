// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { previewInfo } from "./preview-info";

vi.mock("@/services/versioning", () => ({ VERSION: "9.8.7" }));

afterEach(() => vi.unstubAllGlobals());

it("uses the map version, edition and runtime on About", () => {
  vi.stubGlobal("electron", { isElectron: true });
  document.body.innerHTML = previewInfo(true);
  expect(document.querySelector("#aboutVersion")?.textContent).toBe("9.8.7");
  expect(document.body.textContent).toContain("Azgaar Obsidian Fork");
  expect(document.body.textContent).toContain("Desktop · .map");
  expect(document.body.textContent).not.toMatch(/Stage|Preview/i);
});

it("identifies the web app and avoids reusing the About tab's ID in a dialog", () => {
  document.body.innerHTML = previewInfo();
  expect(document.body.textContent).toContain("9.8.7");
  expect(document.body.textContent).toContain("Web");
  expect(document.querySelector("#aboutVersion")).toBeNull();
});
