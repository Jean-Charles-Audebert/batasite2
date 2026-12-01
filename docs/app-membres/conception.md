# Application membres – Conception

> Document de travail. **Version 4** (29/11/2026) : commissions avec élu et suppléants, droits sur les instruments réservés à la Com' Instru, adresse du prototype validée.

## 1. Objectif

Une application web installable (PWA) réservée aux membres de Batala La Rochelle, sur `members.batala-lr.com`. Elle est hébergée sur le même VPS que le site vitrine.

- **Trombinoscope** des membres, rangés par pupitre.
- **Profil** modifiable par chaque membre, avec contrôle de la visibilité de ses coordonnées.
- **Suivi des instruments** : inventaire réel, attributions, historique. Elle remplace l'appli Firebase `instrus`.
- **Signalement de problèmes** sur un instrument, avec une liste de réparations que la Com' Instru s'affecte puis acquitte.
- **Matériel lumière** (batteries, modules, câbles) et ses prêts.
- **Gestion des membres, des saisons et des rôles** par le bureau.
- **Plus tard** : affectation générale de tâches, gestion d'événements et statistiques de participation. Le modèle de données y est préparé dès maintenant (§4.6).

Première étape : un **prototype utilisable**, avec des **membres fictifs**, le **vrai parc d'instruments** et des **accès de démonstration** pour le bureau.

## 2. Architecture : dans `batasite2`, mais isolée du site vitrine

Exigence : l'appli membres vit dans le même dépôt, mais **le code du site vitrine et celui de l'appli membres ne se mélangent pas**. Un bug ou une faille côté vitrine ne doit pas donner accès aux données des membres.

### 2.1 Organisation du dépôt

```
batasite2/
├── back/                  API du site vitrine (inchangée)
├── front/                 site vitrine (inchangé)
├── members/
│   ├── api/               NOUVEAU : API membres (Express), son propre conteneur
│   └── web/               NOUVEAU : application membres (React + Vite + PWA)
├── shared/                NOUVEAU : briques techniques communes, sans données métier
│   └── (hachage des mots de passe, jetons, limitation de requêtes, envoi d'e-mails, validation)
└── docs/
```

### 2.2 Les quatre niveaux d'isolation

| Niveau | Site vitrine | Appli membres |
|---|---|---|
| **Processus** | conteneur `backend` | conteneur `members-api` séparé |
| **Base de données** | schéma `public`, utilisateur `batasite2` | schéma `members`, utilisateur `members_app` |
| **Droits en base** | **aucun droit** sur le schéma `members` | aucun droit sur `public` |
| **Code** | n'importe jamais `members/` | n'importe jamais `back/` ni `front/` |

- **Même serveur PostgreSQL, mais deux utilisateurs.** Chacun ne voit que son schéma : même compromise, l'API vitrine ne peut pas lire les données des membres.
- **Les imports interdits sont vérifiés automatiquement** par une règle ESLint (`no-restricted-imports`) lancée en CI. Seul `shared/` est partagé, et il ne contient aucune donnée ni règle métier.
- **Des secrets séparés** : un secret de jeton propre à l'appli membres. Un jeton du site vitrine n'est pas valable côté membres, et inversement.
- **Un cookie de session limité au sous-domaine** `members.batala-lr.com`.

### 2.3 Hébergement
```
members.batala-lr.com → Cloudflare → nginx de l'hôte (filtre Cloudflare déjà en place)
    → conteneur members-web (127.0.0.1:5181) → /api → conteneur members-api
```

**Prototype : une adresse dédiée, une instance séparée.**
- Le prototype a sa propre adresse, parce qu'il pourra être montré à d'autres personnes pour recueillir leur avis, y compris une fois l'application réelle en service.
- Il tourne en **instance séparée** : ses propres conteneurs (`proto-members-api`, `proto-members-web`), sa propre base (`members_proto`) et `DEMO_MODE=true`. Les données réelles ne s'y trouvent jamais, et la démo peut être réinitialisée sans risque.

