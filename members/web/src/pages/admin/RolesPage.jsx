import { useEffect, useState } from "react";
import { Link } from "react-router";
import { adminApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { Avatar } from "../../components/Identity";
import { AdminBack } from "./AdminBack";

const People = ({ people, level }) =>
  people.length ? (
    <ul className="people">
      {people.map((p) => (
        <li key={p.id}>
          <Link to={`/gestion/membres/${p.id}`}>
            <Avatar member={p} size={26} />
            <span>{p.displayName}</span>
            {level && p.level === "elu" && <span className="chip chip-taken">Élu</span>}
          </Link>
        </li>
      ))}
    </ul>
  ) : (
    <p className="muted small">Personne.</p>
  );

/**
 * Rôles et commissions de la saison en cours. L'attribution se fait depuis la fiche de chaque membre.
 */
export const RolesPage = () => {
  const { can } = useSession();
  const canManage = can("roles.manage");
  const [org, setOrg] = useState(null);
  const [label, setLabel] = useState("");
  const [color, setColor] = useState("#7c3aed");
  const [status, setStatus] = useState(null);

  const load = () => adminApi.organisation().then(setOrg);
  useEffect(() => {
    load();
  }, []);

  if (!org) return <p className="muted" role="status">Chargement…</p>;

  const act = async (action, text) => {
    setStatus(null);
    try {
      await action();
      await load();
      if (text) setStatus({ type: "success", text });
    } catch (err) {
      setStatus({ type: "error", text: err.message });
    }
  };

  return (
    <section className="admin">
      <AdminBack />
      <h1>Rôles et commissions</h1>
      {status && (
        <p className={`notice ${status.type}`} role="status">
          {status.text}
        </p>
      )}
      <p className="muted small">Pour attribuer un rôle ou une commission, ouvrez la fiche du membre dans « Membres ».</p>

      <h2 className="spaced-title">Commissions {org.season}</h2>
      <p className="muted small">
        Les commissions forment le bureau : élus et suppléants ont les droits du bureau, plus ceux de leur domaine.
      </p>
      <div className="org-grid">
        {org.commissions.map((c) => (
          <div key={c.key} className="card org-card" style={{ "--badge-color": c.badge.color }}>
            <h3>Com' {c.label}</h3>
            <People people={c.members} level />
          </div>
        ))}
      </div>

      <h2 className="spaced-title">Rôles</h2>
      <div className="org-grid">
        {org.roles.map((r) => (
          <div key={r.key} className="card org-card" style={{ "--badge-color": r.badge.color }}>
            <div className="card-head">
              <h3>{r.label}</h3>
              {canManage && !r.isSystem && (
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => window.confirm(`Supprimer le rôle « ${r.label} » ?`) && act(() => adminApi.deleteRole(r.key), "Rôle supprimé")}
                >
                  Supprimer
                </button>
              )}
            </div>
            <People people={r.members} />
          </div>
        ))}
      </div>

      {canManage && (
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => adminApi.createRole(label, color), `Rôle « ${label} » créé`).then(() => setLabel(""));
          }}
        >
          <h2>Nouveau rôle</h2>
          <p className="muted small">Un rôle personnalisé sert d'étiquette (badge) ; il ne donne pas de droits particuliers.</p>
          <div className="grid-2">
            <div>
              <label htmlFor="role-label">Nom</label>
              <input id="role-label" value={label} onChange={(e) => setLabel(e.target.value)} minLength={2} maxLength={40} required />
            </div>
            <div>
              <label htmlFor="role-color">Couleur du badge</label>
              <input id="role-color" type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </div>
          </div>
          <div className="form-actions end">
            <button type="submit" className="btn btn-primary">
              Créer le rôle
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
