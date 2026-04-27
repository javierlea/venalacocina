-- Seed inicial basado en la hoja de cálculo compartida (captura visible)
INSERT INTO feeds (name, feed_url, site_url, active, priority, updated_at) VALUES
('Velocidad Cuchara', 'https://www.velocidadcuchara.com/feed/', 'https://www.velocidadcuchara.com', 1, 100, datetime('now')),
('Directo al Paladar', 'https://www.directoalpaladar.com/index.xml', 'https://www.directoalpaladar.com', 1, 99, datetime('now')),
('El Monstruo de las Galletas', 'https://www.elmonstruodelasgalletas.com/feed/', 'https://www.elmonstruodelasgalletas.com', 1, 98, datetime('now')),
('Fresas con Chocolate', 'http://fresasconchocolatee.blogspot.com/feeds/posts/default', 'http://fresasconchocolatee.blogspot.com', 1, 97, datetime('now')),
('webos fritos', 'https://webosfritos.es/feed/', 'https://webosfritos.es', 1, 96, datetime('now')),
('Ma Petite Boulangerie', 'https://petiteboulangerie.blogspot.com/feeds/posts/default', 'https://petiteboulangerie.blogspot.com', 1, 95, datetime('now')),
('Guisándome La Vida', 'https://www.guisandolavida.com/feed/', 'https://www.guisandolavida.com', 1, 94, datetime('now')),
('Bake-Street', 'https://bake-street.com/feed/', 'https://bake-street.com', 1, 93, datetime('now')),
('Recetas de rechupete', 'https://www.recetasderechupete.com/feed/', 'https://www.recetasderechupete.com', 1, 92, datetime('now')),
('La cocina es vida', 'https://lacocinaesvida.com/feed/', 'https://lacocinaesvida.com', 1, 91, datetime('now')),
('Javi Recetas', 'https://www.javirecetas.com/feed/', 'https://www.javirecetas.com', 1, 90, datetime('now')),
('Blog de Recetags', 'https://www.recetags.com/noticias/feed', 'https://www.recetags.com', 1, 89, datetime('now')),
('El Aderezo', 'https://www.eladerezo.com/recetas/feed', 'https://www.eladerezo.com', 1, 88, datetime('now')),
('Cocinar Para 2', 'https://www.cocinarpara2.com/feed', 'https://www.cocinarpara2.com', 1, 87, datetime('now')),
('El Comidista', 'https://feeds.elpais.com/mrss-s/list/ep/site/elpais.com/section/gastronomia/subsection/el-comidista', 'https://elpais.com', 1, 86, datetime('now')),
('Confieso que Cocino', 'https://www.confiesoquecocino.com/feed/', 'https://www.confiesoquecocino.com', 1, 85, datetime('now')),
('Jaleo en la Cocina', 'http://www.jaleoenlacocina.com/feeds/posts/default', 'http://www.jaleoenlacocina.com', 1, 84, datetime('now'))
ON CONFLICT(feed_url) DO UPDATE SET
  name=excluded.name,
  site_url=excluded.site_url,
  active=excluded.active,
  priority=excluded.priority,
  updated_at=datetime('now');
