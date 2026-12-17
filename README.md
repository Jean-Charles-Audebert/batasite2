# Batala La Rochelle – Administration et Site

Ce dépôt contient le code source du site officiel de Batala La Rochelle ([https://batala-lr.com](https://batala-lr.com)) ainsi que son interface d'administration sécurisée.

## À quoi sert ce dépôt ?
- **Site public** : présente l'association, les événements, la galerie photo/vidéo et les informations de contact.
- **Interface d'administration** : permet de gérer le contenu du site (sections, médias, événements, etc.) via une interface web sécurisée.

## Fonctionnement de la partie admin
- Accès réservé aux administrateurs via une page de connexion.
- Gestion des sections éditables du site (présentation, agenda, galerie, etc.).
- Ajout, modification, suppression et réorganisation des médias et événements.
- Invitation de nouveaux admins et renouvellement du mot de passe par e-mail.
- Toutes les actions sensibles nécessitent une authentification.

## Structure
- **back/** : API Node.js (Express) + PostgreSQL
- **front/** : application React (Vite), servie en production par nginx qui relaie `/api` et `/uploads` vers l'API

Deux environnements seulement : **développement local** et **production** (VPS).

## Développement local
Prérequis : Node 20+ et un PostgreSQL local.

```bash
# API
cd back
cp .env.local.example .env.local   # puis adapter les valeurs
npm install
npm run dev                        # http://localhost:5000

# Front (dans un autre terminal)
cd front
npm install
npm run dev                        # http://localhost:5173 (relaie /api et /uploads vers :5000)
```

Au démarrage, l'API crée les tables manquantes et, **uniquement si la base est vide**, les comptes admin (`ADMIN_*`, `SUPER_ADMIN_*`), les médias et le contenu initial (`back/src/config/data.json`). Les données existantes ne sont jamais écrasées.

## Production
- À chaque push sur `main`, GitHub Actions (`.github/workflows/deploy.yml`) :
  1. construit les images Docker du front et du back ;
  2. les pousse sur Docker Hub ;
  3. se connecte en SSH au VPS et relance `docker compose pull && docker compose up -d`.
- Sur le VPS, `docker-compose.yml` et le fichier `.env` (modèle : `.env.production.example`) sont dans `/home/debian/batasite2`.
- Le site est exposé sur le port 5180 ; le proxy HTTPS de l'hôte relaie le domaine vers ce port.
- Les secrets ne sont jamais commités : les fichiers `.env*` sont ignorés par git.

## Sauvegardes (VPS)
Le script `scripts/backup.sh` sauvegarde la base tous les jours (30 jours conservés) et les médias chaque dimanche (8 semaines conservées) dans `/home/debian/backups/batasite2`. Une sauvegarde incomplète ne remplace jamais les précédentes.

Installation sur le VPS :
```bash
sudo curl -fsSL https://raw.githubusercontent.com/Jean-Charles-Audebert/batasite2/main/scripts/backup.sh -o /usr/local/bin/batasite2-backup.sh
sudo chmod +x /usr/local/bin/batasite2-backup.sh
/usr/local/bin/batasite2-backup.sh   # premier essai
echo "30 3 * * * debian /usr/local/bin/batasite2-backup.sh >> /home/debian/backups/backup.log 2>&1" | sudo tee /etc/cron.d/batasite2-backup
```

Restauration de la base (efface puis remplace tout le contenu actuel) :
```bash
docker exec batasite2_db psql -U <DB_USER> -d <DB_NAME> -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
gunzip -c /home/debian/backups/batasite2/db/db_AAAA-MM-JJ_HHMM.sql.gz | docker exec -i batasite2_db psql -U <DB_USER> -d <DB_NAME>
```
Restauration des médias :
```bash
tar -xzf /home/debian/backups/batasite2/uploads/uploads_AAAA-MM-JJ_HHMM.tar.gz -C /home/debian/batasite2
```

Ces sauvegardes restent sur le VPS : pour se protéger d'une panne du serveur, en copier régulièrement une sur un autre support.

---

Pour toute question contactez l'équipe Batala La Rochelle via le site officiel.
Pour toute question liée au code ou au développement, contactez-moi.

## Application membres (prototype)
Code isolé du site vitrine :
- `members/api` : API Express, conteneur et utilisateur PostgreSQL dédiés ;
- `members/web` : PWA React ;
- `shared/` : briques techniques communes sans dépendance.

La conception est dans `docs/app-membres/conception.md` et le déploiement du prototype dans `docs/app-membres/deploiement-proto.md`.

Développement local :
```bash
cd members/api && cp .env.example .env.local   # puis adapter (base « members », utilisateur « members_app »)
npm install && npm run dev                        # http://localhost:5100, données de démo créées au premier démarrage
cd members/web && npm install && npm run dev      # http://localhost:5174
```
Tests des droits : `cd members/api && TEST_DB_NAME=members_test npm test`. Le contrôle d'isolation se lance avec `node scripts/check-isolation.js`.

### Une seule appli, plusieurs organisations
Le même code sert Batala, la démo générique (Tutti) et d'autres ensembles : rien de propre à un ensemble n'est écrit
dans le code, tout vient de `members/api/src/config/organisation.js` (nom, logo, couleurs, pupitres, matériel lumière,
types de réparation, jeu de démonstration). L'organisation servie est choisie au démarrage de l'API :
- `ORG_PRESET=<nom>` : un préréglage du fichier (`batala`, `batucada-exemplo`) ;
- `ORG_CONFIG_FILE=/chemin/organisation.json` : un fichier JSON de même forme (logo relatif à ce fichier).

Le navigateur reçoit l'identité par `GET /api/config` et le logo par `GET /api/brand/logo` (fichier de l'organisation,
sinon généré à partir du nom et des couleurs). Seul le manifeste de l'appli installée se fixe à la construction de
l'image web : arguments `VITE_APP_NAME`, `VITE_APP_SHORT_NAME`, `VITE_THEME_COLOR`.

Démo publique (`DEMO_MODE=true` et `DEMO_PUBLIC=true`) : profils accessibles sans code, aucun envoi de fichier,
données remises à zéro chaque nuit (`DEMO_RESET_HOUR`).
