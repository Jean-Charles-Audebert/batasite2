-- Consultation du journal des modifications (audit.read) : l'admin du site (le super admin a déjà tout)
UPDATE roles SET permissions = array_append(permissions, 'audit.read')
 WHERE key = 'admin_site' AND NOT 'audit.read' = ANY(permissions);
