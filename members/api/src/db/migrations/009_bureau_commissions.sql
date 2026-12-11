-- Le bureau est formé des co-présidences : tout membre d'une commission de la saison en cours,
-- élu ou suppléant, reçoit les droits du bureau en plus de ceux de son domaine.
-- Le rôle « Bureau » attribué à la main disparaît.
UPDATE commissions c
   SET permissions = ARRAY(SELECT DISTINCT p FROM unnest(c.permissions || r.permissions) AS p ORDER BY p)
  FROM roles r
 WHERE r.key = 'bureau';

DELETE FROM user_roles WHERE role_id = (SELECT id FROM roles WHERE key = 'bureau');
DELETE FROM roles WHERE key = 'bureau';
