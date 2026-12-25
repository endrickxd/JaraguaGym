const zlib = require('zlib');

const W_REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 761, 556, 761, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 761, 611, 761, 761, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 761, 500, 667, 278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500];
const W_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 761, 556, 761, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 761, 611, 761, 761, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 761, 500, 667, 278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556];

const CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };

const toCode = ch => {
  const c = ch.codePointAt(0);
  if (c >= 32 && c <= 126) return c;
  if (c >= 160 && c <= 255) return c;
  if (CP1252[c]) return CP1252[c];
  if (c === 9 || c === 10 || c === 13) return 32;
  return 63;
};

const codes = str => Array.from(String(str ?? '')).map(toCode);
const width = (str, size, bold) => {
  const t = bold ? W_BOLD : W_REG;
  let w = 0;
  for (const c of codes(str)) w += t[c - 32] || 500;
  return (w * size) / 1000;
};
const literal = str => '(' + codes(str).map(c => (c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 127 ? String.fromCharCode(c) : '\\' + c.toString(8).padStart(3, '0'))).join('') + ')';

const fit = (str, size, bold, max) => {
  const s = String(str ?? '');
  if (width(s, size, bold) <= max) return s;
  let out = s;
  while (out.length > 1 && width(out + '…', size, bold) > max) out = out.slice(0, -1);
  return out.trimEnd() + '…';
};

