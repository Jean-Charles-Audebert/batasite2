/**
 * Import et export CSV des adhérents (bureau et admin du site). L'export reprend les fiches et la cotisation de la
 * saison ; l'import, au même format, ajoute les nouveaux (adhésion à la saison en cours, sans invitation : le bureau
 * les invite ensuite). Une ligne dont l'e-mail ou le prénom et le nom existent déjà est ignorée. L'import se vérifie
 * d'abord (aperçu ligne par ligne), puis s'applique en une seule fois.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { toCsv, parseCsv } = require("../lib/csv");
const { PUPITRES } = require("../lib/pupitres");
const { listMembers, insertMember } = require("./members");

const DUES = { payee: "Payée", partielle: "Partielle", non_payee: "Non payée" };
const MAX_ROWS = 500;

// [en-tête, champ de la fiche] ; l'export ajoute statut et cotisation, ignorés à l'import
const FIELDS = [
  ["Prénom", "firstName"],
  ["Nom", "lastName"],
  ["Surnom", "nickname"],
  ["E-mail", "email"],
  ["Téléphone", "phone"],
  ["E-mail de contact", "contactEmail"],
  ["Adresse", "address"],
  ["Date de naissance", "birthDate"],
  ["Année d'arrivée", "joinedYear"],
  ["Pupitre", "homePupitre"],
  ["Taille haut", "costumeTopSize"],
  ["Taille bas", "costumeBottomSize"],
  ["Coupe de costume", "costumeCut"],
];

const pupitreLabel = (key) => PUPITRES.find((p) => p.key === key)?.label || "";
const frenchDate = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

/** Adhérents (actifs, ou tous) au format CSV. */
const exportMembers = async (status) => {
  const members = await listMembers(status);
  const cell = (m, key) => {
    if (key === "birthDate") return frenchDate(m.birthDate);
    if (key === "homePupitre") return pupitreLabel(m.homePupitre || m.pupitre);
    return m[key];
  };
  return toCsv([
    [...FIELDS.map(([header]) => header), "Statut", "Cotisation"],
    ...members.map((m) => [
      ...FIELDS.map(([, key]) => cell(m, key)),
      m.status === "actif" ? "Actif" : "Ancien",
      m.membership ? DUES[m.membership.duesStatus] : "",
    ]),
  ]);
};

const normalize = (text) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const HEADERS = new Map(FIELDS.map(([header, key]) => [normalize(header), key]));

// Valeur lue dans le tableur -> valeur de la fiche (dates JJ/MM/AAAA, pupitre en clair, tailles en majuscules)
const readCell = (key, raw) => {
  const value = raw.trim();
  if (!value) return null;
  if (key === "birthDate") {
    const fr = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return fr ? `${fr[3]}-${fr[2].padStart(2, "0")}-${fr[1].padStart(2, "0")}` : value;
  }
  if (key === "joinedYear") return Number(value);
  if (key === "homePupitre") return PUPITRES.find((p) => [p.key, normalize(p.label)].includes(normalize(value)))?.key || value;
  if (key === "costumeCut") return { f: "femme", femme: "femme", h: "homme", homme: "homme" }[normalize(value)] || value;
  if (key.startsWith("costume")) return value.toUpperCase();
  return value;
};

/**
 * Lit le CSV et classe chaque ligne : à créer, ignorée (déjà membre) ou en erreur. `validate` vérifie une fiche
 * (schéma de l'API) et lève une erreur 400 si elle est invalide.
 */
const previewImport = async (text, validate) => {
  const [head = [], ...lines] = parseCsv(text);
  const keys = head.map((h) => HEADERS.get(normalize(h)) || null);
  if (!keys.includes("firstName") || !keys.includes("lastName")) {
    throw new HttpError(400, "Le fichier doit avoir au moins les colonnes « Prénom » et « Nom »");
  }
  if (lines.length > MAX_ROWS) throw new HttpError(400, `${MAX_ROWS} lignes au plus par import`);
  const { rows: existing } = await pool.query(
    "SELECT lower(email) AS email, lower(first_name || ' ' || last_name) AS name FROM users WHERE status <> 'supprime'",
  );
  const emails = new Set(existing.map((u) => u.email).filter(Boolean));
  const names = new Set(existing.map((u) => u.name));
  return lines.map((cells, i) => {
    const data = Object.fromEntries(keys.map((k, c) => k && [k, readCell(k, cells[c] || "")]).filter(Boolean));
    const row = { line: i + 2, firstName: data.firstName || "", lastName: data.lastName || "", email: data.email || null };
    try {
      const member = validate(data);
      const email = member.email?.toLowerCase();
      const name = `${member.firstName} ${member.lastName}`.toLowerCase();
      if ((email && emails.has(email)) || names.has(name)) return { ...row, action: "ignore", reason: "Déjà membre" };
      if (email) emails.add(email);
      names.add(name);
      return { ...row, action: "create", member };
    } catch (err) {
      return { ...row, action: "error", reason: err.message };
    }
  });
};

/** Vérifie le CSV et, avec `apply`, crée d'un bloc les nouveaux adhérents (rien si une ligne est en erreur). */
const importMembers = async (text, { apply, validate }, actor) => {
  const rows = await previewImport(text, validate);
  const summary = { rows: rows.map(({ member, ...r }) => r), created: 0 };
  if (!apply) return summary;
  if (rows.some((r) => r.action === "error")) throw new HttpError(400, "Corrigez les lignes en erreur avant d'importer");
  await withTransaction(async (db) => {
    for (const r of rows.filter((x) => x.action === "create")) await insertMember(db, r.member, actor);
  });
  return { ...summary, created: rows.filter((r) => r.action === "create").length };
};

module.exports = { exportMembers, importMembers };
