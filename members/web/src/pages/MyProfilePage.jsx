import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { membersApi, repairsApi } from "../lib/api";
import { useSession } from "../lib/session";
import { Avatar, MemberBadges } from "../components/Identity";
import { AvatarEditor } from "../components/AvatarEditor";
import { PushSettings } from "../components/PushSettings";
import { MemberCostumes } from "./costumes/MemberCostumes";
import { Credit } from "../components/Credit";
import { MemberAttendance } from "./events/MemberAttendance";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];

// Champs de coordonnées et leur case de visibilité
const CONTACT_FIELDS = [
  { key: "phone", flag: "phonePublic", label: "Téléphone", type: "tel", autoComplete: "tel" },
  { key: "contactEmail", flag: "contactEmailPublic", label: "E-mail de contact", type: "email", autoComplete: "email" },
  { key: "address", flag: "addressPublic", label: "Adresse", type: "text", autoComplete: "street-address" },
];
const SIZE_FIELDS = [
  { key: "costumeTopSize", flag: "costumeTopPublic", label: "Taille costume (haut)" },
  { key: "costumeBottomSize", flag: "costumeBottomPublic", label: "Taille costume (bas)" },
];

const pad = (n) => String(n).padStart(2, "0");

// Préférence de notification par e-mail (les notifications push se règlent par appareil)
const EMAIL_PREFERENCES = [
  {
    key: "si_non_lu",
    label: "E-mail seulement si je ne l'ai pas lue sous 2 h",
    hint: "Recommandé : pas de doublon si vous consultez l'application.",
  },
  { key: "toujours", label: "E-mail à chaque fois, tout de suite", hint: null },
  { key: "jamais", label: "Jamais d'e-mail, l'application suffit", hint: null },
];

// Profil (tel que renvoyé par l'API) -> valeurs du formulaire
const toForm = (p) => {
  const form = { nickname: p.nickname || "" };
  for (const f of [...CONTACT_FIELDS, ...SIZE_FIELDS]) {
    form[f.key] = p.fields[f.key]?.value || "";
    form[f.flag] = p.fields[f.key]?.public ?? true;
  }
  const b = p.birthday;
  form.birthDate = b?.year ? `${b.year}-${pad(b.month)}-${pad(b.day)}` : "";
  form.birthYearPublic = b?.yearPublic ?? true;
  form.joinedYear = p.joinedYear ? String(p.joinedYear) : "";
  form.costumeCut = p.costumeCut || "";
  form.notifyEmail = p.preferences?.notifyEmail || "si_non_lu";
  return form;
};

const VisibilityToggle = ({ id, checked, onChange }) => (
  <label className="visibility" htmlFor={id}>
    <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>{checked ? "Visible par les membres" : "🔒 Visible par les responsables seulement"}</span>
  </label>
);

