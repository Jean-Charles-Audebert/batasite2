import { useState } from "react";
import { Link } from "react-router";
import { eventsApi } from "../../lib/api";
import { Avatar } from "../../components/Identity";
import { dayLabel, isClosed } from "./format";
import { LockedNotice } from "./LockedNotice";
import { AccompanistsCard } from "./AccompanistsCard";
import { PushPrompt } from "../../components/PushPrompt";
import { useSession } from "../../lib/session";
import { withMyResponse } from "./myResponse";

const ACCOMPANY = "accompagne";

const People = ({ people }) => (
  <ul className="people">
    {people.map((p) => (
      <li key={p.userId}>
        <Link to={`/membres/${p.userId}`} className="leader">
          <Avatar member={p} size={24} /> {p.displayName}
        </Link>
        {p.comment && <span className="muted small"> · {p.comment}</span>}
      </li>
    ))}
  </ul>
);

/**
 * Présences d'un événement : ma réponse (explicite, vide par défaut) et la liste de qui vient,
 * rangée par pupitre. Tout le monde voit tout.
 */
export const ResponsesPanel = ({ event, responses, pupitres, onChange }) => {
  const { member } = useSession();
  const mine = responses.mine;
  const [queued, setQueued] = useState(false);
  const [comment, setComment] = useState(mine?.comment || "");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const open = !isClosed(event) && new Date(event.endsAt || event.startsAt) > new Date();
  // Prestation à moins de deux semaines : réponses closes pour les membres
  const locked = Boolean(event.locksAt) && new Date(event.locksAt) <= new Date();
  const canAnswer = open && !locked;
  const withPupitre = event.kind === "repetition" || event.kind === "prestation";

  const send = async (call) => {
    setBusy(true);
    setError(null);
    try {
      const result = await call();
      setQueued(Boolean(result.queued));
      onChange(result.responses);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  // choice : un pupitre, ACCOMPANY, ou vide (pupitre non précisé) ; par défaut, le choix actuel
  const answer = (value, choice = mine?.accompanies ? ACCOMPANY : mine?.pupitre) => {
    const present = value === "present";
    const data = {
      answer: value,
      pupitre: present && choice && choice !== ACCOMPANY ? choice : null,
      accompanies: present && choice === ACCOMPANY,
      comment,
    };
    return send(() => eventsApi.respond(event.id, data, () => ({ responses: withMyResponse(responses, member, data) })));
  };

  const groups = withPupitre
    ? [
        ...pupitres.map((p) => ({
          ...p,
          people: responses.present.filter((r) => r.pupitre === p.key),
        })),
        {
          key: "autre",
          label: "Pupitre non précisé",
          people: responses.present.filter((r) => !r.pupitre),
        },
      ]
    : [{ key: "tous", label: null, people: responses.present }];

  return (
    <>
      {open && locked && <LockedNotice event={event} mine={mine} pupitres={pupitres} />}
      {canAnswer && mine && <PushPrompt />}
      {canAnswer && (
        <div className="card">
          <h2>Ma présence</h2>
          {!mine && <p className="muted small">Vous n'avez pas encore répondu.</p>}
          {event.locksAt && <p className="muted small">Vous pouvez changer d'avis jusqu'au {dayLabel(event.locksAt)}.</p>}
          <div className="answer-buttons">
            <button
              type="button"
              className={`btn ${mine?.answer === "present" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => answer("present")}
              disabled={busy}
              aria-pressed={mine?.answer === "present"}
            >
              Je viens
            </button>
            <button
              type="button"
              className={`btn ${mine?.answer === "absent" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => answer("absent")}
              disabled={busy}
              aria-pressed={mine?.answer === "absent"}
            >
              Je ne viens pas
            </button>
          </div>
          {mine?.answer === "present" && withPupitre && (
            <>
              <label htmlFor="rp-pupitre">Pour cet événement</label>
              <select
                id="rp-pupitre"
                value={mine.accompanies ? ACCOMPANY : mine.pupitre || ""}
                onChange={(e) => answer("present", e.target.value)}
                disabled={busy}
              >
                <option value="">Pupitre non précisé</option>
                {pupitres.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                    {p.key === responses.myPupitre ? " (mon pupitre)" : ""}
                  </option>
                ))}
                {event.kind === "prestation" && <option value={ACCOMPANY}>J'accompagne, sans jouer</option>}
              </select>
            </>
          )}
          {mine && (
            <>
              <label htmlFor="rp-comment">Commentaire (facultatif)</label>
              <div className="inline-field">
                <input
                  id="rp-comment"
                  value={comment}
                  maxLength={200}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="J'arrive à 19h30…"
                />
                {comment !== (mine.comment || "") && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => answer(mine.answer)}
                    disabled={busy}
                  >
                    Enregistrer
                  </button>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() =>
                  send(() => eventsApi.withdraw(event.id, () => ({ responses: withMyResponse(responses, member, null) })))
                }
                disabled={busy}
              >
                Retirer ma réponse
              </button>
            </>
          )}
          {queued && <p className="muted small">Hors ligne : réponse enregistrée sur l'appareil, envoyée au retour du réseau.</p>}
          <p className="form-error" role="alert">
            {error}
          </p>
        </div>
      )}

      <div className="card">
        <h2>
          {responses.present.length} présent
          {responses.present.length > 1 ? "s" : ""}
          <span className="muted small">
            {" "}
            · {responses.absent.length} absent
            {responses.absent.length > 1 ? "s" : ""}
          </span>
        </h2>
        {groups
          .filter((g) => g.people.length)
          .map((g) => (
            <section key={g.key} className="pupitre-group">
              {g.label && (
                <h3 className="small">
                  {g.label} ({g.people.length})
                </h3>
              )}
              <People people={g.people} />
            </section>
          ))}
        {responses.absent.length > 0 && (
          <details>
            <summary className="small">Voir les absents</summary>
            <People people={responses.absent} />
          </details>
        )}
      </div>
      {event.kind === "prestation" && (
        <AccompanistsCard event={event} responses={responses} open={canAnswer} onChange={onChange} />
      )}
    </>
  );
};
