import { expect, it } from "vitest";
import { tileGrid } from "./tile-grid";

it("covers both edges on an uneven grid and reports the size actually exported", () => {
  const { tiles, totalWidth, totalHeight, tileWidth, tileHeight } = tileGrid(
    { width: 1001, height: 701 },
    { cols: 3, rows: 2, scale: 2 }
  );
  const cells = [...tiles()];
  expect(cells.map(t => t.name)).toEqual(["A1", "A2", "A3", "B1", "B2", "B3"]);
  expect(cells[0].x + cells[0].w).toBe(cells[1].x);
  expect(cells[5].x + cells[5].w).toBe(1001);
  expect(cells[5].y + cells[5].h).toBe(701);
  expect(totalWidth).toBe(tileWidth * 3);
  expect(totalHeight).toBe(tileHeight * 2);
  expect([totalWidth, totalHeight]).toEqual([6006, 4206]);
});

it("terminates even with more rows than source pixels", () => {
  const grid = tileGrid({ width: 7, height: 17 }, { cols: 2, rows: 27, scale: 1 });
  expect([...grid.tiles()].at(-1)?.name).toBe("AA2");
  expect(grid.count).toBe(54);
});

it("rejects invalid ZIP counts before drawing any previews", () => {
  for (const rows of [0, -1, 2.3, 32768, Infinity]) {
    expect(() => tileGrid({ width: 100, height: 100 }, { cols: 2, rows, scale: 1 })).toThrow();
  }
});