export const MyProfilePage = () => {
  const { member, reload, demoPublic, org } = useSession();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(null);
  const [status, setStatus] = useState(null); // { type, text }
  const [saving, setSaving] = useState(false);
  const [avatarFile, setAvatarFile] = useState(null);
  const fileInput = useRef(null);
  const [reports, setReports] = useState([]);

  useEffect(() => {
    membersApi.profile(member.id).then(({ profile: p }) => {
      setProfile(p);
      setForm(toForm(p));
    });
    repairsApi
      .mine()
      .then((d) => setReports(d.repairs))
      .catch(() => {});
  }, [member.id]);

  if (!profile || !form) return <p className="muted" role="status">Chargement…</p>;

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const applyProfile = async (p, text) => {
    setProfile(p);
    setForm(toForm(p));
    setStatus({ type: "success", text });
    await reload();
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const result = await membersApi.updateMe(
        {
          ...form,
          birthDate: form.birthDate || null,
          joinedYear: form.joinedYear ? Number(form.joinedYear) : null,
          costumeCut: form.costumeCut || null,
        },
        profile,
      );
      if (result.queued) setStatus({ type: "success", text: "Hors ligne : profil enregistré sur l'appareil, envoyé au retour du réseau." });
      else await applyProfile(result.profile, "Profil enregistré");
    } catch (err) {
      setStatus({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (blob) => {
    try {
      const { profile: p } = await membersApi.uploadAvatar(blob);
      setAvatarFile(null);
      await applyProfile(p, "Avatar mis à jour");
    } catch (err) {
      setStatus({ type: "error", text: err.message });
    }
  };

  const removeAvatar = async () => {
    const { profile: p } = await membersApi.removeAvatar();
    await applyProfile(p, "Avatar retiré : vos initiales s'affichent");
  };

  return (
    <form className="my-profile" onSubmit={save}>
      <header className="profile-head">
        {avatarFile ? (
          <AvatarEditor file={avatarFile} onCancel={() => setAvatarFile(null)} onSave={uploadAvatar} />
        ) : (
          <>
            <Avatar member={profile} size={148} />
            <div className="form-actions">
              {!demoPublic && (
                <button type="button" className="btn btn-primary" onClick={() => fileInput.current?.click()}>
                  {profile.avatarPath ? "Changer d'avatar" : "Choisir un avatar"}
                </button>
              )}
              {profile.avatarPath && (
                <button type="button" className="btn btn-ghost" onClick={removeAvatar}>
                  Retirer
                </button>
              )}
            </div>
            <p className="muted small">
              {demoPublic ? "L'envoi de photo est désactivé dans la démo publique." : "L'avatar est visible par tous les membres."}
            </p>
          </>
        )}
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            if (e.target.files?.[0]) setAvatarFile(e.target.files[0]);
            e.target.value = "";
          }}
        />
        <h1>{profile.displayName}</h1>
        <p className="muted">
          {profile.firstName} {profile.lastName}
        </p>
        <MemberBadges member={profile} />
        <Link to={`/membres/${profile.id}?apercu=1`} className="small">
          Voir mon profil comme les autres membres le voient
        </Link>
      </header>

      <div className="card">
        <h2>Mes instruments</h2>
        {profile.instruments.length ? (
          <ul className="my-instruments">
            {profile.instruments.map((i) => (
              <li key={i.id}>
                <span>
                  <strong>{i.code}</strong>
                  {i.isPrimary && profile.instruments.length > 1 && <span className="muted small"> · principal</span>}
                  {i.needsRepair && <span className="chip chip-repair">À réparer</span>}
                </span>
                <Link to={`/signaler/${i.id}`} className="btn btn-secondary btn-small">
                  Signaler un problème
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Aucun instrument ne vous est attribué.</p>
        )}
        {reports.length > 0 && (
          <>
            <h3 className="small-title">Mes signalements</h3>
            <ul className="my-reports">
              {reports.slice(0, 5).map((r) => (
                <li key={r.id}>
                  <Link to={`/reparations/${r.id}`}>
                    {r.instrument.code} · {r.typeLabel}
                  </Link>{" "}
                  <span className={`chip repair-${r.status}`}>
                    {{ ouvert: "Envoyé", pris_en_charge: "Pris en charge", resolu: "Résolu" }[r.status]}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="card">
        <h2>Surnom</h2>
        <label htmlFor="nickname">Surnom (affiché partout à la place de « Prénom N. »)</label>
        <input id="nickname" value={form.nickname} maxLength={40} onChange={(e) => set("nickname")(e.target.value)} />
      </div>

      <div className="card">
        <h2>Coordonnées</h2>
        {CONTACT_FIELDS.map((f) => (
          <div key={f.key} className="field">
            <label htmlFor={f.key}>{f.label}</label>
            <input
              id={f.key}
              type={f.type}
              autoComplete={f.autoComplete}
              value={form[f.key]}
              onChange={(e) => set(f.key)(e.target.value)}
            />
            <VisibilityToggle id={`${f.key}-public`} checked={form[f.flag]} onChange={set(f.flag)} />
          </div>
        ))}
        <div className="field">
          <label htmlFor="costumeCut">Coupe de costume</label>
          <select id="costumeCut" value={form.costumeCut} onChange={(e) => set("costumeCut")(e.target.value)}>
            <option value="">—</option>
            <option value="femme">Femme</option>
            <option value="homme">Homme</option>
          </select>
          <p className="muted small">Pour recevoir la tenue de votre pupitre. Visible par les responsables seulement.</p>
        </div>
      </div>
      <MemberAttendance memberId={member.id} isMe />
      <div className="card">
        <h2>Défraiements</h2>
        <p className="small">
          <Link to="/moi/defraiements">Mes demandes de défraiement</Link> : leur suivi, y compris celles établies pour vous
          par la trésorerie.
        </p>
      </div>
      <MemberCostumes memberId={member.id} isMe />

      <div className="card">
        <h2>Costume</h2>
        {SIZE_FIELDS.map((f) => (
          <div key={f.key} className="field">
            <label htmlFor={f.key}>{f.label}</label>
            <select id={f.key} value={form[f.key]} onChange={(e) => set(f.key)(e.target.value)}>
              <option value="">—</option>
              {SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <VisibilityToggle id={`${f.key}-public`} checked={form[f.flag]} onChange={set(f.flag)} />
          </div>
        ))}
      </div>

      <div className="card">
        <h2>{org.shortName}</h2>
        <label htmlFor="joinedYear">Année d'arrivée dans l'association</label>
        <input
          id="joinedYear"
          type="number"
          min={1990}
          max={new Date().getFullYear()}
          value={form.joinedYear}
          onChange={(e) => set("joinedYear")(e.target.value)}
        />
      </div>

      <div className="card">
        <h2>Anniversaire</h2>
        <label htmlFor="birthDate">Date de naissance</label>
        <input id="birthDate" type="date" value={form.birthDate} onChange={(e) => set("birthDate")(e.target.value)} />
        <p className="muted small">Le jour et le mois sont visibles par tous, pour fêter les anniversaires.</p>
        <label className="visibility" htmlFor="birthYearPublic">
          <input
            id="birthYearPublic"
            type="checkbox"
            checked={form.birthYearPublic}
            onChange={(e) => set("birthYearPublic")(e.target.checked)}
          />
          <span>{form.birthYearPublic ? "Année visible par les membres" : "🔒 Année visible par les responsables seulement"}</span>
        </label>
      </div>

      <div className="card" id="notifications">
        <h2>Notifications</h2>
        <PushSettings />
        <h3 className="small">Par e-mail</h3>
        <p className="muted small">
          Elles arrivent toujours dans l'application (🔔). Choisissez quand recevoir aussi un e-mail :
        </p>
        <div className="radio-list" role="radiogroup" aria-label="Notifications par e-mail">
          {EMAIL_PREFERENCES.map((pref) => (
            <label key={pref.key} className={`radio ${form.notifyEmail === pref.key ? "selected" : ""}`}>
              <input
                type="radio"
                name="notifyEmail"
                value={pref.key}
                checked={form.notifyEmail === pref.key}
                onChange={() => set("notifyEmail")(pref.key)}
              />
              <span>
                {pref.label}
                {pref.hint && <span className="muted small">{pref.hint}</span>}
              </span>
            </label>
          ))}
        </div>
      </div>

      {profile.membership && (
        <div className="card">
          <h2>Adhésion {profile.membership.season}</h2>
          <p>
            Cotisation :{" "}
            <strong>
              {{ payee: "payée", non_payee: "non payée", partielle: "partiellement payée" }[profile.membership.duesStatus]}
            </strong>{" "}
            · Caution : <strong>{profile.membership.depositGiven ? "donnée" : "non donnée"}</strong>
          </p>
          <p className="muted small">Gérée par la trésorerie. Visible par vous et les responsables seulement.</p>
        </div>
      )}

      <div className="save-bar">
        <p className={`save-status ${status?.type || ""}`} role="status">
          {status?.text}
        </p>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
      <Credit />
    </form>
  );
};