**Adresse retenue : `proto-members.batala-lr.com`.** Elle est couverte par le certificat gratuit de Cloudflare. `proto.members.batala-lr.com`, sur deux niveaux, aurait demandé une option payante.

### 2.4 Comptes
Dans un premier temps, **les comptes de l'appli membres sont indépendants** de ceux de l'admin du site vitrine. Dans l'appli membres, le rôle « Admin du site » est le plus élevé : c'est le seul à pouvoir **supprimer définitivement** des données (§4.7). Il ne donne pas encore accès à l'admin vitrine.

**À terme**, l'admin du site pourra déléguer la connexion à l'appli membres : un seul compte, et le site vérifie une signature numérique sans jamais accéder aux données des membres. Cette fusion se fera dans une étape dédiée, sans casser l'isolation.

## 3. Rôles, commissions et badges

Deux notions distinctes, cumulables :
- les **rôles** décrivent la **place dans l'association** (bureau, meneur…) et donnent des droits **généraux** ;
- les **commissions** donnent des droits **sur leur domaine** : la Com' Instru gère les instruments, la Com' Costume n'y touche pas.

Chaque rôle et chaque commission a un **badge** (pictogramme, couleur, libellé court), affiché **à côté de l'avatar** : petit dans le trombinoscope, en entier sur le profil.

### 3.1 Rôles
Les rôles système ne peuvent pas être supprimés. Les autres rôles sont créés par le bureau.

| Rôle | Signification |
|---|---|
| **Super admin** | Toi. **Toutes les permissions, présentes et futures**, sans avoir à les lister. **Rôle secret** (voir ci-dessous) |
| **Admin du site** | Administrateur de l'application. Tous les droits actuels, et seul à pouvoir supprimer des données |
| **Bureau** | Membres du bureau : gestion des membres et des saisons, consultation de tout |
| **Meneur** | Consultation de tout, y compris les données masquées |

**Rôle secret (Super admin)** :
- le statut de Super admin **n'est jamais montré aux autres membres** : pas de badge, et absent du trombinoscope, des fiches et des futures listes (écran des rôles, gestion des membres), y compris pour le bureau et l'admin du site ;
- seul son titulaire voit ce statut ;
- le rôle est marqué `is_secret` en base, et une contrainte interdit d'en rendre le badge visible ;
- la règle est vérifiée par un test automatique sur les réponses de l'API ;
- **les actions du Super admin sont tracées dans le journal** comme celles de tout le monde. Seule l'étiquette « Super admin » n'y apparaît pas pour les autres.

L'ancien rôle « Référent instruments » disparaît : il est remplacé par **suppléant de la Com' Instru** (§3.2).

### 3.2 Commissions : élu et suppléants
Les commissions forment une liste fixe : Trésorerie, Secrétariat, Tour, Événement, Instru, Costume, Communication. Chaque membre d'une commission y a un **niveau** :

| Niveau | Qui | Droits |
|---|---|---|
| **Élu** | Le responsable officiel, élu par l'association. **Il fait forcément partie du bureau**, ce que l'application vérifie | Tous les droits de la commission. Il apparaît comme **référent officiel**, en premier dans les listes et en premier destinataire des e-mails |
| **Suppléant** | Un membre qui aide la commission, au bureau ou non | **Les mêmes droits que l'élu** sur le domaine de la commission |

Exemple pour 2026-2027 : Mojito est **élu** à la Com' Instru, et toi **suppléant**, parce que tu gères les lumières. Vous avez les mêmes droits sur les instruments, mais c'est Mojito qui est affiché comme référent officiel.

**Droits par commission dans le prototype**

