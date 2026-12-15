import { link, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { saveProjectCopy } from "./project-writer";

vi.mock("node:fs/promises", async importOriginal => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, link: vi.fn(actual.link), readFile: vi.fn(actual.readFile) };
});

it("cleans up after readback and publication failures and can retry without losing the original", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "map-interruption-"));
  try {
    const dest = path.join(dir, "Recovery.map");
    await writeFile(dest, "existing");
    const bytes = Buffer.from("edited world");
    vi.mocked(readFile).mockResolvedValueOnce(Buffer.from("short"));
    await expect(saveProjectCopy(dest, bytes)).rejects.toThrow(/verified/);
    expect(await readdir(dir)).toEqual(["Recovery.map"]);
    vi.mocked(link).mockRejectedValueOnce(Object.assign(new Error("disk full"), { code: "ENOSPC" }));
    await expect(saveProjectCopy(dest, bytes)).rejects.toThrow("disk full");
    expect(await readdir(dir)).toEqual(["Recovery.map"]);
    const name = await saveProjectCopy(dest, bytes);
    expect(await readFile(path.join(dir, name))).toEqual(bytes);
    expect(await readFile(dest, "utf8")).toBe("existing");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("publishes verified copies without overwriting a world, even for simultaneous saves", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "map-write-"));
  try {
    const dest = path.join(dir, "Jotun.wmap");
    await writeFile(dest, "original");
    const names = await Promise.all(["A", "B"].map(s => saveProjectCopy(dest, Buffer.from(s))));
    expect(new Set(names).size).toBe(2);
    expect(await readFile(dest, "utf8")).toBe("original");
    expect(await readFile(path.join(dir, names[0]), "utf8")).toBe("A");
    expect(await readFile(path.join(dir, names[1]), "utf8")).toBe("B");
    await expect(saveProjectCopy(dest, new Uint8Array())).rejects.toThrow();
    await expect(saveProjectCopy(path.join(dir, "lore.md"), Buffer.from("x"))).rejects.toThrow();
    expect(await readdir(dir)).toHaveLength(3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
