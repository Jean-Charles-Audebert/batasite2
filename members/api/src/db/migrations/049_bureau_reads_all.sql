-- Le bureau (toutes les commissions) et les meneurs consultent toute la gestion, en lecture seule hors de leur domaine :
-- nouvelle permission costumes.read ; les meneurs lisent aussi la trésorerie et le Tour.
UPDATE commissions SET permissions = array_append(permissions, 'costumes.read') WHERE NOT 'costumes.read' = ANY(permissions);
UPDATE roles SET permissions = array_append(permissions, 'costumes.read')
 WHERE key IN ('meneur', 'admin_site') AND NOT 'costumes.read' = ANY(permissions);
UPDATE roles SET permissions = array_append(permissions, 'treasury.read') WHERE key = 'meneur' AND NOT 'treasury.read' = ANY(permissions);
UPDATE roles SET permissions = array_append(permissions, 'tour.read') WHERE key = 'meneur' AND NOT 'tour.read' = ANY(permissions);
