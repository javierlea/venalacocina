# Ven a la Cocina – Páginas amigas (Blogger + Cloudflare)

Implementación mínima, gratuita y escalable para mostrar últimas recetas de feeds RSS/Atom en tu página de Blogger.

## Arquitectura del sistema

- **Blogger (UI):** renderiza tarjetas con tu estilo actual.
- **Cloudflare Worker (API):** agrega/normaliza feeds y expone endpoints.
- **Cloudflare D1 (DB):** alta/baja/edición de feeds.
- **Edge Cache:** respuesta rápida para visitas repetidas.

Más detalle en `docs/architecture.md`.

## Estructura de carpetas

```text
.
├── blogger/
│   └── paginas-amigas.html      # Código final para pegar en tu página de Blogger
├── cloudflare/
│   ├── schema.sql               # Esquema D1 + seed inicial
│   ├── wrangler.toml            # Configuración deployment
│   └── src/
│       └── worker.js            # API serverless
├── docs/
│   └── architecture.md          # Diseño técnico y decisiones
└── README.md
```

## Modelo de datos (D1)

Tabla `feeds`:
- `id` (PK)
- `name`
- `feed_url` (unique)
- `site_url`
- `active` (0/1)
- `priority` (orden manual)
- `last_checked_at`
- `last_success_at`
- `last_error`
- `created_at`
- `updated_at`

Definido en `cloudflare/schema.sql`.

## API (v1)

### Pública
- `GET /health`
- `GET /v1/recipes/latest?limit=36`

Respuesta ejemplo:
```json
[
  {
    "blog": "Mi Blog Amigo",
    "titulo": "Croquetas de setas",
    "link": "https://...",
    "imagen": "https://...jpg",
    "fechaISO": "2026-04-27T08:30:00.000Z"
  }
]
```

### Admin (token en `X-Admin-Token`)
- `GET /v1/feeds`
- `POST /v1/feeds`
- `DELETE /v1/feeds/:id`

## Despliegue rápido

1. Crear DB D1 y aplicar esquema:
```bash
npx wrangler d1 create venalacocina-feeds
npx wrangler d1 execute venalacocina-feeds --remote --file ./cloudflare/schema.sql
```

2. Configurar `cloudflare/wrangler.toml`:
- `database_id`
- dominios en `ALLOWED_ORIGINS`

3. Guardar secreto admin:
```bash
npx wrangler secret put ADMIN_TOKEN
```

4. Deploy:
```bash
npx wrangler deploy
```

5. En Blogger, pega `blogger/paginas-amigas.html` y cambia `API_URL` por tu Worker URL.



## Carga inicial directa (hoja actual)

> Si ejecutas desde la raíz del proyecto y tu `wrangler.toml` está dentro de `cloudflare/`, añade `--config ./cloudflare/wrangler.toml` en cada comando.

Si ya creaste la DB D1 `venalacocina-feeds` con id `7653fb1e-421f-47e8-bada-4d6dbcec2aba`, puedes cargar el seed preparado desde la captura:

```bash
npx wrangler d1 execute venalacocina-feeds --remote --file ./cloudflare/schema.sql
npx wrangler d1 execute venalacocina-feeds --remote --file ./cloudflare/seed_from_screenshot.sql
```


> Si ves el error `To execute a transaction...`, usa seeds sin `BEGIN/COMMIT` (ya corregido en `seed_from_screenshot.sql`).

Luego verifica:
```bash
npx wrangler d1 execute venalacocina-feeds --remote --command "SELECT id,name,feed_url,active,priority FROM feeds ORDER BY priority DESC,id DESC;"
```

## Migrar desde Google Sheets a D1

1. Exporta tu pestaña de feeds en CSV. Soporta formato completo (`name,feed_url...`) y formato simple (`blog,feed`).
2. Genera SQL de importación (upsert) y revisa preview:
```bash
node cloudflare/scripts/sheets_to_d1_sql.js --in feeds.csv --out cloudflare/seed_from_sheets.sql --preview
```
3. Carga ese SQL a D1:
```bash
npx wrangler d1 execute venalacocina-feeds --remote --file ./cloudflare/seed_from_sheets.sql
```

Guía completa: `docs/migracion-google-sheets-a-d1.md`.


## Verificación tras deploy

Si ves warnings de `workers_dev`/`preview_urls` en deploy, son de configuración explícita y no bloquean la publicación.
Este repo ya deja ambos valores definidos en `wrangler.toml`.

Prueba rápida:
```bash
curl https://venalacocina-feeds-api.venalacocina.workers.dev/health
curl "https://venalacocina-feeds-api.venalacocina.workers.dev/v1/recipes/latest?limit=12"
```

Después, en Blogger reemplaza `API_URL` con tu URL real del Worker.

## Gestión de estado (frontend)

Estado local simple por fases:
- `loading` → spinner visible.
- `success` → render grid.
- `empty` → mensaje sin recetas.
- `error` → fallback con mensaje de recarga.

No se usa framework para maximizar rendimiento y simplicidad en Blogger.
