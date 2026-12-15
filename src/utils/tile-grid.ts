interface TileSettings {
  cols: number;
  rows: number;
  scale: number;
}

function rowName(index: number): string {
  let name = "";
  for (let i = index + 1; i > 0; i = Math.floor((i - 1) / 26)) {
    name = String.fromCharCode(65 + ((i - 1) % 26)) + name;
  }
  return name;
}

// Each column contributes one scaled map width to the stitched image.
export function tileGrid({ width, height }: { width: number; height: number }, { cols, rows, scale }: TileSettings) {
  const count = cols * rows;
  // The ZIP also carries a schema and uses a 16-bit file count.
  if (![cols, rows].every(n => Number.isSafeInteger(n) && n > 0) || count > 65534) {
    throw new Error("Choose whole numbers of rows and columns with at most 65,534 tiles.");
  }
  const tileWidth = Math.round(width * scale);
  const tileHeight = Math.round((height * scale * cols) / rows);
  if (![tileWidth, tileHeight].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error("Invalid tile dimensions");
  function* tiles() {
    for (let row = 0; row < rows; row++) {
      const y = (height * row) / rows;
      const h = (height * (row + 1)) / rows - y;
      for (let col = 0; col < cols; col++) {
        const x = (width * col) / cols;
        const w = (width * (col + 1)) / cols - x;
        yield { name: rowName(row) + (col + 1), x, y, w, h };
      }
    }
  }
  return { tiles, count, tileWidth, tileHeight, totalWidth: tileWidth * cols, totalHeight: tileHeight * rows };
}
