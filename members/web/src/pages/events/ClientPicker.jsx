import { useEffect, useState } from "react";
import { tourApi } from "../../lib/api";
import { useSession } from "../../lib/session";

/**
 * Client d'une prestation et son contact qui l'organise sur place, choisis parmi les clients du Tour.
 * Réservé à qui consulte les clients (le bureau) ; les meneurs gardent le client déjà choisi.
 */
export const ClientPicker = ({ form, setValue }) => {
  const { can } = useSession();
  const [clients, setClients] = useState(null);
  const [contacts, setContacts] = useState([]);
  const allowed = can("tour.read");

  useEffect(() => {
    if (!allowed) return;
    tourApi
      .clients()
      .then((d) => setClients(d.clients))
      .catch(() => setClients([]));
  }, [allowed]);

  useEffect(() => {
    if (!allowed || !form.clientId) return;
    tourApi
      .client(form.clientId)
      .then((c) => setContacts(c.contacts))
      .catch(() => setContacts([]));
  }, [allowed, form.clientId]);

  if (!allowed || !clients) return null;
  const choices = clients.filter((c) => !c.archived || String(c.id) === form.clientId);
  return (
    <div className="grid-2">
      <div>
        <label htmlFor="ef-client">Client</label>
        <select
          id="ef-client"
          value={form.clientId}
          onChange={(e) => {
            setContacts([]);
            setValue("clientId", e.target.value);
            setValue("clientContactId", "");
          }}
        >
          <option value="">Aucun</option>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {form.clientId && (
        <div>
          <label htmlFor="ef-organizer">Organisateur sur place</label>
          <select id="ef-organizer" value={form.clientContactId} onChange={(e) => setValue("clientContactId", e.target.value)}>
            <option value="">Non précisé</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.role && ` (${c.role})`}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
};