| Commission | Droits sur son domaine |
|---|---|
| **Instru** | Attributions des instruments, inventaire, réparations (s'affecter, affecter, acquitter), matériel lumière et prêts. **Reçoit les e-mails de signalement**, l'élu en premier destinataire |
| Trésorerie | Cotisations et cautions |
| Secrétariat | Fiches des membres, invitations, archivage |
| Tour, Événement, Costume, Communication | Badges seulement pour l'instant ; des droits viendront avec les fonctionnalités concernées (par exemple les événements) |

**Est-ce trop complexe pour un prototype ? Non.** Ce n'est qu'une liste fixe de commissions, plus un champ « niveau » (élu / suppléant) sur l'appartenance d'un membre à une commission. Côté code, une seule règle : « a le droit X s'il est membre (élu ou suppléant) d'une commission qui donne X, ou s'il a un rôle qui donne X ». Et ce modèle évite de devoir tout restructurer quand les commissions Costume ou Événement auront leurs propres écrans.

### 3.3 Permissions

| Permission | Membre | Meneur | Com' Instru (élu / suppléant) | Bureau | Admin du site |
|---|:-:|:-:|:-:|:-:|:-:|
| Trombinoscope, profils (champs publics), anniversaires, **instruments principaux de tous** | ✅ | ✅ | ✅ | ✅ | ✅ |
| Modifier son profil et son avatar, voir sa cotisation et sa caution | ✅ | ✅ | ✅ | ✅ | ✅ |
| Signaler un problème | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Tout consulter** : membres, **champs masqués, cotisations, cautions** | – | ✅ | – | ✅ | ✅ |
| Consulter les instruments, les réparations et le matériel lumière | – | ✅ | ✅ | ✅ | ✅ |
| **Modifier** les attributions, l'inventaire et le matériel lumière ; s'affecter ou affecter une réparation, l'acquitter | – | – | ✅ | – | ✅ |
| Recevoir les e-mails de signalement | – | – | ✅ | – | – |
| Gérer cotisations et cautions | – | – | – | ✅ (Com' Trésorerie) | ✅ |
| Gérer les membres, les saisons, les rôles et les commissions, **archiver** un membre | – | – | – | ✅ | ✅ |
| **Supprimer définitivement** (anonymiser) un membre ou un ancien membre | – | – | – | – | ✅ |
| Modifier le site vitrine (plus tard, §2.4) | – | – | – | – | ✅ |

Un membre du bureau qui n'est pas dans la Com' Instru **consulte** les instruments mais ne peut **pas les modifier**.

## 4. Données (schéma `members`)

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : a
    ROLES ||--o{ USER_ROLES : regroupe
    USERS ||--o{ MEMBERSHIPS : "adhère"
    SEASONS ||--o{ MEMBERSHIPS : couvre
    USERS ||--o{ INSTRUMENT_ASSIGNMENTS : joue
    INSTRUMENTS ||--o{ INSTRUMENT_ASSIGNMENTS : "attribué à"
    INSTRUMENTS ||--o{ REPAIR_REQUESTS : concerne
    USERS ||--o{ REPAIR_REQUESTS : "signale / traite"
    LIGHT_EQUIPMENT ||--o{ LIGHT_LOANS : "prêté via"
    USERS ||--o{ LIGHT_LOANS : emprunte
```

### 4.1 `users` (membres)
| Champ | Notes |
|---|---|
| `email`, `password_hash` | Connexion par invitation (lien par e-mail) |
| `first_name`, `last_name`, `nickname` | **Nom affiché** = surnom, sinon « Prénom N. » |
| `avatar` | **Toujours visible**, sans case de visibilité. Image carrée en WebP 512 px, modifiable par le membre. À défaut, un avatar avec les initiales du nom affiché |
| `address`, `phone`, `contact_email` | Chacun avec une case de visibilité (`*_public`), **cochée par défaut** |
| `costume_top_size`, `costume_bottom_size` | Chacun avec une case de visibilité |
| `birth_date` | **Le jour et le mois sont visibles par tous** (anniversaires). L'**année** a sa propre case de visibilité, `birth_year_public` |
| `joined_year` | Année d'arrivée à Batala |
| `status` | `actif` / `ancien` / `supprime` |
| `archived_at`, `deleted_at` | Date d'archivage (ancien membre), date de suppression (voir §4.7) |

Le **pupitre n'est pas stocké** : il se déduit de l'**instrument principal en cours**.

### 4.2 `seasons` et `memberships` : la cotisation dépend de la saison
- `seasons` : `label`, `start_date`, `end_date`, `is_current`.
  - Une saison **commence fin septembre** et porte le nom de ses deux années : la saison en cours est **« 2026-2027 »**.
  - Les dates exactes de début et de fin se règlent quand le bureau ouvre la saison (proposition par défaut : le dernier lundi de septembre).
- `memberships` : `user_id`, `season_id`, `dues_status` (`payee` / `non_payee` / `partielle`), `dues_amount_paid` (optionnel), `deposit_given` (oui / non).

Pourquoi : une cotisation est payée pour une saison. Ce modèle garde l'historique d'une année sur l'autre et sert de base aux futures statistiques. Par exemple : combien de membres actifs sur une saison donnée, et qui ont participé à quoi.

### 4.3 Rôles, commissions et badges
- `roles` : `key`, `label`, `is_system`, `permissions`, `badge_icon`, `badge_color`.
- Rôles système : `admin_site`, `bureau`, `meneur`.
- `user_roles` : `user_id`, `role_id`.
- `commissions` : `key` (`tresorerie`, `secretariat`, `tour`, `evenement`, `instru`, `costume`, `communication`), `label`, `permissions`, `badge_icon`, `badge_color`.
- `user_commissions` : `user_id`, `commission_id`, `level` (`elu` / `suppleant`), `season_id`.
  - Une commission a **au plus un élu par saison**, et l'élu doit avoir le rôle Bureau.
  - Rattacher l'appartenance à une saison garde l'historique des élus d'une année sur l'autre.

### 4.4 Instruments
**`instruments`**
| Champ | Notes |
|---|---|
| `code` | Unique : `B1-01`, `B2-05`, `2B-03`, `CC-09`, `R-11`, `R-perso01`… |
| `pupitre` | Liste fixe : **Basse 1 (`B1`), Basse 2 (`B2`), Dobra (`2B`), Caixa (`CC`), Répinique (`R`)** |
| `is_personal` | Instrument personnel d'un membre |
| `weight_kg`, `has_sticker`, `has_light`, `observation` | Repris de Firebase |
| `out_of_service` | Retiré du parc |

**Les statuts sont calculés, jamais stockés** :
- **dispo** : aucune attribution en cours ;
- **attribué** : une attribution en cours ;
- **à réparer** : au moins un signalement non acquitté. Ce statut se cumule avec les deux autres.

**`instrument_assignments`**
- Champs : `instrument_id`, `user_id`, `is_primary`, `start_date`, `end_date`.
- Au plus **une attribution en cours par instrument**, et **un seul instrument principal par membre**. Les deux règles sont imposées par la base.
- L'historique complet est conservé. Il permettra de retrouver *le pupitre d'un membre à une date donnée*, ce qui servira aux statistiques d'événements par pupitre.

### 4.5 Réparations et matériel lumière
**`repair_requests`**
- `instrument_id` et `reported_by`.
- `type` : `peau` / `lumieres` / `autre`.
- `checklist` : les réponses au questionnaire.
- `description`.
- `assignee_id` : le membre de la Com' Instru qui s'en occupe, affecté par lui-même ou par un autre membre de la commission.
- `status` : `ouvert` → `pris_en_charge` → `resolu`.
- `resolution_note`, `resolved_by`, et les dates.
- Une réparation acquittée sort de la liste des tâches mais reste dans l'historique de l'instrument.
- Le **membre qui a signalé n'est pas notifié** de la résolution : la personne qui répare le contacte de vive voix pour récupérer l'instrument.

**`light_equipment`**
- `code` et `observation`.
- `type` : `batterie` / `module_commande` / `cable_batterie_module` / `cable_module_led`.
- `status` : `en_stock` / `prete` / `hs`.

**`light_loans`**
- `equipment_id`, `user_id`, `instrument_id` (optionnel), `start_date`, `end_date`.

Composition d'un kit :
- **Basse 1 / Basse 2** : une batterie et son câble.
- **Autres pupitres** : une batterie, un module de commande et leurs câbles.

### 4.6 Préparé pour la suite (non développé maintenant)
- **Tâches génériques** : `assignee_id` et les statuts des réparations reprennent le modèle d'une future table `tasks`. Les réparations pourront y être rattachées sans migration douloureuse.
- **Événements** : tables futures `events` (date, type : répétition, sortie, concert…, lieu, saison) et `event_attendance` (`event_id`, `user_id`, statut prévu / présent / absent / excusé).
  - **Ce qu'il faut garantir dès maintenant**, et que le modèle ci-dessus garantit :
    - un membre garde le même identifiant pour toujours, même s'il est supprimé ;
    - les saisons existent ;
    - le pupitre se reconstitue à n'importe quelle date grâce à l'historique des attributions.
  - Avec ces trois garanties, les taux de participation par saison, par pupitre et par membre se calculent sans rien changer à l'existant.

### 4.7 Suppression d'un membre : anonymisation partielle
Deux opérations distinctes :
- **Archiver** (bureau) : le membre devient **ancien membre**. Il ne se connecte plus et disparaît du trombinoscope, mais **toutes ses données sont conservées**, sans limite de durée.
- **Supprimer** (**admin du site uniquement**) : c'est l'anonymisation partielle décrite ci-dessous, irréversible et soumise à confirmation.

La suppression **ne supprime pas la ligne**. Le membre passe à `status = supprime` et :
- **on conserve** le prénom et le nom, l'historique des instruments attribués, les signalements, les prêts de matériel et, plus tard, les présences ;
- **on efface** l'e-mail et le mot de passe (plus de connexion possible), l'avatar, le surnom, l'adresse, le téléphone, la date de naissance, les tailles de costume, les rôles et les commissions.

Le membre disparaît du trombinoscope et des listes. Il reste visible dans les historiques, sous la forme « Prénom NOM (ancien membre) ».

### 4.8 `audit_log`
Qui a modifié quoi et quand : attributions, champs masqués, rôles, cotisations, suppressions.

## 5. Écrans

### Tous les membres
1. **Connexion** : e-mail et mot de passe, mot de passe oublié. En prototype, l'écran « Démo » (§7).
2. **Accueil = trombinoscope**
   - Des sections Basse 1, Basse 2, Dobra, Caixa, Répinique, puis « Sans instrument ».
   - Photos rondes et nom affiché, dans l'esprit des trombinoscopes PDF (fond rouge Batala).
   - **Petit avatar** et **badges** des rôles et commissions.
   - Recherche par nom ou surnom.
   - En haut, un bandeau discret « 🎂 Anniversaires de la semaine ».
3. **Profil d'un membre** : **grand avatar**, badges, nom affiché, nom complet, pupitre, **instrument principal**, anniversaire (avec l'année si elle est visible), champs publics, et des boutons « Appeler » ou « Écrire » si l'information est visible.
4. **Mon profil** :
   - modification de l'avatar (recadrage), des champs et de la visibilité (dont l'année de naissance) ;
   - cotisation et caution de la saison en cours, en lecture seule ;
   - mes instruments, avec un bouton **« Signaler un problème »** sur chacun.
5. **Signaler un problème** : un assistant en 3 étapes.
   - **Étape 1** : choix de l'instrument.
   - **Étape 2** : choix du type de problème :
     - **Changer la peau** ;
     - **Problème de lumières** :
       - Basse 1 / Basse 2 : batterie chargée ? câble en bon état ?
       - Autres pupitres : batterie chargée ? câbles module → LED et batterie → module ? La panne persiste-t-elle avec une autre batterie, un autre module, un autre câble batterie → module ?
     - **Autre problème** : un texte libre.
   - **Étape 3** : récapitulatif et envoi. L'instrument passe « à réparer » et un e-mail part à la Com' Instru (l'élu en premier destinataire).

### Meneurs et bureau (consultation)
6. Accès en lecture aux écrans 7 à 9. Les meneurs voient aussi les écrans 10 et 11, y compris les champs masqués, les cotisations et les cautions.

### Com' Instru (élu et suppléants)
7. **Instruments** : la liste par pupitre, avec des étiquettes dispo / attribué / à réparer, des filtres, une fiche détaillée et l'historique. Actions : attribuer, libérer, définir l'instrument principal, modifier, retirer du parc.
8. **Réparations = liste de tâches** :
   - **« À prendre »**, **« Mes réparations »** et **« Toutes »** ;
   - boutons **« Je m'en occupe »** et **« Affecter à… »**, puis **« Résolu »** avec une note ;
   - la réparation sort alors de la liste.
9. **Matériel lumière** : le stock par type, les prêts en cours, l'historique, les actions prêter et rendre, et la mise hors service.

### Bureau
10. **Membres** : liste complète avec filtres (cotisation, caution, anciens, commission), invitation, modification, affectation aux rôles et commissions, **archivage**. Le bouton **Supprimer** n'apparaît que pour l'admin du site.
11. **Saisons** : ouvrir une nouvelle saison. Les adhésions sont créées pour les membres actifs, et la cotisation repart à « non payée ».
12. **Rôles et commissions** :
    - création et renommage des rôles, permissions et badges ;
    - pour chaque commission et chaque saison, l'élu et les suppléants.

    Les rôles système et la liste des commissions sont verrouillés.

## 6. PWA, notifications, RGPD
- **PWA** : installable, aux couleurs Batala. Le trombinoscope et mon profil restent consultables hors connexion.
- **Notifications : trois canaux, du plus direct au plus sûr.**
  1. **Dans l'application** (toujours) : une cloche avec un compteur et la liste des notifications. C'est la référence : rien ne s'y perd.
  2. **Notification push** (si le membre l'a autorisée sur au moins un appareil) : elle arrive même application fermée.
  3. **E-mail de secours** : envoyé seulement si le destinataire **n'a pas d'appareil abonné aux notifications push**, ou s'il **n'a pas ouvert la notification au bout de 2 heures**.

  **Préférences du membre** : « push seulement », « push puis e-mail si non lu » (par défaut) ou « toujours un e-mail ».

  **Où le push fonctionne** :
  | Appareil | Appli installée (PWA) | Simple site dans le navigateur |
  |---|---|---|
  | Android (Chrome, Firefox, Edge…) | ✅ | ✅ |
  | Ordinateur (Chrome, Firefox, Edge, Safari) | ✅ | ✅, tant que le navigateur tourne |
  | iPhone / iPad (iOS 16.4 et plus) | ✅ | ❌ : **seulement si l'appli est ajoutée à l'écran d'accueil** |

  Il faut aussi que le membre ait **accepté** les notifications. L'application le propose au bon moment (par exemple quand un membre de la Com' Instru ouvre la liste des réparations), pas dès la première visite. Sur iPhone, elle explique d'abord comment l'ajouter à l'écran d'accueil.

  **Technique** : notifications Web Push standard, sans service tiers payant (bibliothèque `web-push` et clés VAPID). En démo, aucun envoi réel : les notifications push s'affichent sur l'appareil de démo, et les e-mails dans la boîte de démo.
- **RGPD** :
  - à la première connexion, un écran explique « qui voit quoi » (l'avatar et l'anniversaire sont visibles de tous, le reste est réglable), et invite à choisir son avatar ;
  - anonymisation partielle à la suppression (§4.7) ;
  - hébergement en France ;
  - sauvegardes quotidiennes : le script actuel est à étendre au schéma `members` ;
  - aucune donnée réelle de membre dans le prototype.

## 7. Prototype
- **Hébergement** : sur le VPS de l'association, en **instance séparée** à son adresse dédiée (§2.3).
- **Instruments** : **import du vrai parc** depuis Firebase (codes, pupitres, poids, sticker, lumière, observations). **Les attributions réelles ne sont pas importées**, puisqu'elles relient des instruments à de vraies personnes. Le prototype attribue les instruments à des membres fictifs.
- **Membres fictifs** : environ 60, avec :
  - une répartition réaliste par pupitre, des noms inventés et des avatars illustrés (quelques-uns sans avatar, pour voir les initiales) ;
  - des anniversaires répartis sur l'année, dont un dans la semaine ;
  - un bureau complet avec ses 7 commissions, chacune avec son élu et, pour certaines, des suppléants hors bureau ;
  - quelques anciens membres, et un membre supprimé pour voir l'anonymisation.

  S'y ajoutent les saisons 2025-2026 et 2026-2027 (en cours), et des signalements à différents stades.
- **Accès démo** :
  - un écran « Essayer en tant que… » protégé par un code de démo ;
  - sept profils : *Membre*, *Meneur*, *Élu Com' Instru (Bureau)*, *Suppléant Com' Instru*, *Élu Com' Trésorerie (Bureau)*, *Bureau*, *Admin du site* ;
  - disponible seulement si `DEMO_MODE=true`.
- **E-mails** : une boîte de réception de démo, aucun envoi réel.
- **Réinitialisation** chaque nuit, ou par un bouton (profil Bureau).

## 8. Pile technique
- **`members/web`** : React 19, Vite, `react-router`, `vite-plugin-pwa`.
- **`members/api`** :
  - Express 5 et validation Joi ;
  - un middleware `requirePermission(...)` sur chaque route ;
  - des **migrations versionnées** (`node-pg-migrate`) ;
  - `sharp` pour les photos.
- **`shared/`** : extraction progressive depuis `back/` des briques déjà écrites (mots de passe, jetons, limitation, e-mails). Le site vitrine les utilisera aussi, sans changer de comportement.
- **Tests** : tests d'API sur les permissions, et règle ESLint d'isolation en CI.

## 9. Étapes

| Étape | Contenu | Résultat |
|---|---|---|
| **0. Socle** | `shared/`, `members/api` et `members/web`, schéma et utilisateur de base dédiés, migrations, connexion, mode démo, CI, sous-domaine | Coquille installable, connexion démo |
| **1. Trombi et profils** | Trombinoscope, fiches, mon profil, photo, visibilité, données fictives | **Premier prototype pour le bureau** |
| **2. Instruments** | Import Firebase, inventaire, attributions, instrument principal, historique | Remplace l'appli Firebase |
| **3. Réparations** | Assistant de signalement, liste de tâches, affectation, acquittement, e-mails | Le bouton « Signaler » fonctionne |
| **4. Matériel lumière** | Équipements (batteries, modules, câbles), prêts | Remplace la page « stock lumières » |
| **5. Bureau** | Membres, saisons et cotisations, rôles, suppression anonymisée | Le bureau gère tout |
| **6. Mise en service** | Vraies données (import du fichier des adhérents et des attributions Firebase), instance séparée sans mode démo, invitations groupées. Voir [mise-en-production.md](mise-en-production.md) | Production |
| *Plus tard* | Tâches génériques, événements et statistiques, notifications push | – |

## 10. Questions restantes
Aucune question bloquante. Les points suivants seront tranchés au fil des étapes, quand les écrans concernés seront construits :
- les droits propres aux commissions Tour, Événement, Costume et Communication ;
- l'affectation générale de tâches, au-delà des réparations ;
- la gestion des événements et les statistiques de participation.
