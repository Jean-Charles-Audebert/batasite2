import { useEffect, useState } from "react";
import { costumesApi, membersApi } from "../../lib/api";
import { COSTUME_PARTS, FIELDS, LIGHTS_OPTIONS } from "./prestationForm";
import { ClientPicker } from "./ClientPicker";

/**
 * Détails pratiques d'une prestation dans le formulaire d'événement.
 * Les notes du bureau ne sont lues que par les meneurs et le bureau.
 */
export const PrestationFields = ({ form, set, setValue }) => {
  const [members, setMembers] = useState([]);
  const [collections, setCollections] = useState([]);

  useEffect(() => {
    membersApi
      .trombinoscope()
      .then((d) => setMembers(d.members))
      .catch(() => {});
    costumesApi
      .list()
      .then((d) => setCollections(d.collections.filter((c) => !c.retired)))
      .catch(() => {});
  }, []);

  return (
    <fieldset className="prestation-fields">
      <legend>Détails de la prestation</legend>
      <ClientPicker form={form} setValue={setValue} />
      <div className="grid-2">
        {FIELDS.map(([key, label, type, max, placeholder]) => (
          <div key={key}>
            <label htmlFor={`ef-${key}`}>{label}</label>
            <input
              id={`ef-${key}`}
              type={type}
              value={form[key]}
              onChange={set(key)}
              maxLength={max}
              placeholder={placeholder}
              {...(type === "number" ? { min: 0, step: "0.01" } : {})}
            />
          </div>
        ))}
      </div>

      <div className="grid-2">
        {COSTUME_PARTS.map(([part, label, placeholder]) => (
          <div key={part}>
            <label htmlFor={`ef-costume${part}`}>Costume : {label}</label>
            <select
              id={`ef-costume${part}`}
              value={form[`costume${part}CollectionId`]}
              onChange={set(`costume${part}CollectionId`)}
            >
              <option value="">Hors collections</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {!form[`costume${part}CollectionId`] && (
              <input
                aria-label={`Costume : ${label}, en clair`}
                value={form[`costume${part}`]}
                onChange={set(`costume${part}`)}
                maxLength={120}
                placeholder={placeholder}
              />
            )}
          </div>
        ))}
      </div>

      <label htmlFor="ef-lights">Lumières aux instruments</label>
      <select id="ef-lights" value={form.instrumentLights} onChange={set("instrumentLights")}>
        {LIGHTS_OPTIONS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>

      <label className="check">
        <input type="checkbox" checked={form.truck} onChange={(e) => setValue("truck", e.target.checked)} /> Camion pour les
        instruments
      </label>
      {form.truck && (
        <>
          <label htmlFor="ef-driver">Chauffeur</label>
          <select id="ef-driver" value={form.truckDriverId} onChange={set("truckDriverId")}>
            <option value="">À trouver</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName}
              </option>
            ))}
          </select>
        </>
      )}

      <label htmlFor="ef-practicalInfo">Infos pratiques</label>
      <textarea id="ef-practicalInfo" rows="3" maxLength={2000} value={form.practicalInfo} onChange={set("practicalInfo")} />
      <label htmlFor="ef-bureauNotes">Notes du bureau (visibles des meneurs et du bureau seulement)</label>
      <textarea id="ef-bureauNotes" rows="3" maxLength={2000} value={form.bureauNotes} onChange={set("bureauNotes")} />
    </fieldset>
  );
};
