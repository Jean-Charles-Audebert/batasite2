# Mise en production – members.batala-lr.com

L'appli des membres passe en production à côté du prototype, en **instance séparée** :
- conteneurs `members_api` et `members_web` (port local 5181) ;
- base `members` avec l'utilisateur dédié `members_app` ;
- **données réelles**, jamais de mode démo.

Le prototype (`proto-members`, données fictives) peut continuer à tourner. On l'arrêtera quand il ne servira plus.

## Comment les comptes sont créés sans être activés

L'import crée chaque membre avec son adresse e-mail, mais **sans mot de passe**. Son compte est « à inviter » :
- personne ne peut s'y connecter tant que le membre n'a pas choisi son mot de passe ;
- les membres apparaissent quand même dans l'appli : trombinoscope, instruments, cotisations ;
- **aucun e-mail ne part pendant l'import.**

Quand le bureau est prêt, dans **Gestion › Membres** :
- le bouton **« Inviter les N membres »** envoie à chacun un lien personnel, valable 7 jours ;
- le membre ouvre le lien, choisit son mot de passe et arrive directement dans l'appli ;
- relancer le bouton renvoie une invitation uniquement aux liens expirés, jamais à ceux qui sont encore valables ou déjà utilisés ;
- on peut aussi inviter un membre à la fois depuis sa fiche, par exemple pour tester avec quelques personnes du bureau ;
- un membre qui a perdu son e-mail utilise **« Mot de passe oublié »** avec son adresse : il reçoit un nouveau lien.

Seuls le bureau (secrétariat compris) et toi pouvez créer des membres ou envoyer des invitations. Il n'existe pas d'inscription libre.

---

## A. Sur ton PC : préparer les données

Les fichiers produits vont dans `members/api/data/`. Ce dossier est ignoré par git : rien n'est versionné ni envoyé sur Internet.

### A1. Exporter le parc et les joueurs depuis Firebase

```powershell
cd C:\Workspaces\Perso\batasite2\tools\firebase-export
npm run export -- ../../../instrus/.env --joueurs
```

Résultat : `instruments.json` et `players.json`. Le second ne contient que le prénom, le nom, le surnom et l'instrument tenu par chaque joueur.

### A2. Préparer l'import à partir du fichier des adhérents

Le fichier actuel contient les adhérents de la saison **2025-2026**, bien qu'il porte « 2026-2027 » dans son nom. On l'importe donc comme saison 2025-2026. La saison 2026-2027 est ouverte ensuite dans l'appli (étape E1), puis mise à jour à la main.

```powershell
cd C:\Workspaces\Perso\batasite2\tools\members-import
npm install
npm run prepare-import -- "C:/Workspaces/Perso/instrus/Références/ADHERENTS BATALA LR 2026-2027.xlsx" --saison 2025-2026
```

La console n'affiche que des totaux. Ouvre ensuite **`members/api/data/import-rapport.txt`**. Il liste les points à vérifier :
- les dates de naissance improbables ;
- les joueurs Firebase non retrouvés, dont l'instrument ne sera donc pas attribué ;
- les rapprochements faits sur le nom seul ;
- les membres avec plusieurs pupitres cochés.

Corrige le fichier Excel si besoin, puis relance la commande. Ce qui reste se corrigera dans l'appli après l'import.

Ce que l'import reprend :

| Fichier Excel | Dans l'appli |
|---|---|
| Prénom, NOM, Mail | identité, e-mail de connexion et de contact |
| N°.Tel, Adresse, Date naissance | coordonnées (visibles par défaut, chacun peut les masquer) |
| Arrivée Batala | année d'arrivée |
| B1, B2, 2B, Rep, CC | pupitre de rattachement (le pupitre de l'instrument attribué l'emporte) |
| Meneur = X | rôle Meneur |
| Co-prez = commission | rôle Bureau et élu de cette commission pour 2025-2026 |
| (toute la liste) | adhésion 2025-2026, cotisation « payée » |

Viennent de Firebase : les instruments attribués et les surnoms. La feuille « Anciens » n'est pas importée.

