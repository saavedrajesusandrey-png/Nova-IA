/* ============================================================
   Nova IA — generador de archivos ZIP (sin dependencias)
   Usa CompressionStream (deflate) si existe; si no, guarda sin comprimir.
   ============================================================ */
(function () {
  'use strict';

  /* tabla CRC32 */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function dosDateTime(d) {
    const time = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
    const date = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
    return { time, date };
  }

  async function deflateRaw(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch (e) {
      return null;
    }
  }

  /**
   * @param {Array<{name:string, content:string|Uint8Array|Blob}>} entries
   * @returns {Promise<Blob>}
   */
  async function buildZip(entries) {
    const encoder = new TextEncoder();
    const now = new Date();
    const { time, date } = dosDateTime(now);
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      let data;
      if (typeof entry.content === 'string') data = encoder.encode(entry.content);
      else if (entry.content instanceof Uint8Array) data = entry.content;
      else if (entry.content instanceof Blob) data = new Uint8Array(await entry.content.arrayBuffer());
      else data = encoder.encode(String(entry.content));

      const nameBytes = encoder.encode(String(entry.name));
      const crc = crc32(data);
      let method = 0;
      let payload = data;
      const deflated = await deflateRaw(data);
      if (deflated && deflated.length < data.length) { method = 8; payload = deflated; }

      /* cabecera local */
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);        // versión necesaria
      lv.setUint16(6, 0x0800, true);    // flags: nombres en UTF-8
      lv.setUint16(8, method, true);
      lv.setUint16(10, time, true);
      lv.setUint16(12, date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, payload.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      localParts.push(local, payload);

      /* entrada de directorio central */
      const cen = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);        // hecho por
      cv.setUint16(6, 20, true);        // versión necesaria
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, method, true);
      cv.setUint16(12, time, true);
      cv.setUint16(14, date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, payload.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);        // extra
      cv.setUint16(32, 0, true);        // comentario
      cv.setUint16(34, 0, true);        // disco
      cv.setUint16(36, 0, true);        // attrs internos
      cv.setUint32(38, 0, true);        // attrs externos
      cv.setUint32(42, offset, true);
      cen.set(nameBytes, 46);
      centralParts.push(cen);

      offset += local.length + payload.length;
    }

    const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
  }

  window.Zip = { build: buildZip, crc32 };
})();
