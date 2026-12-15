// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArchiveDirectoryRequest, ArchiveDirectoryResult } from "@/types/archive-export-ipc";
import { loadArchiveExportDiagnostic } from "./archive-export-diagnostics";
import { ArchiveExportDownload, getCurrentArchiveSnapshot } from "./archive-export-download";
import { saveArchiveSimulationOptions } from "./archive-export-profile";

vi.mock("jszip", () => ({ default: FakeZip }));
vi.mock("@/model/map-history", () => ({ mapHistory: [{ created: 1788160068282 }] }));
vi.mock("@/ui/toasts", () => ({ toast: vi.fn() }));
vi.mock("@/ui/dialog/dialog", () => ({ Dialog: { closeAll: vi.fn(), destroy: vi.fn(), open: vi.fn() } }));

const archivedFiles = new Map<string, string>();

class FakeZip {
  file(path: string, content: string) {
    archivedFiles.set(path, content);
    return this;
  }

  async generateAsync() {
    return new Blob(["fake zip"]);
  }
}

beforeEach(() => {
  document.body.innerHTML = '<div id="tooltip"></div><div id="dialogs"></div><input id="mapName" value="Jotun">';
  archivedFiles.clear();
  localStorage.clear();
  vi.restoreAllMocks();

  vi.stubGlobal("options", {
    app: { mode: null },
    map: {
      goods: [{ i: 0, name: "Wood", unit: "pile", value: 1, tags: ["construction"] }],
      lore: { name: "Jotun" },
      units: { population: { scale: 1000, urbanization: { rate: 1 } } }
    }
  });
  globalThis.pack = {
    states: [
      { i: 0, name: "Neutrals" },
      { i: 1, name: "Daraluma", provinces: [3] }
    ],
    provinces: [{ i: 3, name: "Aethenir", state: 1, burg: 1, burgs: [1] }],
    burgs: [{ i: 1, name: "Drelgard", state: 1, culture: 2, cell: 1 }],
    cultures: [
      { i: 0, name: "Wildlands" },
      { i: 2, name: "Gorgorothi Gestalt" }
    ],
    religions: [{ i: 0, name: "No religion" }],
    markets: [{ i: 1, name: "Drelgard Market", centerBurgId: 1, goods: {} }],
    deals: [],
    cells: { province: new Uint16Array([0, 3]), market: new Uint16Array([0, 9]) }
  } as unknown as typeof pack;

  window.electron = undefined;
  window.URL.createObjectURL = vi.fn(() => "blob:archive");
  window.URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

describe("in-application Archive export", () => {
  it("projects polity finance, sales, purchases and state orders without inventing a trade for kept goods", () => {
    Object.assign(pack.states[1], { economy: { treasury: 522, salesTax: 0.07, pollTax: 2 } });
    pack.burgs[1] = { ...pack.burgs[0], i: 1, state: 1 };
    pack.deals = [
      [1, 9, 0, 0, 12, 3, 4, 5, 0.25],
      [1, 9, 0, 2, 3, 4, 0, 0, 0],
      [1, 9, 0, 3, 5, 0, 0, 0, 0],
      [1, 9, 0, 4, 11, 5, 1, 1, 0]
    ];
    const data = getCurrentArchiveSnapshot().pack;
    expect(data.states[1]).toMatchObject({ treasury: 522, salesTax: 0.07, pollTax: 2 });
    expect(data.burgs[1].market).toBe(9);
    expect(data.deals).toMatchObject([
      { i: 0, seller: 1, sellerType: "burg", buyer: 9, buyerType: "market", tariff: 5, carriage: 0.25 },
      { i: 1, seller: 9, sellerType: "market", buyer: 1, buyerType: "burg" },
      { i: 3, seller: 9, sellerType: "market", buyer: 1, buyerType: "state" }
    ]);
  });

  it("omits Azgaar's numeric sentinel and invalid references when projecting settlement markets", async () => {
    pack.burgs = [0, pack.burgs[0], {}] as unknown as typeof pack.burgs;
    await ArchiveExportDownload.downloadArchive();
    const notes = [...archivedFiles.keys()].filter(path => path.includes("/Burgs/"));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("Drelgard");
    expect([...archivedFiles.values()].join("")).not.toContain("burg:undefined");
  });

  it("packages the live map projection under one Archive root", async () => {
    await ArchiveExportDownload.downloadArchive();

    expect(archivedFiles.has("Jotun (Azgaar Archive)/azgaar-archive-manifest.json")).toBe(true);
    expect(archivedFiles.has("Jotun (Azgaar Archive)/States/Daraluma (Azgaar State).md")).toBe(true);
    expect(archivedFiles.has("Jotun (Azgaar Archive)/Burgs/Drelgard (Azgaar Burg).md")).toBe(true);
    expect(localStorage.getItem("archive-export-world-id:1788160068282")).toBe("jotun-1788160068282");
    expect(pack.archiveWorldId).toBe("jotun-1788160068282");
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
  });

  it("reconnects a regenerated map ID to its existing managed folder identity", async () => {
    const writeDirectory = vi
      .fn<(request: ArchiveDirectoryRequest) => Promise<ArchiveDirectoryResult>>()
      .mockResolvedValueOnce({ status: "reconnect", reconnectWorldId: "jotun-original" })
      .mockResolvedValueOnce({ status: "written" });
    window.electron = {
      isElectron: true,
      platform: "win32",
      versions: { electron: "test", chrome: "test", node: "test" },
      archiveExport: { writeDirectory }
    };

    await ArchiveExportDownload.exportToDirectory();

    expect(writeDirectory).toHaveBeenCalledTimes(2);
    expect(writeDirectory.mock.calls[1]?.[0]).toMatchObject({
      reuseLastDirectory: true,
      worldId: "jotun-original"
    });
    expect(pack.archiveWorldId).toBe("jotun-original");
    expect(localStorage.getItem("archive-export-world-id:1788160068282")).toBe("jotun-original");
  });

  it("sends the same export plan through the desktop bridge", async () => {
    localStorage.setItem("archive-export-world-id:1788160068282", "jotun-live");
    const writeDirectory = vi.fn(
      async (_request: ArchiveDirectoryRequest): Promise<ArchiveDirectoryResult> => ({ status: "written" })
    );
    window.electron = {
      isElectron: true,
      platform: "win32",
      versions: { electron: "test", chrome: "test", node: "test" },
      archiveExport: { writeDirectory }
    };

    await ArchiveExportDownload.exportToDirectory();

    expect(writeDirectory).toHaveBeenCalledOnce();
    const request = writeDirectory.mock.calls[0]?.[0];
    expect(request).toBeDefined();
    if (!request) throw new Error("Desktop bridge did not receive an export request");
    expect(request.worldId).toBe("jotun-live");
    expect(request.files).toHaveLength(7);
    expect(request.files.some(file => file.path === "azgaar-archive-manifest.json")).toBe(true);
    expect(loadArchiveExportDiagnostic(localStorage, 1788160068282)).toMatchObject({
      status: "written",
      target: "directory",
      worldId: "jotun-live"
    });
  });

  it("uses the simulation profile saved for the current map", async () => {
    saveArchiveSimulationOptions(localStorage, 1788160068282, {
      population: false,
      economy: true,
      military: false,
      diplomacy: false
    });

    await ArchiveExportDownload.downloadArchive();

    const economy = archivedFiles.get("Jotun (Azgaar Archive)/Simulation/Economy Snapshot.md");
    expect(economy?.includes("Drelgard Market")).toBe(true);
    const manifest = archivedFiles.get("Jotun (Azgaar Archive)/azgaar-archive-manifest.json");
    expect(manifest && JSON.parse(manifest).simulation.categories).toEqual(["economy"]);
  });

  it("prefers the world identity embedded in the map over map-ID keyed browser storage", async () => {
    pack.archiveWorldId = "jotun-stable";
    localStorage.setItem("archive-export-world-id:1788160068282", "jotun-transient");

    await ArchiveExportDownload.downloadArchive();

    const manifest = archivedFiles.get("Jotun (Azgaar Archive)/azgaar-archive-manifest.json");
    expect(manifest && JSON.parse(manifest).worldId).toBe("jotun-stable");
    expect(localStorage.getItem("archive-export-world-id:1788160068282")).toBe("jotun-stable");
  });

  it("opens with a reference-safe profile and disables direct folder export on the web", () => {
    ArchiveExportDownload.openConfiguration();

    expect(document.querySelectorAll<HTMLInputElement>("#archiveExportProfile input:checked")).toHaveLength(0);
    expect(document.querySelectorAll<HTMLInputElement>("#archiveExportProfile input.checkbox")).toHaveLength(4);
    expect(document.querySelectorAll<HTMLLabelElement>("#archiveExportProfile label.checkbox-label")).toHaveLength(4);
    expect(document.querySelector("#archiveExportProfile")?.classList).toContain("archive-export-dialog");
    expect(document.querySelector<HTMLButtonElement>("#archiveExportDirectory")?.disabled).toBe(true);
    expect(document.querySelector("#archiveExportProfileStatus")?.textContent).toContain("Reference-safe profile");

    document.querySelector<HTMLButtonElement>("#archiveExportFullPreset")?.click();

    expect(document.querySelectorAll<HTMLInputElement>("#archiveExportProfile input:checked")).toHaveLength(4);
    expect(document.querySelector("#archiveExportProfileStatus")?.textContent).toContain(
      "4 optional simulation categories"
    );
  });

  it("shows current package contents, ownership, and the last export", async () => {
    await ArchiveExportDownload.downloadArchive();

    ArchiveExportDownload.openDiagnostics();

    const diagnostics = document.querySelector("#archiveExportDiagnostics")?.textContent;
    expect(diagnostics).toContain("jotun-1788160068282");
    expect(diagnostics).toContain("2 polities, 1 territories, 1 settlements, 2 cultures");
    expect(diagnostics).toContain("Authored Archive prose and canon fields");
    expect(diagnostics).toContain("downloaded");
    expect(document.querySelector("#archiveExportDiagnostics")?.classList).toContain("archive-export-dialog");
    expect(document.querySelectorAll("#archiveExportDiagnostics details")).toHaveLength(1);
  });
});
