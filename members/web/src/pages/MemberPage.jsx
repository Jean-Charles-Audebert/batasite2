import { useEffect, useState } from "react";
import { useSession } from "../lib/session";
import { Link, useParams, useSearchParams } from "react-router";
import { lightsApi, membersApi } from "../lib/api";
import { formatBirthday } from "../lib/dates";
import { Avatar, MemberBadges } from "../components/Identity";
import { MemberAttendance } from "./events/MemberAttendance";
import { MemberCostumes } from "./costumes/MemberCostumes";

const FIELD_LABELS = {
  phone: "Téléphone",
  contactEmail: "E-mail",
  address: "Adresse",
  costumeTopSize: "Taille costume (haut)",
  costumeBottomSize: "Taille costume (bas)",
};

const DUES_LABELS = { payee: "Payée", non_payee: "Non payée", partielle: "Partiellement payée" };

/**
 * Fiche d'un membre. Le serveur n'envoie que ce que la personne connectée a le droit de voir :
 * un champ absent est un champ masqué (ou non renseigné).
 */
export const MemberPage = () => {
  const { id } = useParams();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState(null);
  const [lights, setLights] = useState(null);
  // Aperçu de sa propre fiche : aucun droit de responsable ne s'applique
  const preview = useSearchParams()[0].get("apercu") === "1";
  const session = useSession();
  const { org } = session;
  const can = preview ? () => false : session.can;
  const seesLights = can("instruments.read");

  useEffect(() => {
    let cancelled = false;
    membersApi
      .profile(id, preview)
      .then((d) => {
        if (cancelled) return;
        setProfile(d.profile);
        // Matériel lumière : visible par le membre lui-même et par les responsables
        if (d.profile.isMe || seesLights) {
          lightsApi
            .ofMember(d.profile.id)
            .then((l) => !cancelled && setLights(l))
            .catch(() => {});
        }
      })
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [id, preview, seesLights]);

  if (error) return <p className="form-error">{error}</p>;
  if (!profile) return <p className="muted" role="status">Chargement…</p>;

  const p = profile;
  const phone = p.fields.phone?.value;
  const email = p.fields.contactEmail?.value;
  const fullName = `${p.firstName} ${p.lastName}`;

  return (
    <article className="profile">
      {p.preview ? (
        <>
          <Link to="/moi" className="back-link">
            ← Mon profil
          </Link>
          <p className="notice">Aperçu : votre fiche telle que la voient les autres membres.</p>
        </>
      ) : (
        <Link to="/" className="back-link">
          ← Trombinoscope
        </Link>
      )}

      <header className="profile-head">
        <Avatar member={p} size={148} />
        <h1>{p.displayName}</h1>
        {p.displayName !== fullName && <p className="muted">{fullName}</p>}
        <MemberBadges member={p} />
        {p.isMe && (
          <Link to="/moi" className="btn btn-primary">
            Modifier mon profil
          </Link>
        )}
      </header>

      {(phone || email) && !p.isMe && (
        <div className="contact-actions">
          {phone && (
            <a className="btn btn-primary" href={`tel:${phone.replace(/[^0-9+]/g, "")}`}>
              Appeler
            </a>
          )}
          {email && (
            <a className="btn btn-primary" href={`mailto:${email}`}>
              Écrire
            </a>
          )}
        </div>
      )}

      <div className="card">
        <h2>{org.shortName}</h2>
        <dl className="facts">
          <dt>{org.sectionLabel?.singular || "Pupitre"}</dt>
          <dd>{p.pupitreLabel || "—"}</dd>
          <dt>Instrument{p.instruments.length > 1 ? "s" : ""}</dt>
          <dd>
            {p.instruments.length
              ? p.instruments.map((i) => (
                  <span key={i.id} className="instrument-chip">
                    {i.code}
                    {i.isPrimary && p.instruments.length > 1 ? " (principal)" : ""}
                    {i.isPersonal ? " · perso" : ""}
                  </span>
                ))
              : "—"}
          </dd>
          {p.joinedYear && (
            <>
              <dt>Arrivée</dt>
              <dd>{p.joinedYear}</dd>
            </>
          )}
          {p.birthday && (
            <>
              <dt>Anniversaire</dt>
              <dd>
                🎂 {formatBirthday(p.birthday)}
                {p.birthday.year && !p.birthday.yearPublic && <PrivateTag />}
              </dd>
            </>
          )}
        </dl>
      </div>

      <div className="card">
        <h2>Coordonnées</h2>
        <dl className="facts">
          {Object.entries(FIELD_LABELS).map(([key, label]) => {
            const field = p.fields[key];
            if (!field?.value) return null;
            return (
              <div key={key} className="fact-row">
                <dt>{label}</dt>
                <dd>
                  {field.value}
                  {!field.public && <PrivateTag />}
                </dd>
              </div>
            );
          })}
        </dl>
        {!Object.values(p.fields).some((f) => f?.value) && <p className="muted">Aucune coordonnée partagée.</p>}
      </div>

      {lights && lights.equipment.length > 0 && (
        <div className="card">
          <h2>Matériel lumière prêté</h2>
          <ul className="my-reports">
            {lights.equipment.map((e) => (
              <li key={e.id}>
                {seesLights ? <Link to={`/lumieres/${e.id}`}>{e.code}</Link> : <strong>{e.code}</strong>}
                <span className="muted small">
                  {lights.types.find((t) => t.key === e.type)?.label}
                  {e.loan?.instrument ? ` · ${e.loan.instrument.code}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <MemberCostumes memberId={p.id} isMe={p.isMe} />
      {(p.isMe || can("events.manage")) && <MemberAttendance memberId={p.id} isMe={p.isMe} />}

      {p.membership && (
        <div className="card">
          <h2>Adhésion {p.membership.season}</h2>
          <dl className="facts">
            <dt>Cotisation</dt>
            <dd>
              <span className={`status status-${p.membership.duesStatus}`}>
                {DUES_LABELS[p.membership.duesStatus]}
              </span>
            </dd>
            <dt>Caution</dt>
            <dd>{p.membership.depositGiven ? "Donnée" : "Non donnée"}</dd>
          </dl>
          <p className="muted small">Visible uniquement par {p.isMe ? "vous" : "ce membre"} et les responsables.</p>
        </div>
      )}
    </article>
  );
};

// Indique une information masquée aux autres membres (affichée ici grâce aux droits de la personne connectée)
const PrivateTag = () => (
  <span className="private-tag" title="Masqué aux autres membres">
    🔒 masqué aux membres
  </span>
);
