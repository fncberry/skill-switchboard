// Makes the app icons and the picture in the installer for Windows from the drawings in
// src-tauri/icons/source. Run it after changing one:
//
//   node scripts/icons.mjs
//
// `tauri icon` alone shrinks one drawing to every size, which blurs the small ones. Here each
// small size has a drawing of its own, with the edges on whole pixels.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

const icons = "src-tauri/icons";
const work = mkdtempSync(join(tmpdir(), "icons-"));

/** Draws a file from the source folder at these sizes, and returns the folder with the results. */
function draw(source, ...sizes) {
  const out = join(work, source);
  const tauri = "node_modules/@tauri-apps/cli/tauri.js";
  const wanted = sizes.flatMap((size) => ["-p", String(size)]);
  const command = [tauri, "icon", `${icons}/source/${source}.svg`, "-o", out, ...wanted];
  execFileSync(process.execPath, command, { stdio: "pipe" });
  return out;
}

/** The colours of a picture that `tauri icon` made: 8 bit RGBA, row by row. */
function pixels(png, size) {
  const data = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") {
      data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    }
  }
  const raw = inflateSync(Buffer.concat(data));
  const row = size * 4;
  const out = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const left = x < 4 ? 0 : out[y * row + x - 4];
      const up = y === 0 ? 0 : out[(y - 1) * row + x];
      const corner = x < 4 || y === 0 ? 0 : out[(y - 1) * row + x - 4];
      const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter];
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + guess;
    }
  }
  return out;
}

function paeth(left, up, corner) {
  const guess = left + up - corner;
  const [a, b, c] = [left, up, corner].map((value) => Math.abs(guess - value));
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

/** One picture of an .ico file. Only 256 pixels may be a PNG, the others have to be bitmaps. */
function layer(png, size) {
  if (size === 256) return png;
  const rgba = pixels(png, size);
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // The colours and the mask below them.
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const colours = Buffer.alloc(size * size * 4);
  const maskRow = Math.ceil(size / 32) * 4;
  const mask = Buffer.alloc(maskRow * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = ((size - 1 - y) * size + x) * 4; // The last row comes first.
      const to = (y * size + x) * 4;
      colours.set([rgba[from + 2], rgba[from + 1], rgba[from], rgba[from + 3]], to);
      if (rgba[from + 3] === 0) mask[y * maskRow + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return Buffer.concat([header, colours, mask]);
}

function ico(files) {
  const layers = files.map(([size, file]) => [size, layer(readFileSync(file), size)]);
  const head = Buffer.alloc(6 + 16 * layers.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(layers.length, 4);
  let offset = head.length;
  layers.forEach(([size, data], i) => {
    const at = 6 + 16 * i;
    head.set([size % 256, size % 256, 0, 0], at);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...layers.map(([, data]) => data)]);
}

/** The left part of a square picture as a 24 bit .bmp, the only kind the installer can show. */
function bmp(png, size, width) {
  const rgba = pixels(png, size);
  const row = Math.ceil((width * 3) / 4) * 4;
  const out = Buffer.alloc(54 + row * size);
  out.write("BM");
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(size, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < width; x++) {
      const from = ((size - 1 - y) * size + x) * 4; // The last row comes first.
      out.set([rgba[from + 2], rgba[from + 1], rgba[from]], 54 + y * row + x * 3);
    }
  }
  return out;
}

try {
  // At a display scale of 100, 125, 150 and 200 %, Windows asks for 16, 20, 24 and 32 in the
  // title bar, for 24, 30, 36 and 48 in the taskbar and for 32, 40, 48 and 64 elsewhere.
  const from = {
    16: "16",
    20: "20",
    24: "24",
    30: "30",
    32: "32",
    36: "24",
    40: "20",
    48: "24",
    64: "32",
    256: "32",
  };
  const drawn = {
    16: draw("16", 16),
    20: draw("20", 20, 40),
    24: draw("24", 24, 36, 48),
    30: draw("30", 30),
    32: draw("32", 32, 64, 128, 256, 512),
  };
  const file = (size) => join(drawn[from[size] ?? "32"], `${size}x${size}.png`);
  writeFileSync(`${icons}/icon.ico`, ico(Object.keys(from).map((size) => [Number(size), file(size)])));
  copyFileSync(file(32), `${icons}/32x32.png`);
  copyFileSync(file(128), `${icons}/128x128.png`);
  copyFileSync(file(256), `${icons}/128x128@2x.png`);
  copyFileSync(file(512), `${icons}/icon.png`);
  // Without sizes, `tauri icon` makes the file for macOS, too.
  copyFileSync(join(draw("macos"), "icon.icns"), `${icons}/icon.icns`);
  // The installer shows 164 x 314 at a display scale of 100 %. Windows resizes the picture
  // without smoothing, and three times that size looks best on most displays. The drawing is
  // square, because `tauri icon` takes nothing else. Only its left part is used.
  const side = readFileSync(join(draw("installer", 942), "942x942.png"));
  writeFileSync(`${icons}/installer.bmp`, bmp(side, 942, 492));
} finally {
  rmSync(work, { recursive: true });
}