---

## B. Sur le VPS : sécuriser la base du site vitrine

Aujourd'hui, le backend du site se connecte avec le super-utilisateur PostgreSQL, qui peut lire toutes les bases, y compris celle des membres. On lui donne un utilisateur à lui, sans privilège particulier. Le super-utilisateur reste réservé à l'administration et aux sauvegardes.

```bash
cd /home/debian/batasite2
SU=$(grep '^DB_USER=' .env | cut -d= -f2 | tr -d '\r')
DBN=$(grep '^DB_NAME=' .env | cut -d= -f2 | tr -d '\r')
APP_PW=$(openssl rand -hex 24)
docker exec -i batasite2_db psql -U "$SU" -d "$DBN" -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE batasite2_app LOGIN PASSWORD '$APP_PW';
ALTER DATABASE "$DBN" OWNER TO batasite2_app;
DO \$\$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I OWNER TO batasite2_app', r.tablename);
  END LOOP;
END \$\$;
SQL
printf '\nAPP_DB_USER=batasite2_app\nAPP_DB_PASSWORD=%s\n' "$APP_PW" >> .env
```

Le `docker-compose.yml` du VPS est une copie manuelle. Il faut lui ajouter deux lignes dans `environment:` du service `backend`, juste après `FRONTEND_URL` :

```bash
grep -n 'FRONTEND_URL: ${FRONTEND_URL}' docker-compose.yml     # doit afficher une ligne
sed -i 's|^\( *\)FRONTEND_URL: \${FRONTEND_URL}$|&\n\1DB_USER: ${APP_DB_USER:-${DB_USER}}\n\1DB_PASSWORD: ${APP_DB_PASSWORD:-${DB_PASSWORD}}|' docker-compose.yml
docker compose config | grep -A1 'DB_USER: batasite2_app'     # vérification
docker compose up -d backend
docker logs batasite2_backend --tail 20
```

Vérifie que le site et son administration fonctionnent toujours. En cas de problème, retire les deux lignes `APP_DB_*` du `.env` puis relance `docker compose up -d backend` : le backend revient au super-utilisateur.

---

## C. Sur le VPS : installer l'appli membres

### C1. DNS (Cloudflare)
Ajoute un enregistrement `A` : `members` → `51.68.70.180`, en mode **proxied** (nuage orange).

### C2. Fichiers et secrets

```bash
mkdir -p /home/debian/members && cd /home/debian/members
curl -fsSL https://raw.githubusercontent.com/Jean-Charles-Audebert/batasite2/main/deploy/members/docker-compose.yml -o docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/Jean-Charles-Audebert/batasite2/main/deploy/members/.env.example -o .env
chmod 600 .env
sed -i "s|^DB_PASSWORD=.*|DB_PASSWORD=$(openssl rand -hex 24)|" .env
sed -i "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$(openssl rand -hex 32)|" .env
sed -i "s|^JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=$(openssl rand -hex 32)|" .env
# Réglages SMTP repris du site vitrine
SITE=/home/debian/batasite2/.env
grep -v '^SMTP_' .env > .env.tmp
grep -E '^SMTP_(HOST|PORT|USER|PASS)=' "$SITE" | tr -d '\r' >> .env.tmp
grep '^SMTP_FROM_NOREPLY=' "$SITE" | tr -d '\r' | sed 's/^SMTP_FROM_NOREPLY=/SMTP_FROM=/' >> .env.tmp
mv .env.tmp .env && chmod 600 .env
grep -c '^SMTP_' .env     # attendu : 5
```

### C3. Base de données

```bash
cd /home/debian/members
SU=$(grep '^DB_USER=' /home/debian/batasite2/.env | cut -d= -f2 | tr -d '\r')
MPW=$(grep '^DB_PASSWORD=' .env | cut -d= -f2)
docker exec -i batasite2_db psql -U "$SU" -d postgres -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE members_app LOGIN PASSWORD '$MPW';
CREATE DATABASE members OWNER members_app;
REVOKE ALL ON DATABASE members FROM PUBLIC;
SQL
```

