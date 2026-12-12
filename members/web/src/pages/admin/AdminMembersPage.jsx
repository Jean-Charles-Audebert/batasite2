import { useEffect, useMemo, useState } from "react";
import { FileLink } from "../../components/FileLink";
import { Link } from "react-router";
import { adminApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { Avatar, MemberBadges } from "../../components/Identity";
import { AdminBack } from "./AdminBack";
import { MembersImport } from "./MembersImport";
import { ACCOUNT_LABELS, DUES_LABELS } from "./labels";

const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Gestion : liste complète des membres (bureau, meneurs, trésorerie).
 */
export const AdminMembersPage = () => {
  const { can } = useSession();
  const [status, setStatus] = useState("actif");
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");
  const [dues, setDues] = useState("tous");
  const [deposit, setDeposit] = useState("tous");
  const [account, setAccount] = useState("tous");
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState(null);
  const [inviting, setInviting] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminApi
      .members(status)
      .then((d) => !cancelled && setResult({ ...d, status }))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [status, reload]);

  const data = result?.status === status ? result : null;

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = normalize(query.trim());
    return data.members.filter((m) => {
      if (q && !normalize(`${m.displayName} ${m.firstName} ${m.lastName} ${m.email || ""}`).includes(q)) return false;
      if (dues !== "tous" && (m.membership?.duesStatus || "non_payee") !== dues) return false;
      if (deposit !== "tous" && Boolean(m.membership?.depositGiven) !== (deposit === "oui")) return false;
      if (account !== "tous" && m.account !== account) return false;
      return true;
    });
  }, [data, query, dues, deposit, account]);

  const totals = useMemo(() => {
    if (!data) return null;
    const list = data.members;
    return {
      paid: list.filter((m) => m.membership?.duesStatus === "payee").length,
      partial: list.filter((m) => m.membership?.duesStatus === "partielle").length,
      unpaid: list.filter((m) => (m.membership?.duesStatus || "non_payee") === "non_payee").length,
      deposits: list.filter((m) => m.membership?.depositGiven).length,
      toInvite: list.filter((m) => m.account === "a_inviter").length,
    };
  }, [data]);

  const inviteAll = async () => {
    if (!window.confirm(`Envoyer une invitation par e-mail aux ${totals.toInvite} membre(s) « à inviter » ? Chacun recevra un lien pour choisir son mot de passe, valable 7 jours.`)) return;
    setInviting(true);
    setNotice(null);
    try {
      const r = await adminApi.inviteAll();
      setNotice({ type: "success", text: `${r.invited} invitation(s) envoyée(s).` });
      setReload((n) => n + 1);
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setInviting(false);
    }
  };

  return (
    <section className="admin">
      <AdminBack />
      <div className="page-head">
        <h1>Membres</h1>
        {can("members.manage") && (
          <Link to="/gestion/membres/nouveau" className="btn btn-primary">
            + Nouveau membre
          </Link>
        )}
      </div>

      {error && <p className="form-error">{error}</p>}
      {notice && (
        <p className={`notice ${notice.type}`} role="status">
          {notice.text}
        </p>
      )}
      {can("members.manage") &&
        (importing ? (
          <MembersImport
            onClose={() => setImporting(false)}
            onImported={(created) => {
              setImporting(false);
              setNotice({ type: "success", text: `${created} membre(s) importé(s), à inviter.` });
              setReload((n) => n + 1);
            }}
          />
        ) : (
          <div className="form-actions start">
            <button type="button" className="btn btn-secondary btn-small" onClick={() => setImporting(true)}>
              Importer (CSV)
            </button>
            <FileLink className="btn btn-ghost btn-small" href={adminApi.exportUrl(status === "ancien" ? "tous" : status)} download>
              Exporter (CSV)
            </FileLink>
          </div>
        ))}
      {can("members.manage") && status === "actif" && totals?.toInvite > 0 && (
        <div className="card invite-banner">
          <p>
            <strong>{totals.toInvite}</strong> membre(s) n'ont pas encore reçu d'invitation pour accéder à l'application.
          </p>
          <button type="button" className="btn btn-secondary" disabled={inviting} onClick={inviteAll}>
            Inviter les {totals.toInvite} membre(s)
          </button>
        </div>
      )}
      {totals && status === "actif" && (
        <ul className="summary summary-4">
          <li><div className="summary-card static"><strong>{totals.paid}</strong><span>cotisations payées</span></div></li>
          <li><div className="summary-card static"><strong>{totals.partial}</strong><span>partielles</span></div></li>
          <li><div className="summary-card static"><strong>{totals.unpaid}</strong><span>non payées</span></div></li>
          <li><div className="summary-card static"><strong>{totals.deposits}</strong><span>cautions données</span></div></li>
        </ul>
      )}

      <div className="filters">
        <input
          type="search"
          placeholder="Nom, surnom ou e-mail…"
          aria-label="Rechercher un membre"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="segmented" role="group" aria-label="Statut">
          {[
            ["actif", "Actifs"],
            ["ancien", "Anciens"],
            ["tous", "Tous"],
          ].map(([k, l]) => (
            <button key={k} type="button" className={status === k ? "active" : ""} aria-pressed={status === k} onClick={() => setStatus(k)}>
              {l}
            </button>
          ))}
        </div>
        <select aria-label="Cotisation" value={dues} onChange={(e) => setDues(e.target.value)} className="select-inline">
          <option value="tous">Cotisation : toutes</option>
          {Object.entries(DUES_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select aria-label="Caution" value={deposit} onChange={(e) => setDeposit(e.target.value)} className="select-inline">
          <option value="tous">Caution : toutes</option>
          <option value="oui">Caution donnée</option>
          <option value="non">Caution non donnée</option>
        </select>
        <select aria-label="Compte" value={account} onChange={(e) => setAccount(e.target.value)} className="select-inline">
          <option value="tous">Compte : tous</option>
          {Object.entries(ACCOUNT_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <span className="muted small">{filtered.length} membre(s)</span>
      </div>

      {!data && !error && <p className="muted" role="status">Chargement…</p>}
      <ul className="instrument-list">
        {filtered.map((m) => (
          <li key={m.id}>
            <Link to={`/gestion/membres/${m.id}`} className="admin-row">
              <Avatar member={m} size={40} />
              <span className="admin-main">
                <strong>
                  {m.lastName} {m.firstName}
                  {m.nickname && <span className="muted"> « {m.nickname} »</span>}
                </strong>
                <span className="muted small">
                  {m.instrumentCode || "sans instrument"} · {ACCOUNT_LABELS[m.account]}
                  {m.status !== "actif" ? " · ancien membre" : ""}
                </span>
                <MemberBadges member={m} compact />
              </span>
              {m.membership && (
                <span className="admin-side">
                  <span className={`status status-${m.membership.duesStatus}`}>{DUES_LABELS[m.membership.duesStatus]}</span>
                  <span className="small">{m.membership.depositGiven ? "Caution ✓" : "Sans caution"}</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
