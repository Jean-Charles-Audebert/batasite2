# Déploiement du prototype – proto-members.batala-lr.com

Le prototype tourne sur le VPS du site, en **instance séparée** :
- deux conteneurs, `proto_members_api` et `proto_members_web` ;
- une base `members_proto` avec un utilisateur dédié ;
- des données **fictives** uniquement.

Il est mis à jour automatiquement à chaque déploiement de `main`, dès que le dossier `/home/debian/proto-members` existe.

## 1. DNS (Cloudflare)
Ajouter un enregistrement `A` : `proto-members` → `51.68.70.180`, en mode **proxied** (nuage orange). Le certificat gratuit de Cloudflare couvre `*.batala-lr.com`.

## 2. Base de données
Dans le conteneur PostgreSQL du site :

```bash
cd /home/debian/batasite2
docker exec -it batasite2_db psql -U "$(grep '^DB_USER=' .env | cut -d= -f2 | tr -d '\r')" -d postgres
```

```sql
CREATE ROLE members_proto LOGIN PASSWORD 'MOT_DE_PASSE_FORT';
CREATE DATABASE members_proto OWNER members_proto;
REVOKE ALL ON DATABASE members_proto FROM PUBLIC;
-- Isolation : l'utilisateur du prototype ne peut pas se connecter à la base du site
REVOKE CONNECT ON DATABASE batasite2 FROM PUBLIC;
\q
```

> ⚠️ **Avant la vraie mise en service** (données réelles), le site vitrine devra utiliser son propre utilisateur PostgreSQL, sans privilège particulier. Aujourd'hui il se connecte avec le super-utilisateur créé par l'image Docker, qui peut lire toutes les bases.

## 3. Fichiers du prototype

```bash
mkdir -p /home/debian/proto-members && cd /home/debian/proto-members
curl -fsSL https://raw.githubusercontent.com/Jean-Charles-Audebert/batasite2/main/deploy/proto-members/docker-compose.yml -o docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/Jean-Charles-Audebert/batasite2/main/deploy/proto-members/.env.example -o .env
nano .env   # mot de passe de la base, deux secrets de 32+ caractères, code de démo
chmod 600 .env
```

Générer des secrets :

```bash
openssl rand -hex 32
```

Vérifier le nom du réseau du site, à reporter dans `docker-compose.yml` s'il diffère de `batasite2_batasite2_network` :

```bash
docker network ls | grep batasite2
```

## 4. nginx de l'hôte
Fichier `/etc/nginx/sites-available/proto-members` :

```nginx
server {
    listen 443 ssl;
    server_name proto-members.batala-lr.com;
    include snippets/cloudflare-only.conf;

    ssl_certificate     /etc/nginx/ssl/batala-lr.crt;
    ssl_certificate_key /etc/nginx/ssl/batala-lr.key;

    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:5182;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header CF-Connecting-IP $http_cf_connecting_ip;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/proto-members /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

> Le certificat `/etc/nginx/ssl/batala-lr.crt` doit couvrir `proto-members.batala-lr.com`. Un certificat d'origine Cloudflare pour `*.batala-lr.com` convient. Sinon, en générer un dans Cloudflare (SSL/TLS → Serveur d'origine).

## 5. Démarrage

```bash
cd /home/debian/proto-members
docker compose pull && docker compose up -d
docker logs proto_members_api --tail 20
```

Attendu dans les journaux :
- `✓ Migration appliquée : 001_socle.sql`
- `✓ Démo : 60 membres fictifs…`
- `✓ API membres sur le port 5100 (mode démo)`

Ouvrir https://proto-members.batala-lr.com, choisir un profil et saisir le code de démo.

## Réinitialiser les données de démo

```bash
docker exec proto_members_api node src/demo/seed.js
```
