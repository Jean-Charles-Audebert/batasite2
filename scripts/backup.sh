#!/bin/sh
# Sauvegarde de la base PostgreSQL et des médias (à lancer sur le VPS, voir README).
#  - base : tous les jours, 30 derniers jours conservés
#  - médias (uploads) : le dimanche, 8 dernières semaines conservées
set -eu

APP_DIR="${APP_DIR:-/home/debian/batasite2}"
BACKUP_DIR="${BACKUP_DIR:-/home/debian/backups/batasite2}"
DB_CONTAINER="${DB_CONTAINER:-batasite2_db}"
STAMP=$(date +%Y-%m-%d_%H%M)

# Lit une variable du .env (fins de ligne Windows et guillemets ignorés)
env_value() {
  grep "^$1=" "$APP_DIR/.env" | tail -n 1 | cut -d= -f2- | tr -d '\r' | sed 's/^["'"'"']//; s/["'"'"']$//'
}

# Nom de la base et utilisateur (aucun mot de passe n'est utilisé ici)
DB_NAME=$(env_value DB_NAME)
DB_USER=$(env_value DB_USER)
if [ -z "$DB_NAME" ] || [ -z "$DB_USER" ]; then
  echo "ERREUR : DB_NAME ou DB_USER absent de $APP_DIR/.env" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR/db" "$BACKUP_DIR/uploads"
chmod 700 "$BACKUP_DIR"

# 1. Base de données (format SQL compressé)
DB_FILE="$BACKUP_DIR/db/db_$STAMP.sql.gz"
docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" --no-owner | gzip > "$DB_FILE.tmp"
# Une sauvegarde vide ou tronquée ne remplace jamais les précédentes
if [ "$(gzip -dc "$DB_FILE.tmp" | grep -c 'CREATE TABLE')" -lt 3 ]; then
  echo "ERREUR : sauvegarde de la base incomplète" >&2
  rm -f "$DB_FILE.tmp"
  exit 1
fi
mv "$DB_FILE.tmp" "$DB_FILE"
echo "Base sauvegardée : $DB_FILE ($(du -h "$DB_FILE" | cut -f1))"

# 2. Médias, une fois par semaine (le dimanche) ou si aucune sauvegarde n'existe
if [ "$(date +%u)" = "7" ] || [ -z "$(ls -A "$BACKUP_DIR/uploads")" ]; then
  UP_FILE="$BACKUP_DIR/uploads/uploads_$STAMP.tar.gz"
  tar -czf "$UP_FILE" -C "$APP_DIR" uploads
  echo "Médias sauvegardés : $UP_FILE ($(du -h "$UP_FILE" | cut -f1))"
fi

# 3. Appli membres (si installée) : base tous les jours, photos le dimanche
MEMBERS_DB="${MEMBERS_DB:-members}"
MEMBERS_CONTAINER="${MEMBERS_CONTAINER:-members_api}"
if docker exec "$DB_CONTAINER" psql -U "$DB_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$MEMBERS_DB'" | grep -q 1; then
  mkdir -p "$BACKUP_DIR/members"
  M_FILE="$BACKUP_DIR/members/members_$STAMP.sql.gz"
  docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" -d "$MEMBERS_DB" --no-owner | gzip > "$M_FILE.tmp"
  if [ "$(gzip -dc "$M_FILE.tmp" | grep -c 'CREATE TABLE')" -lt 10 ]; then
    echo "ERREUR : sauvegarde de la base membres incomplète" >&2
    rm -f "$M_FILE.tmp"
    exit 1
  fi
  mv "$M_FILE.tmp" "$M_FILE"
  chmod 600 "$M_FILE"
  echo "Base membres sauvegardée : $M_FILE ($(du -h "$M_FILE" | cut -f1))"

  if docker inspect "$MEMBERS_CONTAINER" >/dev/null 2>&1 &&
    { [ "$(date +%u)" = "7" ] || ! ls "$BACKUP_DIR/members"/avatars_*.tar.gz >/dev/null 2>&1; }; then
    A_FILE="$BACKUP_DIR/members/avatars_$STAMP.tar.gz"
    docker cp "$MEMBERS_CONTAINER":/app/data/avatars - | gzip > "$A_FILE"
    echo "Photos des membres sauvegardées : $A_FILE ($(du -h "$A_FILE" | cut -f1))"
  fi
  find "$BACKUP_DIR/members" -name 'members_*.sql.gz' -mtime +30 -delete
  find "$BACKUP_DIR/members" -name 'avatars_*.tar.gz' -mtime +56 -delete
fi

# 4. Rotation
find "$BACKUP_DIR/db" -name 'db_*.sql.gz' -mtime +30 -delete
find "$BACKUP_DIR/uploads" -name 'uploads_*.tar.gz' -mtime +56 -delete