Les utilisateurs du site vitrine et du prototype n'ont aucun accès à cette base.

### C4. nginx de l'hôte

```bash
sudo sed -e 's/proto-members.batala-lr.com/members.batala-lr.com/' -e 's/127.0.0.1:5182/127.0.0.1:5181/' \
  /etc/nginx/sites-available/proto-members | sudo tee /etc/nginx/sites-available/members >/dev/null
grep -E 'server_name|proxy_pass' /etc/nginx/sites-available/members
sudo ln -s /etc/nginx/sites-available/members /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### C5. Démarrage

```bash
cd /home/debian/members
docker compose pull && docker compose up -d
docker logs members_api --tail 20
curl -s http://127.0.0.1:5181/api/health     # attendu : "demo":false
```

À partir de là, chaque déploiement de `main` met aussi cette instance à jour.

---

## D. Importer les données

### D1. Déposer les fichiers sur le serveur
Sur ton PC, ouvre `members/api/data/transfert-vps.txt`. Copie tout son contenu et colle-le dans le terminal SSH du VPS. Les fichiers sont compressés et vérifiés par empreinte. Attendu :

```
OK members-import.json
OK instruments.json
```

### D2. Vérifier, puis importer
Utilise ton adresse **telle qu'elle figure dans le fichier des adhérents** : elle reçoit le rôle super admin.

```bash
docker exec members_api node src/admin/importInitial.js --super-admin ton@adresse.fr
docker exec members_api node src/admin/importInitial.js --super-admin ton@adresse.fr --appliquer
```

La seconde commande affiche **ton lien d'accès personnel**. Ouvre-le et choisis ton mot de passe.

L'import ne s'exécute que sur une base vide. Pour le refaire, il faut d'abord recréer la base (étape C3, en commençant par `DROP DATABASE members;`).

### D3. Faire le ménage

```bash
docker exec members_api rm -f /app/data/members-import.json /app/data/instruments.json
```

Sur ton PC, supprime aussi `players.json`, `members-import.json`, `transfert-vps.txt` et `import-rapport.txt` dans `members/api/data/`.

---

## E. Avant d'inviter les membres

1. **Ouvrir la saison 2026-2027.** Dans Gestion › Saisons, clique sur « Ouvrir la saison 2026-2027 », case « Reconduire les commissions » cochée. Chaque membre reçoit une adhésion 2026-2027 « non payée », avec sa caution et son poste en commission reconduits. La saison 2025-2026 reste consultable dans l'historique.
2. **Mettre la liste à jour** dans Gestion › Membres :
   - **archive** ceux qui sont partis : ils restent dans l'historique de 2025-2026 ;
   - **ajoute** les nouveaux avec « + Nouveau membre », sans cocher l'invitation pour l'instant ;
   - **corrige les élus** si le bureau a changé. Mets aussi à jour les rôles Bureau et Meneur : ils ne dépendent pas de la saison ;
   - **ajoute** les suppléants de commission (par exemple toi pour Instru, côté lumières) ;
   - **corrige** les points du rapport (dates de naissance…) ;
   - **vérifie** les attributions d'instruments, qui reflètent déjà la situation actuelle.

   La trésorerie marque les cotisations 2026-2027 au fil de l'eau.
3. **Sauvegardes** : mets à jour le script, qui sauvegarde désormais aussi la base membres et les photos.
   ```bash
   sudo curl -fsSL https://raw.githubusercontent.com/Jean-Charles-Audebert/batasite2/main/scripts/backup.sh -o /usr/local/bin/batasite2-backup.sh
   sudo chmod +x /usr/local/bin/batasite2-backup.sh
   /usr/local/bin/batasite2-backup.sh
   ```
4. **Test d'envoi** : invite 2 ou 3 personnes du bureau depuis leur fiche. Vérifie que l'e-mail arrive, et pas dans les indésirables, puis que le lien fonctionne.
5. **Lancement** : le bouton « Inviter les N membres » de Gestion › Membres envoie le reste. Les e-mails partent par lots de 50 toutes les 5 minutes.
