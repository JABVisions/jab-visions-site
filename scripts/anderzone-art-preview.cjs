// Render ANDERZONE's code-drawn pixel art to PNG contact sheets, without a browser.
//   node scripts/anderzone-art-preview.cjs <models|avatars|dooboos|room:ID> <out.png> [scale]
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const Module = require('node:module');

const root = path.resolve(__dirname, '..');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  return resolve.call(this, name.startsWith('@/') ? path.join(root, name.slice(2)) : name, ...args);
};
require.extensions['.ts'] = function (module, filename) {
  const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    fileName: filename,
  });
  module._compile(result.outputText, filename);
};

const { PixelBuf } = require('../lib/anderzone/art/pixel.ts');

function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function writePng(file, buf, scale, background) {
  const w = buf.w * scale;
  const h = buf.h * scale;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  const [br, bg, bb] = [(background >> 16) & 255, (background >> 8) & 255, background & 255];
  for (let y = 0; y < h; y++) {
    const row = y * (w * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const i = (Math.floor(y / scale) * buf.w + Math.floor(x / scale)) * 4;
      const a = buf.data[i + 3] / 255;
      const o = row + 1 + x * 4;
      raw[o] = Math.round(buf.data[i] * a + br * (1 - a));
      raw[o + 1] = Math.round(buf.data[i + 1] * a + bg * (1 - a));
      raw[o + 2] = Math.round(buf.data[i + 2] * a + bb * (1 - a));
      raw[o + 3] = 255;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 6;
  fs.writeFileSync(
    file,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', header),
      chunk('IDAT', zlib.deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ])
  );
}

/** Lay sprites out left to right, wrapping at maxWidth. */
function sheet(sprites, maxWidth) {
  const gap = 4;
  let x = gap;
  let y = gap;
  let rowH = 0;
  let width = 0;
  const spots = [];
  for (const sprite of sprites) {
    if (x + sprite.w + gap > maxWidth && x > gap) {
      x = gap;
      y += rowH + gap;
      rowH = 0;
    }
    spots.push({ sprite, x, y });
    x += sprite.w + gap;
    rowH = Math.max(rowH, sprite.h);
    width = Math.max(width, x);
  }
  const out = new PixelBuf(width, y + rowH + gap);
  for (const spot of spots) out.blit(spot.sprite, spot.x, spot.y);
  return out;
}

const [what = 'models', outFile = '/tmp/anderzone-preview.png', scaleArg = '3'] = process.argv.slice(2);
const scale = Number(scaleArg) || 3;
let image;

if (what === 'models') {
  const { MODELS, renderModel } = require('../lib/anderzone/art/models.ts');
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const sprites = [];
  for (const id of Object.keys(MODELS)) {
    if (only && !only.includes(id)) continue;
    const rots = process.env.ROTS === '1' ? [0, 1, 2, 3] : [0];
    for (const rot of rots) sprites.push(renderModel(id, rot).buf);
  }
  image = sheet(sprites, Number(process.env.WIDTH) || 520);
} else if (what === 'avatars') {
  const { previewAvatarSheet } = require('../lib/anderzone/art/avatarArt.ts');
  image = previewAvatarSheet();
} else if (what === 'dooboos') {
  const { previewDoobooSheet } = require('../lib/anderzone/art/doobooArt.ts');
  image = previewDoobooSheet();
} else if (what.startsWith('room:')) {
  const { previewRoom } = require('../lib/anderzone/art/roomPreview.ts');
  image = previewRoom(what.slice(5));
} else {
  throw new Error(`Unknown preview target: ${what}`);
}

// CROP=x,y,w,h (in art pixels) zooms in on part of a sheet.
if (process.env.CROP) {
  const [cx, cy, cw, ch] = process.env.CROP.split(',').map(Number);
  const cropped = new PixelBuf(cw, ch);
  cropped.blit(image, -cx, -cy);
  image = cropped;
}

writePng(outFile, image, scale, 0x120b2e);
console.log(`wrote ${outFile} (${image.w}x${image.h} @${scale}x)`);
