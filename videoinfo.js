// Lee los fps y el número de fotogramas directamente del archivo MP4 / MOV (cajas moov › trak › mdia › mdhd / stts),
// sin reproducir el vídeo. Solo se leen las cabeceras: es inmediato aunque el vídeo pese cientos de MB.
const rd = async (file, start, len) => new DataView(await file.slice(start, start + len).arrayBuffer());
const type = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));

// Busca una caja de primer nivel (p. ej. moov) recorriendo solo las cabeceras
async function findTop(file, name) {
  let pos = 0;
  while (pos + 8 <= file.size) {
    const h = await rd(file, pos, 16);
    let size = h.getUint32(0), hdr = 8;
    if (size === 1) { size = Number(h.getBigUint64(8)); hdr = 16; } else if (size === 0) size = file.size - pos;
    if (size < 8) return null;
    if (type(h, 4) === name) return { start: pos + hdr, end: pos + size };
    pos += size;
  }
  return null;
}
function* boxes(dv, start, end) {
  let p = start;
  while (p + 8 <= end) {
    let size = dv.getUint32(p), hdr = 8;
    if (size === 1) { size = Number(dv.getBigUint64(p + 8)); hdr = 16; } else if (size === 0) size = end - p;
    if (size < 8) return;
    yield { type: type(dv, p + 4), start: p + hdr, end: Math.min(end, p + size) };
    p += size;
  }
}
const child = (dv, b, name) => { for (const c of boxes(dv, b.start, b.end)) if (c.type === name) return c; return null; };

export async function videoInfo(file) {
  try {
    const moov = await findTop(file, 'moov');
    if (!moov || moov.end - moov.start > 64e6) return null;
    const dv = await rd(file, moov.start, moov.end - moov.start);
    const base = { start: 0, end: moov.end - moov.start };
    for (const trak of boxes(dv, 0, base.end)) {
      if (trak.type !== 'trak') continue;
      const mdia = child(dv, trak, 'mdia'); if (!mdia) continue;
      const hdlr = child(dv, mdia, 'hdlr'); if (!hdlr || type(dv, hdlr.start + 8) !== 'vide') continue;
      const mdhd = child(dv, mdia, 'mdhd'); if (!mdhd) continue;
      const v = dv.getUint8(mdhd.start);
      const timescale = v === 1 ? dv.getUint32(mdhd.start + 20) : dv.getUint32(mdhd.start + 12);
      const minf = child(dv, mdia, 'minf'); if (!minf) continue;
      const stbl = child(dv, minf, 'stbl'); if (!stbl) continue;
      const stts = child(dv, stbl, 'stts'); if (!stts) continue;
      const n = dv.getUint32(stts.start + 4);
      let frames = 0, best = 0, bestCount = 0;
      for (let i = 0; i < n; i++) {
        const count = dv.getUint32(stts.start + 8 + i * 8), delta = dv.getUint32(stts.start + 12 + i * 8);
        frames += count;
        if (count > bestCount && delta > 0) { bestCount = count; best = delta; }
      }
      if (!best || !timescale) continue;
      const raw = timescale / best;
      const cand = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 100, 119.88, 120, 180, 239.76, 240, 480, 960];
      const near = cand.reduce((b, f) => (Math.abs(f - raw) < Math.abs(b - raw) ? f : b), cand[0]);
      return { fps: Math.abs(near - raw) / near < 0.01 ? near : Math.round(raw * 100) / 100, frames };
    }
  } catch { /* formato no reconocido */ }
  return null;
}
