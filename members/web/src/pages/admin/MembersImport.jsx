import { useState } from "react";
import { adminApi } from "../../lib/api";

const ACTIONS = { create: "À créer", ignore: "Ignorée", error: "Erreur" };

// Texte du fichier : UTF-8, sinon Windows-1252 (CSV enregistré par Excel en français)
const readText = async (file) => {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
};

/**
 * Import CSV des adhérents (bureau et admin du site) : on choisit le fichier, on vérifie l'aperçu ligne par
 * ligne, puis on importe. Les nouveaux rejoignent la saison en cours, sans invitation (à envoyer ensuite).
 */
export const MembersImport = ({ onClose, onImported }) => {
  const [text, setText] = useState(null);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async (action) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };
  const choose = (file) =>
    run(async () => {
      const content = await readText(file);
      setText(content);
      setRows((await adminApi.importCsv(content, false)).rows);
    });
  const apply = () =>
    run(async () => {
      const { created } = await adminApi.importCsv(text, true);
      onImported(created);
    });

  const count = (action) => rows?.filter((r) => r.action === action).length || 0;
  return (
    <div className="card">
      <h2>Importer des adhérents</h2>
      <p className="muted small">
        Fichier CSV (séparateur « ; » ou « , ») avec au moins les colonnes <strong>Prénom</strong> et <strong>Nom</strong> ;
        facultatives : Surnom, E-mail, Téléphone, E-mail de contact, Adresse, Date de naissance (JJ/MM/AAAA), Année d'arrivée,
        Pupitre, Taille haut, Taille bas. L'export a ce format : partez-en comme modèle.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="Fichier CSV"
        onChange={(e) => e.target.files[0] && choose(e.target.files[0])}
      />
      {rows && (
        <>
          <p className="small">
            <strong>{count("create")}</strong> à créer · {count("ignore")} déjà membre(s) · {count("error")} en erreur
          </p>
          <ul className="import-rows">
            {rows.map((r) => (
              <li key={r.line} className={`import-${r.action}`}>
                <span className="muted small">L{r.line}</span> {r.firstName} {r.lastName}
                {r.email && <span className="muted small"> · {r.email}</span>}
                <span className="small">
                  {" "}
                  — {ACTIONS[r.action]}
                  {r.reason && ` : ${r.reason}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={onClose}>
          Fermer
        </button>
        <button
          type="button"
          className="btn btn-primary btn-small"
          disabled={busy || !count("create") || count("error") > 0}
          onClick={apply}
        >
          Importer {count("create") || ""} membre(s)
        </button>
      </div>
    </div>
  );
};
