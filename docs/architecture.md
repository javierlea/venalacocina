# Arquitectura propuesta (Blogger + API serverless gratuita)

## Objetivo
Mostrar en Blogger una rejilla de últimas recetas de *páginas amigas* con la menor latencia posible.

## Decisiones clave
- **Frontend:** HTML/CSS/JS embebido en la página de Blogger (sin framework).
- **Backend/API:** **Cloudflare Workers** (plan gratuito).
- **Base de datos:** **Cloudflare D1 (SQLite serverless)** para alta/baja de feeds.
- **Caché:** `caches.default` (edge cache) + `last_checked_at` en DB.
- **Actualización:** modelo *stale-while-revalidate*:
  1. el usuario recibe datos en caliente desde caché;
  2. el Worker refresca en segundo plano si la caché está vieja.

## Flujo de datos
1. Blogger llama `GET /v1/recipes/latest?limit=36`.
2. Worker intenta responder desde Edge Cache.
3. Si no existe o está vencida, consulta feeds activos en D1.
4. Worker descarga en paralelo cada RSS/Atom, extrae el último post y normaliza.
5. Ordena por fecha descendente.
6. Guarda la respuesta en cache y la devuelve.

## SLA (mínimo viable)
- P95 objetivo con cache caliente: < 300ms.
- Timeout por feed: 4s.
- Máximo de feeds por request: 120 (ajustable).

## Seguridad
- Endpoints públicos de lectura.
- Endpoints de administración protegidos con `X-Admin-Token`.
- CORS restringido por `ALLOWED_ORIGINS`.

## Escalabilidad gratuita
- Cloudflare Worker escala automáticamente sin servidores.
- D1 permite operaciones básicas CRUD con coste cero en el tier free.
- Migración futura: mover parsing pesado a cola/cron sin cambiar interfaz en Blogger.
