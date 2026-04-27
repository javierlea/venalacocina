# Migración de Google Sheets a Cloudflare D1 (gratis)

Esta guía te permite mover tus feeds actuales desde Google Sheets hacia D1 para administrarlos de forma más rápida y estable.

## Formatos de hoja soportados (adaptado)

El script ahora soporta automáticamente estos formatos de columnas:

### A) Formato completo
- `name`, `feed_url`, `site_url`, `active`, `priority`

### B) Formato simple (tu caso típico)
- `blog`, `feed`
- opcionalmente: `web`, `activo`, `prioridad`

### C) Variantes en español
- `nombre` + `rss`
- `nombre del blog` + `url del feed` (como en tu captura)
- con opcionales `sitio/web`, `activo`, `orden/prioridad`

> Importante: solo son obligatorias las columnas de **nombre del blog** y **URL del feed**.

## 1) Exportar CSV desde Google Sheets

En Google Sheets:
1. `Archivo` → `Descargar` → `Valores separados por comas (.csv)`.
2. Guarda el archivo como `feeds.csv` en la raíz del proyecto.

## 2) Crear D1 y aplicar esquema

> Si tu `wrangler.toml` está en `cloudflare/`, ejecuta con `--config ./cloudflare/wrangler.toml` o entra a esa carpeta antes de lanzar comandos.

```bash
npx wrangler d1 create venalacocina-feeds
npx wrangler d1 execute venalacocina-feeds --remote --file ./cloudflare/schema.sql
```

> Actualiza `cloudflare/wrangler.toml` con el `database_id` real.

## 3) Convertir CSV a SQL de UPSERT

```bash
node cloudflare/scripts/sheets_to_d1_sql.js --in feeds.csv --out cloudflare/seed_from_sheets.sql --preview
```

El script:
- detecta cabeceras automáticamente,
- ignora filas sin nombre o sin URL válida de feed,
- genera `INSERT ... ON CONFLICT(feed_url) DO UPDATE` para evitar duplicados,
- muestra una vista previa de hasta 10 filas.

## 4) Importar a D1

```bash
npx wrangler d1 execute venalacocina-feeds --remote --file ./cloudflare/seed_from_sheets.sql
```

## 5) Verificar datos migrados

```bash
npx wrangler d1 execute venalacocina-feeds --remote --command "SELECT id,name,feed_url,site_url,active,priority FROM feeds ORDER BY priority DESC,id DESC;"
```

## Solución de problemas

- **“No pude detectar columnas obligatorias”**: renombra encabezados a alguno de los formatos soportados.
- **Se importan menos filas de las esperadas**: revisa que `feed`/`rss` tenga `http://` o `https://`.
- **`UNIQUE constraint failed: feeds.feed_url`**: usa el SQL generado por el script (ya incluye UPSERT).
- **`To execute a transaction...`**: ejecuta SQL sin `BEGIN TRANSACTION`/`COMMIT` (los seeds de este repo ya vienen compatibles).
