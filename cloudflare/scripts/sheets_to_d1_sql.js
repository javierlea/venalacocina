#!/usr/bin/env node
/**
 * Convierte un CSV exportado desde Google Sheets a SQL de UPSERT para Cloudflare D1.
 *
 * Uso:
 *   node cloudflare/scripts/sheets_to_d1_sql.js --in feeds.csv --out cloudflare/seed_from_sheets.sql
 *
 * Formatos soportados de cabeceras (detecta automáticamente):
 *   - Completo: name,feed_url,site_url,active,priority
 *   - Simple:  blog,feed
 *   - Variantes: nombre,titulo,blog_name,rss,feed_url,url_feed,web,site_url,activo,prioridad
 */

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--in') args.in = v;
    if (k === '--out') args.out = v;
    if (k === '--preview') args.preview = true;
    if (k === '--help' || k === '-h') args.help = true;
  }
  return args;
}

function usage() {
  console.log([
    'Uso:',
    '  node cloudflare/scripts/sheets_to_d1_sql.js --in feeds.csv --out cloudflare/seed_from_sheets.sql [--preview]',
    '',
    'Cabeceras mínimas requeridas (cualquiera de estos formatos):',
    '  1) name + feed_url',
    '  2) blog + feed',
    '  3) nombre + rss',
    '',
    'Columnas opcionales: site_url/web, active/activo, priority/prioridad'
  ].join('\n'));
}

function parseCsv(text) {
  const rows = [];
  let cur = '';
  let row = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (ch === ',' && !inQuotes) {
      row.push(cur);
      cur = '';
      continue;
    }

    if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(cur);
      if (row.some((c) => String(c).trim() !== '')) rows.push(row);
      row = [];
      cur = '';
      continue;
    }

    cur += ch;
  }

  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    if (row.some((c) => String(c).trim() !== '')) rows.push(row);
  }

  return rows;
}

function normalizeHeader(h) {
  return String(h || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '_');
}

function findHeaderIndex(header, candidates) {
  for (const c of candidates) {
    const i = header.indexOf(c);
    if (i !== -1) return i;
  }
  return -1;
}

function detectColumns(header) {
  const columns = {
    name: findHeaderIndex(header, ['name', 'nombre', 'nombre_del_blog', 'blog', 'blog_name', 'titulo', 'title']),
    feed_url: findHeaderIndex(header, ['feed_url', 'feed', 'rss', 'url_feed', 'url_del_feed', 'feedrss', 'enlace_feed']),
    site_url: findHeaderIndex(header, ['site_url', 'web', 'url', 'sitio', 'site', 'pagina']),
    active: findHeaderIndex(header, ['active', 'activo', 'enabled', 'habilitado']),
    priority: findHeaderIndex(header, ['priority', 'prioridad', 'orden'])
  };

  if (columns.name === -1 || columns.feed_url === -1) {
    throw new Error(
      'No pude detectar columnas obligatorias. Necesito al menos nombre/blog y feed/rss.'
    );
  }

  return columns;
}

function sqlEscape(value) {
  return String(value ?? '').replace(/'/g, "''").trim();
}

function toIntFlag(value, fallback = 1) {
  const v = String(value ?? '').trim().toLowerCase();
  if (['1', 'true', 'si', 'sí', 'yes'].includes(v)) return 1;
  if (['0', 'false', 'no'].includes(v)) return 0;
  return fallback;
}

function sanitizeUrl(value) {
  const v = String(value ?? '').trim();
  return /^https?:\/\//i.test(v) ? v : '';
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.in || !args.out) {
    usage();
    process.exit(args.help ? 0 : 1);
  }

  const inputPath = path.resolve(args.in);
  const outputPath = path.resolve(args.out);

  if (!fs.existsSync(inputPath)) {
    console.error(`No existe el archivo CSV: ${inputPath}`);
    process.exit(1);
  }

  const csv = fs.readFileSync(inputPath, 'utf8');
  const rows = parseCsv(csv);

  if (rows.length < 2) {
    console.error('CSV vacío o sin filas de datos.');
    process.exit(1);
  }

  const header = rows[0].map(normalizeHeader);
  let col;
  try {
    col = detectColumns(header);
  } catch (err) {
    console.error(String(err.message || err));
    process.exit(1);
  }

  const statements = [];
  statements.push('-- Generado automáticamente por sheets_to_d1_sql.js');

  let inserted = 0;
  const preview = [];

  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];

    const name = sqlEscape(r[col.name]);
    const feedUrl = sanitizeUrl(r[col.feed_url]);
    const siteUrl = col.site_url >= 0 ? sanitizeUrl(r[col.site_url]) : '';
    const active = col.active >= 0 ? toIntFlag(r[col.active], 1) : 1;

    const priorityRaw = col.priority >= 0 ? Number(String(r[col.priority] ?? '').trim()) : 0;
    const priority = Number.isFinite(priorityRaw) ? priorityRaw : 0;

    if (!name || !feedUrl) continue;

    statements.push(
      `INSERT INTO feeds (name, feed_url, site_url, active, priority, updated_at)` +
      ` VALUES ('${name}', '${sqlEscape(feedUrl)}', '${sqlEscape(siteUrl)}', ${active}, ${priority}, datetime('now'))` +
      ` ON CONFLICT(feed_url) DO UPDATE SET` +
      ` name=excluded.name, site_url=excluded.site_url, active=excluded.active, priority=excluded.priority, updated_at=datetime('now');`
    );

    if (preview.length < 10) {
      preview.push({ name, feed_url: feedUrl, site_url: siteUrl, active, priority });
    }

    inserted += 1;
  }


  fs.writeFileSync(outputPath, `${statements.join('\n')}\n`, 'utf8');
  console.log(`OK: ${inserted} feeds preparados en ${outputPath}`);

  if (args.preview) {
    console.log('Preview (primeros hasta 10):');
    console.table(preview);
  }
}

main();
