import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { tourApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminNav } from "../admin/AdminNav";
import { TourNav } from "./TourNav";
import { shortDay } from "../treasury/money";
import { ClientForm } from "./ClientForm";
import { Contacts } from "./Contacts";

const STATUS_LABELS = { a_confirmer: "À confirmer", confirme: "Confirmée", annule: "Annulée", sans_suite: "Sans suite" };

/**
 * Fiche d'un client : coordonnées, contacts (dont le principal), prestations passées et à venir.
 */
export const ClientPage = () => {
  const { id } = useParams();
  const { can } = useSession();
  const canManage = can("tour.manage");
  const [client, setClient] = useState(null);
  const [kinds, setKinds] = useState([]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([tourApi.client(id), tourApi.clients()])
      .then(([c, list]) => {
        setClient(c);
        setKinds(list.kinds);
      })
      .catch((err) => setError(err.message));
  }, [id]);

  if (!client)
    return (
      <p className={error ? "form-error" : "muted"} role="status">
        {error || "Chargement…"}
      </p>
    );
  const save = async (data) => {
    setClient(await tourApi.saveClient(client.id, data));
    setEditing(false);
  };
  const address = [client.address, [client.postalCode, client.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <section className="admin">
      <h1>Gestion</h1>
      <AdminNav />
      <TourNav />
      <p className="small">
        <Link to="/gestion/tour">← Clients</Link>
      </p>
      {editing ? (
        <ClientForm client={client} kinds={kinds} onCancel={() => setEditing(false)} onSave={save} />
      ) : (
        <div className="card">
          <div className="card-head">
            <h2>{client.name}</h2>
            {client.archived && <span className="chip chip-off">Archivé</span>}
          </div>
          <p className="muted small">{kinds.find((k) => k.key === client.kind)?.label}</p>
          <dl className="facts">
            {[
              ["Adresse", address],
              ["E-mail", client.email && <a href={`mailto:${client.email}`}>{client.email}</a>],
              ["Téléphone", client.phone && <a href={`tel:${client.phone.replace(/\s/g, "")}`}>{client.phone}</a>],
              ["SIRET", client.siret],
            ]
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="fact-row">
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
          {client.notes && <p className="small entry-notes">{client.notes}</p>}
          {canManage && (
            <div className="form-actions start">
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>
                Modifier
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => save({ archived: !client.archived }).catch((err) => setError(err.message))}
              >
                {client.archived ? "Réactiver" : "Archiver"}
              </button>
            </div>
          )}
          {error && <p className="form-error">{error}</p>}
        </div>
      )}

      <Contacts client={client} canManage={canManage} onChange={setClient} />

      <div className="card">
        <h2>Prestations</h2>
        <ul className="reference-list">
          {client.prestations.map((p) => (
            <li key={p.id} className="reference-row">
              <span>
                <Link to={`/agenda/${p.id}`}>{p.title}</Link>
                <span className="muted small">
                  {" "}
                  · {shortDay(p.day)} · {STATUS_LABELS[p.status]}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {!client.prestations.length && <p className="muted small">Aucune prestation pour ce client.</p>}
      </div>
    </section>
  );
};
