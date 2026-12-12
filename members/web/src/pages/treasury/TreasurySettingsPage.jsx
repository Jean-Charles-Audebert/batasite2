import { useEffect, useState } from "react";
import { treasuryApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminBack } from "../admin/AdminBack";
import { AccountSettings } from "./AccountSettings";
import { VehicleSettings } from "./VehicleSettings";
import { TreasuryNav } from "./TreasuryNav";

const KIND_SHORT = { recette: "Recette", depense: "Dépense", les_deux: "Recette ou dépense" };

// Une catégorie ou un mode de paiement : renommer, archiver ou réactiver (Trésorerie)
const ReferenceRow = ({ item, detail, canManage, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(item.label);
  const save = async (e) => {
    e.preventDefault();
    if (await onSave(item.id, { label })) setEditing(false);
  };
  if (editing) {
    return (
      <li>
        <form className="inline-field" onSubmit={save}>
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} aria-label="Libellé" autoFocus />
          <button type="submit" className="btn btn-primary btn-small">
            OK
          </button>
        </form>
      </li>
    );
  }
  return (
    <li className={`reference-row ${item.archived ? "is-archived" : ""}`}>
      <span>
        {item.label} {detail && <span className="muted small">{detail}</span>}
        {item.archived && <span className="muted small"> · archivée</span>}
      </span>
      {canManage && (
        <span className="row-actions">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>
            Renommer
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => onSave(item.id, { archived: !item.archived })}>
            {item.archived ? "Réactiver" : "Archiver"}
          </button>
        </span>
      )}
    </li>
  );
};

// Ajout d'une catégorie (avec son type) ou d'un mode de paiement
const AddForm = ({ withKind, kinds, onAdd }) => {
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState("depense");
  const submit = async (e) => {
    e.preventDefault();
    if (await onAdd(withKind ? { label, kind } : { label })) setLabel("");
  };
  return (
    <form className="inline-field" onSubmit={submit}>
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Nouveau…"
        maxLength={80}
        required
        aria-label="Nouveau libellé"
      />
      {withKind && (
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type">
          {kinds.map((k) => (
            <option key={k.key} value={k.key}>
              {k.label}
            </option>
          ))}
        </select>
      )}
      <button type="submit" className="btn btn-secondary btn-small">
        Ajouter
      </button>
    </form>
  );
};

/**
 * Réglages de la trésorerie : catégories rangées par commission, modes de paiement, exercice comptable.
 */
export const TreasurySettingsPage = () => {
  const { can } = useSession();
  const canManage = can("treasury.manage");
  const [ref, setRef] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    treasuryApi
      .references()
      .then(setRef)
      .catch((err) => setError(err.message));
  }, []);

  // Enregistre puis remplace le référentiel ; retourne true si tout s'est bien passé
  const run = async (action) => {
    setError(null);
    try {
      setRef(await action());
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  if (!ref)
    return (
      <p className="muted" role="status">
        {error || "Chargement…"}
      </p>
    );
  const groups = [{ id: null, label: "Générales" }, ...ref.commissions];
  // Bornes de l'exercice, par exemple « du 1er octobre au 30 septembre »
  const monthName = (m) => new Date(2000, m - 1, 1).toLocaleDateString("fr-FR", { month: "long" });
  const start = ref.fiscalYear.startMonth;
  const endMonth = start === 1 ? 12 : start - 1;
  const lastDay = new Date(2001, endMonth, 0).getDate();

  return (
    <section className="admin">
      <AdminBack />
      <h1>Trésorerie</h1>
      <TreasuryNav />
      <p className="muted small">
        Exercice en cours : {ref.fiscalYear.current}, du 1er {monthName(start)} au {lastDay} {monthName(endMonth)}.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <AccountSettings accounts={ref.accounts} canManage={canManage} run={run} />

      <div className="card">
        <h2>Catégories</h2>
        {groups.map((g) => {
          const list = ref.categories.filter((c) => c.commissionId === g.id);
          if (!list.length && !canManage) return null;
          return (
            <div key={g.id ?? "general"} className="reference-group">
              <h3>{g.label}</h3>
              <ul className="reference-list">
                {list.map((c) => (
                  <ReferenceRow
                    key={c.id}
                    item={c}
                    detail={KIND_SHORT[c.kind]}
                    canManage={canManage}
                    onSave={(id, data) => run(() => treasuryApi.saveCategory(id, data))}
                  />
                ))}
              </ul>
              {canManage && (
                <AddForm
                  withKind
                  kinds={ref.kinds}
                  onAdd={(data) => run(() => treasuryApi.saveCategory(null, { ...data, commissionId: g.id }))}
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="card">
        <h2>Modes de paiement</h2>
        <ul className="reference-list">
          {ref.paymentMethods.map((m) => (
            <ReferenceRow
              key={m.id}
              item={m}
              canManage={canManage}
              onSave={(id, data) => run(() => treasuryApi.saveMethod(id, data))}
            />
          ))}
        </ul>
        {canManage && <AddForm onAdd={(data) => run(() => treasuryApi.saveMethod(null, data))} />}
      </div>

      <VehicleSettings vehicles={ref.vehicleTypes} canManage={canManage} run={run} />
    </section>
  );
};
