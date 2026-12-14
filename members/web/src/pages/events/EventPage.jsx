import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { eventsApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { EventForm } from "./EventForm";
import { LeadersEditor } from "./LeadersEditor";
import { AttendanceEditor } from "./AttendanceEditor";
import { ResponsesPanel } from "./ResponsesPanel";
import { Avatar } from "../../components/Identity";
import { KIND_ICONS, STATUS_CHIPS, dayLabel, hoursLabel, isClosed } from "./format";
import { PrestationFacts } from "./PrestationFacts";
import { LightsReminder } from "./LightsReminder";
import { SetsCard } from "./SetsCard";
import { PlaceMap } from "./PlaceMap";
import { WeatherCard } from "./WeatherCard";
import { AddToCalendar } from "./AddToCalendar";
import { ClaimsCard } from "./ClaimsCard";
import { PrestationFinances } from "./PrestationFinances";

/**
 * Fiche d'un événement : informations pour tous ; modification, annulation et suppression
 * pour les meneurs et le bureau.
 */
export const EventPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can, member } = useSession();
  const [data, setData] = useState(null);
  // Panneau ouvert : null, « infos », « meneurs » ou « presences »
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const canManage = can("events.manage");

  const load = useCallback(() => eventsApi.get(id).then(setData).catch((err) => setError(err.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (action) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saved = (event) => {
    setData({ ...data, event });
    setEditing(null);
  };
  const setStatus = (status) => run(async () => setData({ ...data, event: (await eventsApi.update(id, { status })).event }));
  const remove = () => {
    if (!window.confirm("Supprimer définitivement cet événement ?")) return;
    run(async () => {
      await eventsApi.remove(id);
      navigate("/agenda");
    });
  };

  if (!data) return <p className={error ? "form-error" : "muted"}>{error || "Chargement…"}</p>;
  const e = data.event;
  // Défraiements : à partir du jour d'une prestation confirmée, pour ses participants ; la trésorerie voit tout
  const played = e.kind === "prestation" && e.status === "confirme" && new Date(e.startsAt) <= new Date();
  const tookPart = data.responses.mine?.answer === "present" || e.truckDriver?.id === member.id;
  const seesClaims = can("treasury.read");
  // Événement proposé par un membre : son auteur le modifie ou le supprime
  const byMember = e.kind === "membre";
  const isAuthor = byMember && e.createdBy?.id === member?.id;
  const kindLabel = data.kinds.find((k) => k.key === e.kind)?.label;

  return (
    <article className="event-detail">
      <Link to="/agenda" className="back-link">
        ← Agenda
      </Link>

      <header className="event-head">
        <h1>
          <span aria-hidden="true">{KIND_ICONS[e.kind]} </span>
          {e.title}
        </h1>
        {STATUS_CHIPS[e.status] && <span className={`chip ${STATUS_CHIPS[e.status][1]}`}>{STATUS_CHIPS[e.status][0]}</span>}
        <p className="muted">{kindLabel}</p>
      </header>

      {canManage && e.detailsPending && !editing && (
        <div className="notice">
          Créée depuis un devis accepté : l&apos;heure (14 h par défaut) et les détails pratiques sont à compléter.{" "}
          <button type="button" className="btn btn-primary btn-small" onClick={() => setEditing("infos")} disabled={busy}>
            Compléter
          </button>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {editing === "infos" && (
        <div className="card">
          <EventForm event={e} kinds={data.kinds} statuses={data.statuses} onCancel={() => setEditing(null)} onSaved={saved} />
        </div>
      )}
      {editing === "meneurs" && <LeadersEditor event={e} onCancel={() => setEditing(null)} onSaved={saved} />}
      {editing === "presences" && (
        <AttendanceEditor
          event={e}
          responses={data.responses}
          pupitres={data.pupitres}
          onChange={(responses) => setData({ ...data, responses })}
          onClose={() => setEditing(null)}
        />
      )}
      {!editing && <LightsReminder event={e} />}
      {!editing && (
        <div className="card">
          <dl className="facts">
            {e.theme && (
              <>
                <dt>Thème</dt>
                <dd>{e.theme}</dd>
              </>
            )}
            <dt>Quand</dt>
            <dd>
              {dayLabel(e.startsAt)}, {hoursLabel(e)}
            </dd>
            {(e.venue || e.place) && (
              <>
                <dt>Où</dt>
                <dd>
                  {e.venue ? (
                    <>
                      {e.venue.name}
                      {e.venue.address && <span className="muted small"> · {e.venue.address}</span>}
                    </>
                  ) : (
                    e.place
                  )}
                </dd>
              </>
            )}
            {byMember && e.createdBy && (
              <>
                <dt>Proposé par</dt>
                <dd>
                  <Link to={`/membres/${e.createdBy.id}`}>{e.createdBy.displayName}</Link>
                </dd>
              </>
            )}
            {e.leaders.length > 0 && (
              <>
                <dt>{e.leaders.length > 1 ? "Meneurs" : "Meneur"}</dt>
                <dd className="leader-names">
                  {e.leaders.map((l) =>
                    l.userId ? (
                      <Link key={l.userId} to={`/membres/${l.userId}`} className="leader">
                        <Avatar member={l} size={24} /> {l.displayName}
                      </Link>
                    ) : (
                      <span key={l.name} className="leader">
                        {l.name}
                      </span>
                    )
                  )}
                </dd>
              </>
            )}
            {e.kind === "prestation" && <PrestationFacts event={e} />}
            {e.series && (
              <>
                <dt>Série</dt>
                <dd>
                  {e.series.title}
                  {canManage && (
                    <>
                      {" · "}
                      <Link to="/agenda/repetitions">modifier la série</Link>
                    </>
                  )}
                </dd>
              </>
            )}
          </dl>
          {e.deletesAt && <p className="muted small">Effacé automatiquement le {dayLabel(e.deletesAt)}.</p>}
          <AddToCalendar eventId={e.id} />
          {e.description && <p className="event-description">{e.description}</p>}
          {e.practicalInfo && (
            <>
              <h3 className="small">Infos pratiques</h3>
              <p className="event-description">{e.practicalInfo}</p>
            </>
          )}
          {e.bureauNotes && (
            <div className="bureau-notes">
              <h3 className="small">Notes du bureau</h3>
              <p className="event-description">{e.bureauNotes}</p>
              <p className="muted small">Visibles des meneurs et du bureau seulement.</p>
            </div>
          )}
          {(canManage || isAuthor) && (
            <div className="form-actions start">
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing("infos")} disabled={busy}>
                Modifier
              </button>
              {canManage && !byMember && (
                <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing("meneurs")} disabled={busy}>
                  Meneurs
                </button>
              )}
              {canManage && !byMember && !isClosed(e) && (
                <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing("presences")} disabled={busy}>
                  Présences
                </button>
              )}
              {canManage &&
                (isClosed(e) ? (
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => setStatus("confirme")} disabled={busy}>
                    Rétablir
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => setStatus("annule")} disabled={busy}>
                    Annuler l'événement
                  </button>
                ))}
              <button type="button" className="btn btn-ghost btn-small" onClick={remove} disabled={busy}>
                Supprimer
              </button>
            </div>
          )}
        </div>
      )}
      {!editing && (
        <>
          <WeatherCard eventId={e.id} />
          <PlaceMap event={e} />
          {e.kind === "prestation" && (can("tour.read") || can("treasury.read")) && <PrestationFinances eventId={e.id} />}
          {e.kind === "prestation" && <SetsCard event={e} setKinds={data.setKinds} canManage={canManage} onSaved={(event) => setData({ ...data, event })} />}
          {played && (seesClaims || tookPart) && (
            <ClaimsCard event={e} member={member} seesAll={seesClaims} canClaim={tookPart} canDecide={can("treasury.manage")} />
          )}
          <ResponsesPanel event={e} responses={data.responses} pupitres={data.pupitres} onChange={(responses) => setData({ ...data, responses })} />
        </>
      )}
    </article>
  );
};
