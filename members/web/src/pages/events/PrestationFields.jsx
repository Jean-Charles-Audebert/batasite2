import { FIELDS } from "./prestationForm";

/**
 * Détails pratiques d'une prestation dans le formulaire d'événement.
 * Les notes du bureau ne sont lues que par les meneurs et le bureau.
 */
export const PrestationFields = ({ form, set }) => (
  <fieldset className="prestation-fields">
    <legend>Détails de la prestation</legend>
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
    <label htmlFor="ef-practicalInfo">Infos pratiques</label>
    <textarea id="ef-practicalInfo" rows="3" maxLength={2000} value={form.practicalInfo} onChange={set("practicalInfo")} />
    <label htmlFor="ef-bureauNotes">Notes du bureau (visibles des meneurs et du bureau seulement)</label>
    <textarea id="ef-bureauNotes" rows="3" maxLength={2000} value={form.bureauNotes} onChange={set("bureauNotes")} />
  </fieldset>
);
