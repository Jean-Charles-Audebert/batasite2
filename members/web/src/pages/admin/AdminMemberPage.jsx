import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { adminApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { Avatar, MemberBadges } from "../../components/Identity";
import { ACCOUNT_LABELS, DUES_LABELS } from "./labels";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const PUPITRE_LABELS = { basse1: "Basse 1", basse2: "Basse 2", dobra: "Dobra", caixa: "Caixa", repinique: "Répinique" };
const FIELDS = [
  { key: "firstName", label: "Prénom", required: true },
  { key: "lastName", label: "Nom", required: true },
  { key: "nickname", label: "Surnom" },
  { key: "email", label: "E-mail de connexion", type: "email" },
  { key: "phone", label: "Téléphone", type: "tel" },
  { key: "contactEmail", label: "E-mail de contact", type: "email" },
  { key: "address", label: "Adresse" },
  { key: "birthDate", label: "Date de naissance", type: "date" },
  { key: "joinedYear", label: "Année d'arrivée", type: "number" },
];

const emptyForm = () => Object.fromEntries([...FIELDS.map((f) => [f.key, ""]), ["costumeTopSize", ""], ["costumeBottomSize", ""], ["costumeCut", ""], ["homePupitre", ""]]);
const toForm = (m) => Object.fromEntries(Object.keys(emptyForm()).map((k) => [k, m[k] ?? ""]));

/**
 * Fiche d'administration d'un membre (ou création d'un nouveau membre).
 */
export const AdminMemberPage = () => {
  const { id } = useParams();
  const isNew = id === undefined;
  const navigate = useNavigate();
  const { member: me, can } = useSession();
  const canEdit = can("members.manage");
  const [member, setMember] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [invite, setInvite] = useState(true);
  const [org, setOrg] = useState(null);
  const [status, setStatus] = useState(null);
  // Démo : lien d'activation transmis par la page de création (lu une fois, effacé après affichage)
  const [demoLink, setDemoLink] = useState(() => {
    try {
      return window.sessionStorage.getItem("batala-demo-link");
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      window.sessionStorage.removeItem("batala-demo-link");
    } catch {
      // stockage indisponible
    }
  }, []);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isNew) {
      adminApi
        .member(id)
        .then((d) => {
          setMember(d.member);
          setForm(toForm(d.member));
        })
        .catch((err) => setStatus({ type: "error", text: err.message }));
    }
    if (can("roles.manage")) adminApi.organisation().then(setOrg).catch(() => {});
  }, [id, isNew, can]);

  if (!isNew && !member) {
    return status ? <p className="form-error">{status.text}</p> : <p className="muted" role="status">Chargement…</p>;
  }

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const run = async (action, successText) => {
    setBusy(true);
    setStatus(null);
    try {
      const result = await action();
      if (result?.member) {
        setMember(result.member);
        setForm(toForm(result.member));
      }
      if (result?.demoActivationLink) setDemoLink(result.demoActivationLink);
      if (successText) setStatus({ type: "success", text: typeof successText === "function" ? successText(result) : successText });
      return result;
    } catch (err) {
      setStatus({ type: "error", text: err.message });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const payload = () => ({
    ...form,
    joinedYear: form.joinedYear === "" ? null : Number(form.joinedYear),
    birthDate: form.birthDate || null,
  });

  const save = async (e) => {
    e.preventDefault();
    if (isNew) {
      const result = await run(() => adminApi.create({ ...payload(), invite: invite && Boolean(form.email) }));
      if (result) {
        if (result.demoActivationLink) window.sessionStorage.setItem("batala-demo-link", result.demoActivationLink);
        navigate(`/gestion/membres/${result.member.id}`, { replace: true });
      }
      return;
    }
    await run(() => adminApi.update(member.id, payload()), "Fiche enregistrée");
  };

  const m = member;
  const pendingDemoLink = demoLink;

  // Rôles et commissions du membre (gestion des rôles)
  const hasRole = (key) => m?.roles.some((r) => r.key === key);
  const levelIn = (key) => m?.commissions.find((c) => c.key === key)?.level || "";
  const refresh = () => adminApi.member(m.id).then((d) => setMember(d.member));

  return (
    <section className="admin-member">
      <Link to="/gestion/membres" className="back-link">
        ← Gestion
      </Link>

      {isNew ? (
        <h1>Nouveau membre</h1>
      ) : (
        <header className="profile-head">
          <Avatar member={m} size={96} />
          <h1>{m.displayName}</h1>
          <p className="muted">
            {m.firstName} {m.lastName} · {m.status === "actif" ? ACCOUNT_LABELS[m.account] : "Ancien membre"}
          </p>
          <MemberBadges member={m} />
          <Link to={`/membres/${m.id}`} className="small">
            Voir sa fiche
          </Link>
        </header>
      )}

      {status && (
        <p className={`notice ${status.type}`} role="status">
          {status.text}
        </p>
      )}
      {pendingDemoLink && (
        <p className="notice demo">
          Démo : aucun e-mail n'est envoyé. Lien d'activation du compte (à ouvrir dans une fenêtre de navigation privée) :{" "}
          <a href={pendingDemoLink}>{window.location.origin + pendingDemoLink}</a>
        </p>
      )}

      <form className="card" onSubmit={save}>
        <h2>Identité et coordonnées</h2>
        <fieldset disabled={!canEdit || busy} className="plain">
          <div className="grid-2">
            {FIELDS.map((f) => (
              <div key={f.key}>
                <label htmlFor={`am-${f.key}`}>{f.label}</label>
                <input id={`am-${f.key}`} type={f.type || "text"} value={form[f.key]} onChange={set(f.key)} required={f.required} />
              </div>
            ))}
            <div>
              <label htmlFor="am-homePupitre">Pupitre de rattachement</label>
              <select id="am-homePupitre" value={form.homePupitre} onChange={set("homePupitre")} aria-describedby="am-homePupitre-help">
                <option value="">—</option>
                {Object.entries(PUPITRE_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <p id="am-homePupitre-help" className="muted small">
                Utilisé tant qu'aucun instrument principal n'est attribué.
              </p>
            </div>
            {[
              ["costumeTopSize", "Costume (haut)"],
              ["costumeBottomSize", "Costume (bas)"],
            ].map(([k, l]) => (
              <div key={k}>
                <label htmlFor={`am-${k}`}>{l}</label>
                <select id={`am-${k}`} value={form[k]} onChange={set(k)}>
                  <option value="">—</option>
                  {SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <div>
              <label htmlFor="am-costumeCut">Coupe de costume</label>
              <select id="am-costumeCut" value={form.costumeCut} onChange={set("costumeCut")}>
                <option value="">—</option>
                <option value="femme">Femme</option>
                <option value="homme">Homme</option>
              </select>
            </div>
          </div>
          {isNew && (
            <label className="check">
              <input type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} /> Envoyer une invitation
              par e-mail (le membre choisira son mot de passe)
            </label>
          )}
        </fieldset>
        {canEdit && (
          <div className="form-actions end">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {isNew ? "Créer le membre" : "Enregistrer"}
            </button>
          </div>
        )}
      </form>

      {!isNew && (
        <>
          {canEdit && m.status === "actif" && (
            <div className="card">
              <h2>Accès à l'application</h2>
              <p>
                {ACCOUNT_LABELS[m.account]}
                {m.email ? ` · ${m.email}` : ""}
              </p>
              {m.email && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => run(() => adminApi.invite(m.id), m.account === "actif" ? "Lien de nouveau mot de passe envoyé" : "Invitation envoyée")}
                >
                  {m.account === "actif" ? "Envoyer un lien de nouveau mot de passe" : m.account === "invite" ? "Renvoyer l'invitation" : "Inviter"}
                </button>
              )}
              {!m.email && <p className="muted small">Renseignez l'e-mail de connexion pour pouvoir l'inviter.</p>}
            </div>
          )}

          {m.membership && (
            <div className="card">
              <h2>Adhésion {m.membership.season}</h2>
              {can("dues.manage") ? (
                <div className="grid-2">
                  <div>
                    <label htmlFor="am-dues">Cotisation</label>
                    <select
                      id="am-dues"
                      value={m.membership.duesStatus}
                      disabled={busy}
                      onChange={(e) => run(() => adminApi.membership(m.id, { duesStatus: e.target.value }), "Cotisation mise à jour")}
                    >
                      {Object.entries(DUES_LABELS).map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="am-amount">Montant payé (€)</label>
                    <input
                      id="am-amount"
                      type="number"
                      min="0"
                      step="1"
                      defaultValue={m.membership.duesAmountPaid ?? ""}
                      placeholder="celui de la saison"
                      disabled={busy}
                      onBlur={(e) =>
                        run(
                          () => adminApi.membership(m.id, { duesAmountPaid: e.target.value === "" ? null : Number(e.target.value) }),
                          "Montant enregistré"
                        )
                      }
                    />
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={m.membership.depositGiven}
                      disabled={busy}
                      onChange={(e) => run(() => adminApi.membership(m.id, { depositGiven: e.target.checked }), "Caution mise à jour")}
                    />{" "}
                    Caution donnée
                  </label>
                </div>
              ) : (
                <p>
                  Cotisation : <strong>{DUES_LABELS[m.membership.duesStatus]}</strong>
                  {m.membership.duesAmountPaid ? ` (${m.membership.duesAmountPaid} €)` : ""} · Caution :{" "}
                  <strong>{m.membership.depositGiven ? "donnée" : "non donnée"}</strong>
                  <span className="muted small"> — gérée par la trésorerie</span>
                </p>
              )}
            </div>
          )}

          {org && m.status === "actif" && (
            <div className="card">
              <h2>Rôles</h2>
              <div className="checks">
                {org.roles.map((r) => (
                  <label key={r.key} className="check">
                    <input
                      type="checkbox"
                      checked={hasRole(r.key)}
                      disabled={busy || (r.key === "admin_site" && !can("members.delete"))}
                      onChange={(e) =>
                        run(async () => {
                          const res = e.target.checked ? await adminApi.grantRole(m.id, r.key) : await adminApi.revokeRole(m.id, r.key);
                          return res;
                        })
                      }
                    />{" "}
                    {r.label}
                  </label>
                ))}
              </div>
              <h2 className="spaced-title">Commissions {org.season}</h2>
              <p className="muted small">Élu ou suppléant, un membre de commission fait partie du bureau.</p>
              <div className="grid-2">
                {org.commissions.map((c) => (
                  <div key={c.key}>
                    <label htmlFor={`am-c-${c.key}`}>Com' {c.label}</label>
                    <select
                      id={`am-c-${c.key}`}
                      value={levelIn(c.key)}
                      disabled={busy}
                      onChange={(e) =>
                        run(async () => {
                          if (e.target.value) await adminApi.setCommission(c.key, m.id, e.target.value);
                          else await adminApi.removeCommission(c.key, m.id);
                          await refresh();
                        })
                      }
                    >
                      <option value="">—</option>
                      <option value="suppleant">Suppléant</option>
                      <option value="elu">Élu</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(canEdit || can("members.delete")) && m.id !== me.id && (
            <div className="card danger-zone">
              <h2>Départ du membre</h2>
              {canEdit && m.status === "actif" && (
                <>
                  <p className="muted small">
                    Archiver : le membre devient « ancien », perd l'accès à l'application ; ses instruments sont libérés et son
                    matériel lumière récupéré. Toutes ses données sont conservées.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() =>
                      window.confirm(`Archiver ${m.displayName} ?`) &&
                      run(() => adminApi.archive(m.id), (r) => `Archivé : ${r.released.instruments} instrument(s) libéré(s), ${r.released.lights} équipement(s) récupéré(s)`)
                    }
                  >
                    Archiver
                  </button>
                </>
              )}
              {canEdit && m.status === "ancien" && (
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(() => adminApi.reactivate(m.id), "Membre réactivé")}>
                  Réactiver
                </button>
              )}
              {can("members.delete") && (
                <>
                  <p className="muted small">
                    Supprimer : irréversible. Coordonnées, avatar et compte sont effacés ; le prénom, le nom et l'historique des
                    instruments sont conservés.
                  </p>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busy}
                    onClick={async () => {
                      const typed = window.prompt(`Pour supprimer définitivement ${m.firstName} ${m.lastName}, tapez SUPPRIMER`);
                      if (typed !== "SUPPRIMER") return;
                      const ok = await run(() => adminApi.remove(m.id));
                      if (ok) navigate("/gestion/membres", { replace: true });
                    }}
                  >
                    Supprimer définitivement
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
};
