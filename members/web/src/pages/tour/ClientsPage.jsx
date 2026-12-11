import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { tourApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminNav } from "../admin/AdminNav";
import { TourNav } from "./TourNav";
import { ClientForm } from "./ClientForm";

/**
 * Clients du Tour : recherche par nom ou ville, contact principal à portée de main, ajout par la Com' Tour.
 */
export const ClientsPage = () => {
  const { can } = useSession();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const timer = setTimeout(
      () =>
        tourApi
          .clients(search.trim())
          .then(setData)
          .catch((err) => setError(err.message)),
      search ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [search]);

  if (!data)
    return (
      <p className="muted" role="status">
        {error || "Chargement…"}
      </p>
    );
  const kindLabel = (key) => data.kinds.find((k) => k.key === key)?.label;

  return (
    <section className="admin">
      <h1>Gestion</h1>
      <AdminNav />
      <TourNav />
      <div className="filters">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Nom ou ville"
          aria-label="Rechercher un client"
        />
      </div>
      {can("tour.manage") &&
        (adding ? (
          <ClientForm
            kinds={data.kinds}
            onCancel={() => setAdding(false)}
            onSave={async (form) => navigate(`/gestion/tour/clients/${(await tourApi.saveClient(null, form)).id}`)}
          />
        ) : (
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setAdding(true)}>
            + Nouveau client
          </button>
        ))}
      <ul className="client-list">
        {data.clients.map((c) => (
          <li key={c.id} className={`card client-card ${c.archived ? "is-archived" : ""}`}>
            <div className="entry-head">
              <Link to={`/gestion/tour/clients/${c.id}`}>
                <strong>{c.name}</strong>
              </Link>
              <span className="muted small">
                {c.prestations} presta{c.prestations > 1 ? "s" : ""}
              </span>
            </div>
            <p className="muted small">{[kindLabel(c.kind), c.city, c.archived && "archivé"].filter(Boolean).join(" · ")}</p>
            {c.contact && (
              <p className="small">
                {c.contact.name}
                {c.contact.role && <span className="muted"> ({c.contact.role})</span>}
                {c.contact.phone && (
                  <>
                    {" · "}
                    <a href={`tel:${c.contact.phone.replace(/\s/g, "")}`}>{c.contact.phone}</a>
                  </>
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
      {!data.clients.length && <p className="muted">Aucun client{search && " pour cette recherche"}.</p>}
    </section>
  );
};
