/**
 * Préparation de l'import des vrais membres (mise en production de l'appli membres).
 *
 * Lit, SUR CE POSTE UNIQUEMENT :
 *  - le fichier Excel des adhérents de la saison (feuille des adhérents en cours) ;
 *  - members/api/data/instruments.json et players.json (export Firebase, facultatif pour les joueurs).
 * Écrit dans members/api/data/ (dossier ignoré par git, jamais versionné) :
 *  - members-import.json : données prêtes pour l'import côté serveur ;
 *  - import-rapport.txt  : points à vérifier, avec les noms concernés (à relire, ne pas diffuser) ;
 *  - transfert-vps.txt   : commandes à coller dans le terminal SSH du VPS pour y déposer les fichiers
 *                          (compressés, sans passer par un service tiers).
 *
 * La console n'affiche que des totaux : aucune donnée personnelle.
 *
 * Utilisation (depuis ce dossier) :
 *   npm install
 *   npm run prepare-import -- "C:/chemin/ADHERENTS BATALA LR 2026-2027.xlsx" [--saison 2026-2027] [--feuille "nom"]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import zlib from "node:zlib";
import ExcelJS from "exceljs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, "../../members/api/data");

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const xlsxFile = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
if (!xlsxFile) {
  console.error('Usage : npm run prepare-import -- "chemin/vers/ADHERENTS.xlsx" [--saison 2026-2027] [--feuille "nom"]');
  process.exit(1);
}
const seasonLabel = option("--saison") || "2026-2027";
if (!/^\d{4}-\d{4}$/.test(seasonLabel)) throw new Error("Saison attendue au format 2026-2027");

// ------------------------------------------------------------------ Outils
const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Valeur texte d'une cellule ExcelJS (texte enrichi, lien, formule…)
const cellValue = (v) => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((t) => t.text).join("");
    if (v.text !== undefined) return typeof v.text === "object" ? cellValue(v.text) : v.text;
    if (v.result !== undefined) return cellValue(v.result);
    return null;
  }
  return v;
};
const text = (v) => {
  const value = cellValue(v);
  if (value === null || value instanceof Date) return value === null ? null : value;
  const s = String(value).replace(/\s+/g, " ").trim();
  return s || null;
};
const isoDate = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

// Date de naissance : date Excel ou texte jj/mm/aa(aa)
const parseBirthDate = (v) => {
  const value = text(v);
  if (!value) return null;
  if (value instanceof Date) return isoDate(value);
  const m = String(value).match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})/);
  if (!m) return undefined;
  let year = Number(m[3]);
  if (year < 100) year += year > new Date().getFullYear() % 100 ? 1900 : 2000;
  const d = new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[1])));
  if (d.getUTCDate() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1) return undefined;
  return isoDate(d);
};

// Année d'arrivée : « 2019/20 », « sept 2019 » ou date
const parseJoinedYear = (v) => {
  const value = text(v);
  if (!value) return null;
  if (value instanceof Date) return value.getUTCFullYear();
  const m = String(value).match(/(19|20)\d{2}/);
  return m ? Number(m[0]) : undefined;
};

// Téléphone : 06 12 34 56 78
const formatPhone = (v) => {
  const value = text(v);
  if (!value) return null;
  let digits = String(value).replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("33")) digits = `0${digits.slice(2)}`;
  if (digits.length === 9) digits = `0${digits}`;
  return digits.length === 10 ? digits.replace(/(\d{2})(?=\d)/g, "$1 ") : String(value);
};

const PUPITRE_COLUMNS = [
  ["b1", "basse1"],
  ["b2", "basse2"],
  ["2b", "dobra"],
  ["rep", "repinique"],
  ["cc", "caixa"],
];
const PREFIXES = [
  ["B1", "basse1"],
  ["B2", "basse2"],
  ["2B", "dobra"],
  ["CC", "caixa"],
  ["R", "repinique"],
];
const pupitreOfCode = (code) => PREFIXES.find(([p]) => code.toUpperCase().startsWith(p))?.[1] || null;

// Colonne « Co-prez » : nom de la commission dont le membre est élu
const COMMISSIONS = [
  ["instru", "instru"],
  ["treso", "tresorerie"],
  ["secr", "secretariat"],
  ["tour", "tour"],
  ["even", "evenement"],
  ["costum", "costume"],
  ["com", "communication"],
];
const commissionOf = (label) => {
  const n = norm(label);
  if (!n) return null;
  return COMMISSIONS.find(([prefix]) => n.startsWith(prefix))?.[1] || undefined;
};

// ------------------------------------------------------------------ Lecture du fichier Excel
const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(xlsxFile);

const findHeader = (ws) => {
  for (let r = 1; r <= Math.min(ws.rowCount, 10); r++) {
    const cells = {};
    ws.getRow(r).eachCell((cell, col) => {
      const n = norm(text(cell.value));
      if (n) cells[n] = col;
    });
    if (cells.prenom && cells.nom) return { row: r, cols: cells };
  }
  return null;
};

const sheetName = option("--feuille");
const ws = sheetName ? workbook.getWorksheet(sheetName) : workbook.worksheets.find((w) => findHeader(w));
if (!ws) throw new Error(sheetName ? `Feuille « ${sheetName} » introuvable` : "Aucune feuille avec les colonnes Prénom et NOM");
const header = findHeader(ws);
if (!header) throw new Error(`Colonnes Prénom et NOM introuvables dans la feuille « ${ws.name} »`);
const col = (...names) => names.map((n) => header.cols[n]).find(Boolean);
const COLS = {
  meneur: col("meneur"),
  coprez: col("co prez", "coprez", "bureau"),
  arrival: col("arrivee batala", "arrivee"),
  firstName: col("prenom"),
  lastName: col("nom"),
  birth: col("date naissance", "date de naissance"),
  address: col("adresse"),
  phone: col("n tel", "tel", "telephone"),
  email: col("mail", "e mail", "email"),
  pupitres: PUPITRE_COLUMNS.map(([name, key]) => [header.cols[name], key]).filter(([c]) => c),
};
const missing = Object.entries(COLS).filter(([, c]) => !c || (Array.isArray(c) && !c.length)).map(([k]) => k);
if (missing.length) throw new Error(`Colonnes introuvables : ${missing.join(", ")}`);

const report = [];
const note = (section, line) => report.push({ section, line });
const filled = (v) => text(v) !== null;

const members = [];
ws.eachRow((row, r) => {
  if (r <= header.row) return;
  const get = (c) => row.getCell(c).value;
  const firstName = text(get(COLS.firstName));
  const lastName = text(get(COLS.lastName));
  if (!firstName && !lastName) return;
  const who = `ligne ${r} : ${firstName || "?"} ${lastName || "?"}`;
  if (!firstName || !lastName) {
    note("Lignes ignorées (prénom ou nom manquant)", who);
    return;
  }

  const birthDate = parseBirthDate(get(COLS.birth));
  if (birthDate === undefined) note("Date de naissance illisible (laissée vide)", who);
  else if (birthDate) {
    const age = new Date().getFullYear() - Number(birthDate.slice(0, 4));
    if (age < 12 || age > 90) note("Date de naissance improbable (importée telle quelle, à corriger)", `${who} : ${birthDate}`);
  }
  const joinedYear = parseJoinedYear(get(COLS.arrival));
  if (joinedYear === undefined) note("Année d'arrivée illisible (laissée vide)", who);

  const email = text(get(COLS.email))?.toLowerCase() || null;
  if (!email) note("Sans e-mail (pas d'invitation possible)", who);
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) note("E-mail invalide (laissé vide)", who);

  const pupitres = COLS.pupitres.filter(([c]) => filled(get(c))).map(([, key]) => key);
  if (pupitres.length > 1) note("Plusieurs pupitres cochés (le premier sert de rattachement)", `${who} : ${pupitres.join(", ")}`);
  if (!pupitres.length) note("Aucun pupitre coché", who);

  const roles = [];
  if (filled(get(COLS.meneur))) roles.push("meneur");
  const commissionLabel = text(get(COLS.coprez));
  const commission = commissionOf(commissionLabel);
  if (commission === undefined) note("Commission non reconnue (ignorée)", `${who} : ${commissionLabel}`);
  if (commission) roles.push("bureau");

  members.push({
    row: r,
    firstName,
    lastName: lastName.toUpperCase(),
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    contactEmail: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    phone: formatPhone(get(COLS.phone)),
    address: text(get(COLS.address)),
    birthDate: birthDate || null,
    joinedYear: joinedYear || null,
    homePupitre: pupitres[0] || null,
    roles,
    commission: commission || null,
    nickname: null,
    instrumentCodes: [],
  });
});

// E-mails en double : l'adresse de connexion doit être unique
const seen = new Map();
for (const m of members) {
  if (!m.email) continue;
  if (seen.has(m.email)) {
    note("E-mail en double (connexion laissée vide pour le second)", `ligne ${m.row} : ${m.firstName} ${m.lastName} (même adresse que ligne ${seen.get(m.email)})`);
    m.email = null;
  } else seen.set(m.email, m.row);
}

// Une commission n'a qu'un élu
const elected = new Map();
for (const m of members.filter((x) => x.commission)) {
  if (elected.has(m.commission)) {
    note("Deux élus pour la même commission (le second est suppléant)", `ligne ${m.row} : ${m.firstName} ${m.lastName} (${m.commission})`);
    m.commissionLevel = "suppleant";
  } else {
    elected.set(m.commission, m.row);
    m.commissionLevel = "elu";
  }
}

// ------------------------------------------------------------------ Joueurs Firebase : instruments et surnoms
const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null);
const instrumentsData = readJson(path.join(dataDir, "instruments.json"));
const playersData = readJson(path.join(dataDir, "players.json"));
const knownCodes = new Set((instrumentsData?.instruments || []).map((i) => i.code));

let matchedPlayers = 0;
let assignedInstruments = 0;
if (playersData) {
  const byFull = new Map();
  const byLast = new Map();
  for (const m of members) {
    byFull.set(`${norm(m.firstName)}|${norm(m.lastName)}`, m);
    const key = norm(m.lastName);
    byLast.set(key, byLast.has(key) ? null : m);
  }
  const taken = new Set();
  for (const p of playersData.players) {
    const who = `${p.firstName} ${p.lastName}${p.nickname ? ` (${p.nickname})` : ""}${p.instrumentCode ? ` · ${p.instrumentCode}` : ""}`;
    let m = byFull.get(`${norm(p.firstName)}|${norm(p.lastName)}`);
    // Repli : nom unique et prénom qui commence pareil (« Jean-Mi » / « Jean-Michel »)
    if (!m) {
      const candidate = byLast.get(norm(p.lastName));
      const a = norm(p.firstName);
      const b = candidate ? norm(candidate.firstName) : "";
      if (candidate && a && (a.startsWith(b) || b.startsWith(a))) {
        m = candidate;
        note("Joueurs rapprochés par le nom seul (à vérifier)", `${who} → ligne ${m.row} : ${m.firstName} ${m.lastName}`);
      }
    }
    if (!m) {
      if (p.instrumentCode) note("Joueurs Firebase non retrouvés dans le fichier (instrument NON attribué)", who);
      continue;
    }
    matchedPlayers++;
    if (p.nickname && !m.nickname) m.nickname = p.nickname;
    if (!p.instrumentCode) continue;
    if (knownCodes.size && !knownCodes.has(p.instrumentCode)) {
      note("Instrument inconnu du parc (non attribué)", who);
      continue;
    }
    if (taken.has(p.instrumentCode)) {
      note("Instrument tenu par deux joueurs (non attribué au second)", who);
      continue;
    }
    taken.add(p.instrumentCode);
    m.instrumentCodes.push(p.instrumentCode);
    assignedInstruments++;
  }
  // Instrument principal : celui du pupitre de rattachement s'il y en a un, sinon le premier
  for (const m of members) {
    if (!m.instrumentCodes.length) continue;
    const primary = m.instrumentCodes.find((c) => pupitreOfCode(c) === m.homePupitre) || m.instrumentCodes[0];
    m.instrumentCodes = [primary, ...m.instrumentCodes.filter((c) => c !== primary)];
    if (m.homePupitre && pupitreOfCode(primary) !== m.homePupitre) {
      note("Pupitre de l'instrument différent du pupitre coché (l'instrument l'emporte)", `ligne ${m.row} : ${m.firstName} ${m.lastName} : ${primary} / ${m.homePupitre}`);
    }
  }
}

// ------------------------------------------------------------------ Écriture
const startYear = Number(seasonLabel.slice(0, 4));
// Saison : du dernier lundi de septembre au dimanche précédant le suivant
const lastMondayOfSeptember = (year) => {
  const d = new Date(Date.UTC(year, 8, 30));
  d.setUTCDate(30 - ((d.getUTCDay() + 6) % 7));
  return d;
};
const start = lastMondayOfSeptember(startYear);
const end = lastMondayOfSeptember(startYear + 1);
end.setUTCDate(end.getUTCDate() - 1);

fs.mkdirSync(dataDir, { recursive: true });
const output = {
  preparedAt: new Date().toISOString(),
  source: path.basename(xlsxFile),
  sheet: ws.name,
  season: { label: seasonLabel, startDate: isoDate(start), endDate: isoDate(end) },
  duesStatus: "payee",
  members: members.map(({ row, ...m }) => ({ ...m, commissionLevel: m.commissionLevel || null })),
};
fs.writeFileSync(path.join(dataDir, "members-import.json"), JSON.stringify(output, null, 2));

const sections = [...new Set(report.map((r) => r.section))];
const reportText = [
  `Rapport de préparation de l'import · ${new Date().toLocaleString("fr-FR")}`,
  `Source : ${path.basename(xlsxFile)}, feuille « ${ws.name} »`,
  "Document personnel : ne pas diffuser.",
  "",
  ...sections.flatMap((s) => [`## ${s}`, ...report.filter((r) => r.section === s).map((r) => `  - ${r.line}`), ""]),
].join("\n");
fs.writeFileSync(path.join(dataDir, "import-rapport.txt"), reportText);

// Fins de ligne Unix : le texte est collé dans un terminal Linux
const EOL = String.fromCharCode(10);
// Commandes de transfert : fichier compressé, encodé en base64 (lignes courtes), vérifié par empreinte
const transferBlock = (name) => {
  const raw = fs.readFileSync(path.join(dataDir, name));
  const b64 = zlib.gzipSync(raw, { level: 9 }).toString("base64").match(/.{1,76}/g);
  const hash = crypto.createHash("sha256").update(raw).digest("hex");
  return [
    `# ${name}`,
    `docker exec -i members_api sh -c 'base64 -d | gunzip > /app/data/${name}' <<'FIN'`,
    ...b64,
    "FIN",
    `docker exec members_api sha256sum /app/data/${name} | grep -q ${hash} && echo "OK ${name}" || echo "ERREUR ${name}"`,
    "",
  ].join(EOL);
};
const transferFiles = ["members-import.json", ...(instrumentsData ? ["instruments.json"] : [])];
fs.writeFileSync(
  path.join(dataDir, "transfert-vps.txt"),
  [
    "# À coller dans le terminal SSH du VPS, une fois le conteneur members_api démarré.",
    "# Document personnel : ne pas diffuser, supprimer après l'import.",
    "",
    ...transferFiles.map(transferBlock),
  ].join(EOL)
);

const count = (f) => members.filter(f).length;
console.log(`✓ Feuille « ${ws.name} » : ${members.length} membres préparés pour la saison ${seasonLabel}`);
console.log(`  avec e-mail de connexion : ${count((m) => m.email)} · pupitre coché : ${count((m) => m.homePupitre)}`);
console.log(`  meneurs : ${count((m) => m.roles.includes("meneur"))} · élus de commission : ${count((m) => m.commissionLevel === "elu")}`);
if (playersData) {
  console.log(`  joueurs Firebase rapprochés : ${matchedPlayers}/${playersData.players.length} · instruments attribués : ${assignedInstruments} · surnoms repris : ${count((m) => m.nickname)}`);
} else {
  console.log("  (pas de players.json : aucun instrument attribué, lancez l'export Firebase avec --joueurs pour les reprendre)");
}
if (!instrumentsData) console.log("  ⚠ instruments.json absent : le parc devra être exporté avant l'import");
console.log(`\nPoints à vérifier : ${report.length} (détail dans members/api/data/import-rapport.txt)`);
for (const s of sections) console.log(`  - ${s} : ${report.filter((r) => r.section === s).length}`);
