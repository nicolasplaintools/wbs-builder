// Unwraps WOFF 1.0 files into plain TTF (sfnt) so jsPDF can embed them.
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

export function woffToTtf(buf: Buffer): Buffer {
  if (buf.toString('latin1', 0, 4) !== 'wOFF') {
    throw new Error('not a WOFF 1.0 file');
  }
  const flavor = buf.readUInt32BE(4);
  const numTables = buf.readUInt16BE(12);
  const dirLen = 12 + numTables * 16;
  const tables: { tag: Buffer; checksum: number; data: Buffer }[] = [];
  for (let i = 0; i < numTables; i++) {
    const o = 44 + i * 20;
    const compLength = buf.readUInt32BE(o + 8);
    const origLength = buf.readUInt32BE(o + 12);
    const raw = buf.subarray(buf.readUInt32BE(o + 4), buf.readUInt32BE(o + 4) + compLength);
    tables.push({
      tag: buf.subarray(o, o + 4),
      checksum: buf.readUInt32BE(o + 16),
      data: compLength < origLength ? inflateSync(raw) : raw,
    });
  }
  let offset = dirLen;
  const parts: Buffer[] = [];
  const head = Buffer.alloc(dirLen);
  head.writeUInt32BE(flavor, 0);
  head.writeUInt16BE(numTables, 4);
  const maxPow = 2 ** Math.floor(Math.log2(numTables));
  head.writeUInt16BE(maxPow * 16, 6);
  head.writeUInt16BE(Math.log2(maxPow), 8);
  head.writeUInt16BE(numTables * 16 - maxPow * 16, 10);
  tables.forEach((t, i) => {
    const o = 12 + i * 16;
    t.tag.copy(head, o);
    head.writeUInt32BE(t.checksum, o + 4);
    head.writeUInt32BE(offset, o + 8);
    head.writeUInt32BE(t.data.length, o + 12);
    const pad = (4 - (t.data.length % 4)) % 4;
    parts.push(t.data, Buffer.alloc(pad));
    offset += t.data.length + pad;
  });
  return Buffer.concat([head, ...parts]);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [src, dst] = process.argv.slice(2) as [string, string];
  writeFileSync(dst, woffToTtf(readFileSync(src)));
}
