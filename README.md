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

## Application membres
L'application membres est devenue **Tutti**, produit de CaixaDev, dans son propre dépôt (`caixadev-dev/tutti`).
Batala y est une organisation comme les autres (préréglage `batala`) ; ses instances sont décrites dans le dépôt Tutti :
`proto-members.batala-lr.com` (démo privée, suit `develop`) et `members.batala-lr.com`.

Reste ici, propre à Batala : `tools/firebase-export` et `tools/members-import`, qui préparent sur ce poste la reprise
des données de l'ancienne appli (fichiers produits dans `members/api/data/`, jamais versionnés).
