/**
 * Export du parc d'instruments depuis l'ancienne appli Firebase « instrus ».
 *
 * Par défaut, n'extrait QUE les caractéristiques des instruments (code, pupitre, lumière, sticker, observation).
 *
 * Avec --joueurs (mise en production) : extrait aussi les joueurs (prénom, nom, surnom, instrument tenu)
 * vers members/api/data/players.json, pour reprendre les attributions réelles. Aucune autre donnée.
 *
 * Utilisation (depuis ce dossier) :
 *   npm install
 *   npm run export -- ../../../instrus/.env [--joueurs]
 * Identifiants Firebase demandés dans le terminal (le mot de passe n'est pas affiché).
 * Résultats dans members/api/data/ (dossier ignoré par git, jamais versionné).
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, getDocs, getFirestore } from "firebase/firestore";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const withPlayers = args.includes("--joueurs");
const envFile = args.find((a) => !a.startsWith("--")) || path.resolve(here, "../../../instrus/.env");
const outFile = path.resolve(here, "../../members/api/data/instruments.json");
const playersFile = path.resolve(here, "../../members/api/data/players.json");

// Configuration Firebase lue dans le .env de l'appli instrus (variables VITE_FB_*)
const env = Object.fromEntries(
  fs
    .readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .filter((l) => /^VITE_FB_[A-Z]+=/.test(l))
    .map((l) => {
      const [k, ...v] = l.split("=");
      return [k, v.join("=").trim().replace(/^["']|["']$/g, "")];
    })
);
const firebaseConfig = {
  apiKey: env.VITE_FB_APIKEY,
  authDomain: env.VITE_FB_AUTHDOMAIN,
  projectId: env.VITE_FB_PROJECTID,
  storageBucket: env.VITE_FB_STORAGEBUCKET,
  messagingSenderId: env.VITE_FB_MESSAGINGSENDERID,
  appId: env.VITE_FB_APPID,
};

const ask = (question, hidden = false) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => rl.output.write(s.includes(question) ? s : "");
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
  });

const PUPITRES = { "Basse 1": "basse1", "Basse 2": "basse2", Dobra: "dobra", Caixa: "caixa", Repinique: "repinique", Répinique: "repinique" };

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const email = await ask("E-mail Firebase : ");
const password = await ask("Mot de passe : ", true);
await signInWithEmailAndPassword(auth, email, password);

const db = getFirestore(app);
const snapshot = await getDocs(collection(db, "instruments"));
const instruments = [];
const skipped = [];
const codeById = new Map();
for (const doc of snapshot.docs) {
  if (doc.data().code) codeById.set(doc.id, String(doc.data().code).trim());
  const d = doc.data();
  const pupitre = PUPITRES[d.pupitre];
  if (!d.code || !pupitre) {
    skipped.push(d.code || doc.id);
    continue;
  }
  instruments.push({
    code: String(d.code).trim(),
    pupitre,
    isPersonal: /perso/i.test(d.code),
    hasLight: Boolean(d.hasLight),
    hasSticker: Boolean(d.isSticked),
    observation: d.observation ? String(d.observation).trim() : null,
  });
}

// Joueurs : uniquement prénom, nom, surnom et instrument tenu
let players = [];
if (withPlayers) {
  const playerDocs = await getDocs(collection(db, "players"));
  const idOf = (ref) => (typeof ref === "string" ? ref : ref?.id);
  players = playerDocs.docs.map((doc) => {
    const p = doc.data();
    return {
      firstName: String(p.firstname || "").trim(),
      lastName: String(p.lastname || "").trim(),
      nickname: p.nickname ? String(p.nickname).trim() : null,
      instrumentCode: codeById.get(idOf(p.instrumentId)) || null,
    };
  });
}
await signOut(auth);

instruments.sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }));
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ exportedAt: new Date().toISOString(), instruments }, null, 2));

const byPupitre = instruments.reduce((acc, i) => ({ ...acc, [i.pupitre]: (acc[i.pupitre] || 0) + 1 }), {});
console.log(`\n✓ ${instruments.length} instruments exportés vers ${path.relative(process.cwd(), outFile)}`);
console.log("  par pupitre :", byPupitre);
if (skipped.length) console.log(`  ignorés (code ou pupitre manquant) : ${skipped.join(", ")}`);
if (withPlayers) {
  fs.writeFileSync(playersFile, JSON.stringify({ exportedAt: new Date().toISOString(), players }, null, 2));
  const held = players.filter((p) => p.instrumentCode).length;
  console.log(`✓ ${players.length} joueurs exportés vers ${path.relative(process.cwd(), playersFile)} (${held} avec un instrument)`);
}
console.log("\n⚠ Relisez les observations du fichier : retirez-y tout nom de personne avant de l'importer.");
process.exit(0);