const wrap = (str, size, bold, max) => {
  const words = String(str ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (width(test, size, bold) <= max) { line = test; continue; }
    if (line) lines.push(line);
    line = width(word, size, bold) > max ? fit(word, size, bold, max) : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
};

const rgb = hex => {
  const h = String(hex || '000000').replace('#', '');
  return [0, 2, 4].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
};
const n2 = v => (Math.round(v * 100) / 100).toString();

const PALETTE = ['059669', '2563EB', 'D97706', 'DC2626', '7C3AED', '0D9488', '64748B', 'DB2777'];
const BRAND = '047857';
const INK = '0F172A';
const MUTED = '64748B';
const LINE = 'E2E8F0';

const money = n => 'RD$' + Math.round(Number(n) || 0).toLocaleString('en-US');
const int = n => Math.round(Number(n) || 0).toLocaleString('en-US');
const FORMATS = { money, int, raw: v => String(v) };

class Page {
  constructor(w, h) { this.w = w; this.h = h; this.ops = []; }
  y(top) { return this.h - top; }
  rect(x, top, w, h, fill, stroke) {
    const parts = [];
    if (fill) parts.push(rgb(fill) + ' rg');
    if (stroke) parts.push(rgb(stroke) + ' RG 0.6 w');
    parts.push(`${n2(x)} ${n2(this.y(top + h))} ${n2(w)} ${n2(h)} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
    this.ops.push(parts.join(' '));
  }
  line(x1, t1, x2, t2, color, lw = 0.6) {
    this.ops.push(`${rgb(color)} RG ${lw} w ${n2(x1)} ${n2(this.y(t1))} m ${n2(x2)} ${n2(this.y(t2))} l S`);
  }
  poly(points, fill) {
    const pts = points.map((p, i) => `${n2(p[0])} ${n2(this.y(p[1]))} ${i ? 'l' : 'm'}`).join(' ');
    this.ops.push(`${rgb(fill)} rg ${pts} h f`);
  }
  polyline(points, color, lw = 1.4) {
    const pts = points.map((p, i) => `${n2(p[0])} ${n2(this.y(p[1]))} ${i ? 'l' : 'm'}`).join(' ');
    this.ops.push(`${rgb(color)} RG ${lw} w 1 J 1 j ${pts} S`);
  }
  text(x, baseline, str, o = {}) {
    const size = o.size || 9;
    const bold = !!o.bold;
    let s = String(str ?? '');
    if (o.max) s = fit(s, size, bold, o.max);
    let px = x;
    const w = width(s, size, bold);
    if (o.align === 'right') px = x - w;
    else if (o.align === 'center') px = x - w / 2;
    this.ops.push(`BT ${rgb(o.color || INK)} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${n2(px)} ${n2(this.y(baseline))} Td ${literal(s)} Tj ET`);
  }
}

class Pdf {
  constructor(opts = {}) {
    this.landscape = !!opts.landscape;
    this.pw = this.landscape ? 841.89 : 595.28;
    this.ph = this.landscape ? 595.28 : 841.89;
    this.m = 36;
    this.cw = this.pw - this.m * 2;
    this.title = opts.title || 'Reporte';
    this.subtitle = opts.subtitle || '';
    this.meta = opts.meta || '';
    this.footer = opts.footer || 'Jaragua Gym · Si tienes salud, tienes el mundo';
    this.pages = [];
    this.cur = null;
    this.top = 0;
    this.newPage(true);
  }

  get bottom() { return this.ph - 44; }

  newPage(first) {
    this.cur = new Page(this.pw, this.ph);
    this.pages.push(this.cur);
    if (first) {
      this.cur.rect(0, 0, this.pw, 92, BRAND);
      this.cur.rect(this.m, 24, 44, 44, 'FFFFFF');
      this.cur.text(this.m + 22, 53, 'JG', { size: 20, bold: true, color: BRAND, align: 'center' });
      this.cur.text(this.m + 58, 40, 'JARAGUA GYM', { size: 9, bold: true, color: 'A7F3D0' });
      this.cur.text(this.m + 58, 60, this.title, { size: 19, bold: true, color: 'FFFFFF', max: this.cw - 70 });
      if (this.subtitle) this.cur.text(this.m + 58, 76, this.subtitle, { size: 9.5, color: 'D1FAE5', max: this.cw - 70 });
      if (this.meta) this.cur.text(this.pw - this.m, 40, this.meta, { size: 8, color: 'D1FAE5', align: 'right', max: 260 });
      this.top = 112;
    } else {
      this.cur.text(this.m, 28, 'JARAGUA GYM · ' + this.title, { size: 8, bold: true, color: MUTED, max: this.cw });
      this.cur.line(this.m, 34, this.pw - this.m, 34, LINE);
      this.top = 50;
    }
  }

  ensure(h) {
    if (this.top + h > this.bottom) this.newPage(false);
  }

  space(h) { this.top += h; }

  heading(text, note) {
    this.ensure(40);
    this.top += 6;
    this.cur.rect(this.m, this.top, 3, 16, BRAND);
    this.cur.text(this.m + 10, this.top + 12, text, { size: 12.5, bold: true, max: this.cw - 20 });
    this.top += 22;
    if (note) {
      this.cur.text(this.m + 10, this.top + 6, note, { size: 8.5, color: MUTED, max: this.cw - 20 });
      this.top += 14;
    }
    this.top += 4;
  }

  paragraph(text, o = {}) {
    const size = o.size || 9;
    const lines = wrap(text, size, !!o.bold, this.cw);
    for (const l of lines) {
      this.ensure(size + 6);
      this.cur.text(this.m, this.top + size, l, { size, bold: !!o.bold, color: o.color || INK });
      this.top += size + 4;
    }
    this.top += 4;
  }

  kpis(items) {
    const list = items.slice(0, 6);
    const gap = 10;
    const per = list.length <= 5 ? list.length : 3;
    const bw = (this.cw - gap * (per - 1)) / per;
    const bh = 54;
    for (let start = 0; start < list.length; start += per) {
      this.ensure(bh + 10);
      list.slice(start, start + per).forEach((k, i) => {
        const x = this.m + i * (bw + gap);
        const tone = { good: '059669', bad: 'DC2626', warn: 'D97706', dark: INK }[k.tone] || INK;
        this.cur.rect(x, this.top, bw, bh, k.tone === 'dark' ? INK : 'F1F5F9');
        this.cur.rect(x, this.top, 3, bh, k.tone === 'dark' ? '34D399' : tone);
        this.cur.text(x + 12, this.top + 17, k.label, { size: 8, bold: true, color: k.tone === 'dark' ? 'CBD5E1' : MUTED, max: bw - 20 });
        this.cur.text(x + 12, this.top + 40, k.value, { size: 17, bold: true, color: k.tone === 'dark' ? 'FFFFFF' : tone === INK ? INK : tone, max: bw - 20 });
      });
      this.top += bh + 10;
    }
  }

  table({ columns, rows, zebra = true, totals, emptyText = 'No hay registros para los filtros elegidos.' }) {
    const sum = columns.reduce((t, c) => t + (c.w || 1), 0);
    const widths = columns.map(c => ((c.w || 1) / sum) * this.cw);
    const size = 8;
    const pad = 5;
    const header = () => {
      this.ensure(30);
      this.cur.rect(this.m, this.top, this.cw, 22, BRAND);
      let x = this.m;
      columns.forEach((c, i) => {
        const tx = c.align === 'right' ? x + widths[i] - pad : c.align === 'center' ? x + widths[i] / 2 : x + pad;
        this.cur.text(tx, this.top + 14.5, c.label, { size: 7.8, bold: true, color: 'FFFFFF', align: c.align, max: widths[i] - pad * 2 });
        x += widths[i];
      });
      this.top += 22;
    };
    this.ensure(30 + Math.min(rows.length, 3) * 22);
    header();
    if (!rows.length) {
      this.cur.rect(this.m, this.top, this.cw, 30, 'F8FAFC');
      this.cur.text(this.m + this.cw / 2, this.top + 19, emptyText, { size: 9, color: MUTED, align: 'center' });
      this.top += 34;
      return;
    }
    rows.forEach((row, ri) => {
      const cells = columns.map((c, i) => {
        const raw = row[c.key];
        const text = c.format ? c.format(raw, row) : raw === null || raw === undefined ? '' : String(raw);
        return c.wrap ? wrap(text, size, false, widths[i] - pad * 2) : [text];
      });
      const lines = Math.max(...cells.map(c => c.length));
      const rh = lines * (size + 3) + 9;
      if (this.top + rh > this.bottom) { this.newPage(false); header(); }
      if (zebra && ri % 2 === 1) this.cur.rect(this.m, this.top, this.cw, rh, 'F8FAFC');
      let x = this.m;
      columns.forEach((c, i) => {
        const bold = !!c.bold;
        const color = c.color ? c.color(row[c.key], row) : INK;
        cells[i].forEach((line, li) => {
          const tx = c.align === 'right' ? x + widths[i] - pad : c.align === 'center' ? x + widths[i] / 2 : x + pad;
          this.cur.text(tx, this.top + 11.5 + li * (size + 3), line, { size, bold, color, align: c.align, max: c.wrap ? undefined : widths[i] - pad * 2 });
        });
        x += widths[i];
      });
      this.cur.line(this.m, this.top + rh, this.m + this.cw, this.top + rh, LINE, 0.4);
      this.top += rh;
    });
    if (totals) {
      this.ensure(24);
      this.cur.rect(this.m, this.top, this.cw, 22, 'ECFDF5');
      let x = this.m;
      columns.forEach((c, i) => {
        const v = totals[c.key];
        if (v !== undefined && v !== '') {
          const tx = c.align === 'right' ? x + widths[i] - pad : c.align === 'center' ? x + widths[i] / 2 : x + pad;
          this.cur.text(tx, this.top + 14.5, v, { size: 8.5, bold: true, color: BRAND, align: c.align, max: widths[i] - pad * 2 });
        }
        x += widths[i];
      });
      this.top += 22;
    }
    this.top += 10;
  }

  charts(height, specs) {
    this.ensure(height + 14);
    const gap = 14;
    const count = specs.length;
    const bw = (this.cw - gap * (count - 1)) / count;
    specs.forEach((spec, i) => {
      const box = { x: this.m + i * (bw + gap), top: this.top, w: bw, h: height };
      this.cur.rect(box.x, box.top, box.w, box.h, 'FFFFFF', LINE);
      drawChart(this.cur, box, spec);
    });
    this.top += height + 14;
  }

  build() {
    const total = this.pages.length;
    const generated = new Date().toLocaleString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    this.pages.forEach((p, i) => {
      p.line(this.m, this.ph - 34, this.pw - this.m, this.ph - 34, LINE);
      p.text(this.m, this.ph - 20, this.footer, { size: 7.5, color: MUTED, max: this.cw - 220 });
      p.text(this.pw - this.m, this.ph - 20, `${generated} · Página ${i + 1} de ${total}`, { size: 7.5, color: MUTED, align: 'right' });
    });

    const objects = [];
    const add = body => { objects.push(body); return objects.length; };
    const catalog = add(null);
    const pagesObj = add(null);
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids = [];
    for (const p of this.pages) {
      const data = zlib.deflateSync(Buffer.from(p.ops.join('\n'), 'latin1'));
      const content = add({ stream: data, dict: '/Filter /FlateDecode' });
      const page = add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${n2(this.pw)} ${n2(this.ph)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`);
      kids.push(page);
    }
    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    const titleHex = 'FEFF' + Buffer.from(this.title, 'utf16le').swap16().toString('hex');
    const info = add(`<< /Title <${titleHex}> /Producer (Jaragua Gym) /Creator (Jaragua Gym) >>`);

    const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
    const offsets = [];
    let pos = chunks[0].length;
    objects.forEach((body, i) => {
      offsets.push(pos);
      let buf;
      if (body && body.stream) {
        buf = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n<< /Length ${body.stream.length} ${body.dict} >>\nstream\n`, 'latin1'), body.stream, Buffer.from('\nendstream\nendobj\n', 'latin1')]);
      } else {
        buf = Buffer.from(`${i + 1} 0 obj\n${body}\nendobj\n`, 'latin1');
      }
      chunks.push(buf);
      pos += buf.length;
    });
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach(o => { xref += String(o).padStart(10, '0') + ' 00000 n \n'; });
    xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
    chunks.push(Buffer.from(xref, 'latin1'));
    return Buffer.concat(chunks);
  }
}

function axisOf(v, integer) {
  if (v <= 0) return { max: 4, ticks: 4 };
  const p = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  for (const f of [1, 2, 2.5, 5, 10, 20, 25, 50, 100]) {
    const step = integer ? Math.max(Math.round(f * p), 1) : f * p;
    const n = Math.ceil(v / step - 1e-9);
    if (n <= 5 && n >= 2) return { max: step * n, ticks: n };
    if (n < 2 && step * 2 >= v) return { max: step * 2, ticks: 2 };
  }
  return { max: v, ticks: 4 };
}

function drawChart(page, box, spec) {
  const fmt = FORMATS[spec.format] || FORMATS.int;
  page.text(box.x + 12, box.top + 18, spec.title, { size: 10, bold: true, max: box.w - 24 });
  if (spec.note) page.text(box.x + 12, box.top + 30, spec.note, { size: 7.5, color: MUTED, max: box.w - 24 });
  const area = { x: box.x + 12, top: box.top + (spec.note ? 40 : 32), w: box.w - 24, h: box.h - (spec.note ? 50 : 42) };
  const empty = !(spec.values || spec.series || []).length || (spec.labels || []).length === 0;
  if (empty) {
    page.text(box.x + box.w / 2, box.top + box.h / 2 + 4, 'Sin datos para mostrar', { size: 9, color: MUTED, align: 'center' });
    return;
  }
  if (spec.kind === 'pie') return drawPie(page, area, spec, fmt);
  if (spec.kind === 'hbar') return drawHBar(page, area, spec, fmt);
  if (spec.kind === 'line') return drawLine(page, area, spec, fmt);
  return drawBar(page, area, spec, fmt);
}

function drawBar(page, a, spec, fmt) {
  const series = spec.series || [{ name: '', values: spec.values, color: PALETTE[0] }];
  const multi = series.length > 1;
  const legendH = multi ? 14 : 0;
  const labelH = 16;
  const axisW = 44;
  const plot = { x: a.x + axisW, top: a.top + legendH, w: a.w - axisW, h: a.h - legendH - labelH };
  const axis = axisOf(Math.max(...series.flatMap(s => s.values), 0), spec.format === 'int');
  const max = axis.max;
  for (let i = 0; i <= axis.ticks; i++) {
    const yy = plot.top + plot.h - (plot.h * i) / axis.ticks;
    page.line(plot.x, yy, plot.x + plot.w, yy, i === 0 ? 'CBD5E1' : LINE, 0.5);
    page.text(plot.x - 5, yy + 3, fmt((max * i) / axis.ticks), { size: 6.5, color: MUTED, align: 'right' });
  }
  if (multi) {
    let lx = plot.x;
    series.forEach((s, i) => {
      page.rect(lx, a.top + 2, 7, 7, s.color || PALETTE[i % PALETTE.length]);
      page.text(lx + 10, a.top + 9, s.name, { size: 7.5, color: MUTED });
      lx += 10 + width(s.name, 7.5, false) + 14;
    });
  }
  const n = spec.labels.length;
  const group = plot.w / n;
  const bw = Math.min(34, (group * 0.7) / series.length);
  spec.labels.forEach((label, i) => {
    const gx = plot.x + group * i + (group - bw * series.length) / 2;
    series.forEach((s, si) => {
      const v = s.values[i] || 0;
      const h = (plot.h * v) / max;
      const x = gx + si * bw;
      if (h > 0) page.rect(x + 1, plot.top + plot.h - h, bw - 2, h, (spec.colors && !multi && spec.colors[i]) || s.color || PALETTE[(multi ? si : 0) % PALETTE.length]);
      if (n <= 8 && v > 0 && !multi) page.text(x + bw / 2, plot.top + plot.h - h - 3, fmt(v), { size: 6.8, bold: true, color: INK, align: 'center' });
    });
    if (n <= 12 || i % Math.ceil(n / 12) === 0) page.text(plot.x + group * i + group / 2, plot.top + plot.h + 11, label, { size: 7, color: MUTED, align: 'center', max: group - 2 });
  });
}

function drawHBar(page, a, spec, fmt) {
  const n = spec.labels.length;
  const rowH = Math.min(22, a.h / n);
  const labelW = Math.min(a.w * 0.36, 120);
  const valueW = 64;
  const max = Math.max(...spec.values, 1);
  spec.labels.forEach((label, i) => {
    const yy = a.top + i * rowH;
    const bw = ((a.w - labelW - valueW) * spec.values[i]) / max;
    page.text(a.x, yy + rowH / 2 + 3, label, { size: 8, max: labelW - 6 });
    page.rect(a.x + labelW, yy + rowH * 0.2, Math.max(bw, 1), rowH * 0.6, PALETTE[i % PALETTE.length]);
    page.text(a.x + labelW + Math.max(bw, 1) + 5, yy + rowH / 2 + 3, fmt(spec.values[i]), { size: 7.5, bold: true, color: INK });
  });
}

function drawPie(page, a, spec, fmt) {
  const total = spec.values.reduce((t, v) => t + v, 0);
  const r = Math.min(a.h / 2, a.w * 0.3);
  const cx = a.x + r + 4;
  const cy = a.top + a.h / 2;
  if (total <= 0) {
    page.text(a.x + a.w / 2, a.top + a.h / 2, 'Sin datos para mostrar', { size: 9, color: MUTED, align: 'center' });
    return;
  }
  let start = -Math.PI / 2;
  spec.values.forEach((v, i) => {
    if (v <= 0) return;
    const sweep = (v / total) * Math.PI * 2;
    const steps = Math.max(2, Math.ceil(sweep / 0.05));
    const pts = [[cx, cy]];
    for (let s = 0; s <= steps; s++) {
      const ang = start + (sweep * s) / steps;
      pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
    }
    page.poly(pts, (spec.colors && spec.colors[i]) || PALETTE[i % PALETTE.length]);
    start += sweep;
  });
  const hole = [];
  for (let s = 0; s < 64; s++) hole.push([cx + r * 0.56 * Math.cos((s / 64) * Math.PI * 2), cy + r * 0.56 * Math.sin((s / 64) * Math.PI * 2)]);
  page.poly(hole, 'FFFFFF');
  page.text(cx, cy + 3, fmt(total), { size: 10, bold: true, align: 'center' });
  page.text(cx, cy + 13, 'total', { size: 6.5, color: MUTED, align: 'center' });
  const lx = cx + r + 16;
  const rowH = Math.min(26, a.h / spec.labels.length);
  spec.labels.forEach((label, i) => {
    const yy = a.top + (a.h - rowH * spec.labels.length) / 2 + i * rowH;
    page.rect(lx, yy + 3, 8, 8, (spec.colors && spec.colors[i]) || PALETTE[i % PALETTE.length]);
    page.text(lx + 13, yy + 10, label, { size: 8, bold: true, max: a.x + a.w - lx - 13 });
    page.text(lx + 13, yy + 20, `${fmt(spec.values[i])} · ${Math.round((spec.values[i] / total) * 100)}%`, { size: 7.5, color: MUTED, max: a.x + a.w - lx - 13 });
  });
}

function drawLine(page, a, spec, fmt) {
  const series = spec.series;
  const multi = series.length > 1;
  const legendH = multi ? 14 : 0;
  const axisW = 44;
  const labelH = 16;
  const plot = { x: a.x + axisW, top: a.top + legendH + 4, w: a.w - axisW - 6, h: a.h - legendH - labelH - 4 };
  const axis = axisOf(Math.max(...series.flatMap(s => s.values), 0), spec.format === 'int');
  const max = axis.max;
  for (let i = 0; i <= axis.ticks; i++) {
    const yy = plot.top + plot.h - (plot.h * i) / axis.ticks;
    page.line(plot.x, yy, plot.x + plot.w, yy, i === 0 ? 'CBD5E1' : LINE, 0.5);
    page.text(plot.x - 5, yy + 3, fmt((max * i) / axis.ticks), { size: 6.5, color: MUTED, align: 'right' });
  }
  if (multi) {
    let lx = plot.x;
    series.forEach((s, i) => {
      page.rect(lx, a.top + 2, 7, 7, s.color || PALETTE[i % PALETTE.length]);
      page.text(lx + 10, a.top + 9, s.name, { size: 7.5, color: MUTED });
      lx += 10 + width(s.name, 7.5, false) + 14;
    });
  }
  const n = spec.labels.length;
  const step = n > 1 ? plot.w / (n - 1) : 0;
  series.forEach((s, si) => {
    const color = s.color || PALETTE[si % PALETTE.length];
    const pts = s.values.map((v, i) => [plot.x + (n > 1 ? step * i : plot.w / 2), plot.top + plot.h - (plot.h * v) / max]);
    page.polyline(pts, color);
  });
  const every = Math.ceil(n / 10);
  spec.labels.forEach((label, i) => {
    if (i % every === 0) page.text(plot.x + (n > 1 ? step * i : plot.w / 2), plot.top + plot.h + 11, label, { size: 7, color: MUTED, align: 'center' });
  });
}

module.exports = { Pdf, money, int, PALETTE, BRAND };