import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { ApiError } from '../../middleware/errors.js';
import { unionLength } from '../../domain/ranges.js';

const dayMs = 86400000;
const isoDay = date => date.toISOString().slice(0, 10);
const colours = { APPROVED: '#278053', UNDER_INSPECTION: '#e5a72a', REJECTED: '#bc4948', NOT_STARTED: '#dce2e8' };

function reportDay(value, now) {
  if (value === undefined) return new Date(isoDay(now) + 'T00:00:00Z');
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ApiError(400, 'INVALID_DATE', 'Use YYYY-MM-DD.');
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+date) || isoDay(date) !== value || date > now) throw new ApiError(400, 'INVALID_DATE', 'Choose a valid date through today.');
  return date;
}

export function asOfTime(value, now) {
  const date = reportDay(value, now);
  return new Date(Math.min(+now, +date + dayMs - 1));
}

export async function weeklyReport(prisma, pkg, value, now) {
  const date = reportDay(value, now);
  const start = new Date(+date - ((date.getUTCDay() + 6) % 7) * dayMs);
  const end = new Date(Math.min(+start + 7 * dayMs - 1, +now));
  const layers = await prisma.layer.findMany({ orderBy: { position: 'asc' }, select: { id: true, name: true } });
  const approved = await prisma.segment.findMany({ where: { packageId: pkg.id, state: 'APPROVED', approvedAt: { lte: end } },
    select: { layerId: true, startM: true, endM: true, approvedAt: true } });
  const rows = layers.map(layer => {
    const segments = approved.filter(row => row.layerId === layer.id);
    const total = unionLength(segments);
    return { layer: layer.name, weekKm: (total - unionLength(segments.filter(s => s.approvedAt < start))) / 1000, totalKm: total / 1000 };
  });
  return { code: pkg.code, start: isoDay(start), through: isoDay(end), rows };
}

export function weeklyPdf(report) {
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'Weekly progress — ' + report.code } });
  const bytes = [];
  const result = new Promise((resolve, reject) => {
    doc.on('data', chunk => bytes.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(bytes)));
    doc.on('error', reject);
  });
  doc.fontSize(22).text('Weekly construction progress');
  doc.fontSize(13).text(report.code + '   |   ' + report.start + ' to ' + report.through + ' UTC');
  const headings = ['Layer', 'New this week (km)', 'Cumulative (km)'];
  const rows = [headings, ...report.rows.map(r => [r.layer, r.weekKm.toFixed(3), r.totalKm.toFixed(3)])];
  rows.forEach((row, i) => {
    doc.font(i ? 'Helvetica' : 'Helvetica-Bold').fontSize(11);
    row.forEach((cell, j) => doc.text(cell, 48 + j * 162, 152 + i * 28, { width: 160 }));
  });
  doc.end();
  return result;
}

function xml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function stripPng(pkg, layers) {
  const left = 150;
  const width = 1000;
  const x = metres => left + width * metres / pkg.lengthM;
  const labels = [`<text x="25" y="38" font-size="22">${xml(pkg.code)} road strip</text>`];
  for (let metres = 0; metres <= pkg.lengthM; metres += 5000) {
    labels.push(`<text x="${x(metres)}" y="78" text-anchor="middle">${metres / 1000}+000</text>`);
  }
  layers.forEach((layer, i) => {
    const y = 95 + 42 * i;
    labels.push(`<text x="25" y="${y + 20}">${xml(layer.layer)}</text>`);
    for (const piece of layer.pieces) labels.push(`<rect x="${x(piece.startM)}" y="${y}" width="${x(piece.endM) - x(piece.startM)}" height="28" fill="${colours[piece.status]}"/>`);
  });
  Object.entries(colours).forEach(([status, colour], i) => {
    const x = 45 + i * 278;
    labels.push(`<rect x="${x}" y="365" width="20" height="20" fill="${colour}"/><text x="${x+28}" y="381">${status.toLowerCase().replaceAll('_', ' ')}</text>`);
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="410"><rect width="1200" height="410" fill="white"/><g font-family="DejaVu Sans" font-size="15">${labels.join('')}</g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
