import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { saveProjectCopy } from "./project-writer";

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
