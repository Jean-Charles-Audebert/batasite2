import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { tourApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminBack } from "../admin/AdminBack";
import { euros, shortDay } from "../treasury/money";
import { TourNav } from "./TourNav";
import { quoteChip } from "./quoteFormat";

// Nouveau devis : le client et l'objet suffisent, le reste se complète sur la fiche
const NewQuote = ({ clients, clientId, onCancel }) => {
  const navigate = useNavigate();
  const [form, setForm] = useState({ clientId: clientId || String(clients[0]?.id || ""), title: "" });
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    try {
      const quote = await tourApi.createQuote({ clientId: Number(form.clientId), title: form.title });
      navigate(`/gestion/tour/devis/${quote.id}`);
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <form onSubmit={submit} className="card client-form">
      <label htmlFor="nq-client">Client</label>
      <select id="nq-client" value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} required>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <label htmlFor="nq-title">Objet</label>
      <input
        id="nq-title"
        value={form.title}
        onChange={(e) => setForm({ ...form, title: e.target.value })}
        required
        maxLength={160}
        placeholder="Carnaval, fête de quartier…"
      />
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary btn-small">
          Créer le brouillon
        </button>
      </div>
    </form>
  );
};

/**
 * Devis du Tour : relances à faire en tête, puis les devis (filtrables par statut et par client).
 */
export const QuotesPage = () => {
  const { can } = useSession();
  const [params, setParams] = useSearchParams();
  const status = params.get("statut") || "";
  const clientId = params.get("client") || "";
  const [data, setData] = useState(null);
  const [clients, setClients] = useState([]);
  const [adding, setAdding] = useState(params.get("nouveau") === "1");
  const [error, setError] = useState(null);

  useEffect(() => {
    tourApi
      .quotes({ statut: status, client: clientId })
      .then(setData)
      .catch((err) => setError(err.message));
  }, [status, clientId]);
  useEffect(() => {
    tourApi
      .clients()
      .then((d) => setClients(d.clients.filter((c) => !c.archived)))
      .catch(() => {});
  }, []);

  const filter = (key) => (e) => {
    const next = new URLSearchParams(params);
    if (e.target.value) next.set(key, e.target.value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  if (!data)
    return (
      <p className="muted" role="status">
        {error || "Chargement…"}
      </p>
    );
  return (
    <section className="admin">
      <AdminBack />
      <h1>Tour</h1>
      <TourNav />
      {data.dueReminders.length > 0 && (
        <div className="card reminders-due">
          <h2>À relancer</h2>
          <ul className="reference-list">
            {data.dueReminders.map((r) => (
              <li key={r.id} className="reference-row">
                <span>
                  <Link to={`/gestion/tour/devis/${r.quote.id}`}>
                    {r.quote.number} · {r.quote.title}
                  </Link>
                  <br />
                  <span className="muted small">
                    {r.quote.client} · prévue le {shortDay(r.dueOn)}
                    {r.note && ` · ${r.note}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="filters treasury-filters">
        <select value={status} onChange={filter("statut")} aria-label="Statut">
          <option value="">Tous les statuts</option>
          {data.statuses.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <select value={clientId} onChange={filter("client")} aria-label="Client">
          <option value="">Tous les clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {!can("tour.manage") && (
        <p className="muted small">Consultation seule : les devis sont créés, modifiés et supprimés par la commission Tour.</p>
      )}
      {can("tour.manage") &&
        (adding && clients.length ? (
          <NewQuote clients={clients} clientId={clientId} onCancel={() => setAdding(false)} />
        ) : (
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setAdding(true)}>
            + Nouveau devis
          </button>
        ))}
      <ul className="client-list">
        {data.quotes.map((q) => {
          const chip = quoteChip(q, data.statuses);
          return (
            <li key={q.id} className="card client-card">
              <div className="entry-head">
                <Link to={`/gestion/tour/devis/${q.id}`}>
                  <strong>{q.title}</strong>
                </Link>
                <span className="entry-amount">{euros(q.total)}</span>
              </div>
              <p className="small">
                <span className={`chip ${chip.className}`}>{chip.label}</span>
                <span className="muted">
                  {" "}
                  {q.number} · {q.client.name}
                  {q.eventDay && ` · le ${shortDay(q.eventDay)}`}
                </span>
              </p>
            </li>
          );
        })}
      </ul>
      {!data.quotes.length && <p className="muted">Aucun devis.</p>}
    </section>
  );
};
