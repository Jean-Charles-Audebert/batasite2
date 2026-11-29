import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { instrumentsApi, membersApi, repairsApi } from "../../lib/api";
import { useSession } from "../../lib/session";

const PUPITRE_LABELS = { basse1: "Basse 1", basse2: "Basse 2", dobra: "Dobra", caixa: "Caixa", repinique: "Répinique" };
const TYPE_ICONS = { peau: "🥁", lumieres: "💡", autre: "🛠️" };

/**
 * Signaler un problème en 3 étapes : instrument -> problème (et vérifications) -> envoi.
 * Pensé pour le téléphone : gros boutons, une question à la fois visible.
 */
export const ReportWizard = () => {
  const { instrumentId } = useParams();
  const { member, can } = useSession();
  const navigate = useNavigate();
  const [meta, setMeta] = useState(null);
  const [instruments, setInstruments] = useState(null);
  const [step, setStep] = useState(1);
  const [instrument, setInstrument] = useState(null);
  const [type, setType] = useState(null);
  const [answers, setAnswers] = useState({});
  const [description, setDescription] = useState("");
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(null);

  useEffect(() => {
    (async () => {
      const [m, { profile }] = await Promise.all([repairsApi.meta(), membersApi.profile(member.id)]);
      setMeta(m);
      let list = profile.instruments;
      // Un instrument précis (lien depuis sa fiche) : celui du membre, ou n'importe lequel pour la Com' Instru
      if (instrumentId) {
        const id = Number(instrumentId);
        let chosen = list.find((i) => i.id === id);
        if (!chosen && can("instruments.manage")) {
          chosen = (await instrumentsApi.get(id)).instrument;
          list = [chosen, ...list];
        }
        if (chosen) {
          setInstrument(chosen);
          setStep(2);
        }
      } else if (list.length === 1) {
        setInstrument(list[0]);
        setStep(2);
      }
      setInstruments(list);
    })().catch((err) => setError(err.message));
  }, [member.id, instrumentId, can]);

  const questions = useMemo(
    () => (type === "lumieres" && instrument && meta ? meta.questions[instrument.pupitre] : []),
    [type, instrument, meta]
  );

  if (error && !meta) return <p className="form-error">{error}</p>;
  if (!meta || !instruments) return <p className="muted" role="status">Chargement…</p>;

  if (sent) {
    return (
      <section className="wizard card wizard-done">
        <p className="wizard-check" aria-hidden="true">✅</p>
        <h1>Merci, c'est signalé !</h1>
        <p>
          La Com' Instru a été prévenue pour <strong>{sent.instrument.code}</strong>. Un de ses membres vous contactera
          pour récupérer l'instrument.
        </p>
        <div className="form-actions">
          <Link to="/moi" className="btn btn-primary">
            Mon profil
          </Link>
          <Link to="/" className="btn btn-ghost">
            Trombinoscope
          </Link>
        </div>
      </section>
    );
  }

  if (!instruments.length) {
    return (
      <section className="wizard card">
        <h1>Signaler un problème</h1>
        <p className="muted">Aucun instrument ne vous est attribué pour le moment.</p>
      </section>
    );
  }

  const typeLabel = meta.types.find((t) => t.key === type)?.label;
  const canGoToRecap = type && (type !== "autre" || description.trim());

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const { repair } = await repairsApi.report({
        instrumentId: instrument.id,
        type,
        checklist: answers,
        description: description.trim() || null,
      });
      setSent(repair);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="wizard">
      <ol className="wizard-steps" aria-label="Étapes">
        {["Instrument", "Problème", "Envoi"].map((label, i) => (
          <li key={label} className={step === i + 1 ? "current" : step > i + 1 ? "done" : ""} aria-current={step === i + 1 ? "step" : undefined}>
            {label}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <div className="card">
          <h1>Quel instrument ?</h1>
          <div className="choice-grid">
            {instruments.map((i) => (
              <button
                key={i.id}
                type="button"
                className={`choice ${instrument?.id === i.id ? "selected" : ""}`}
                onClick={() => {
                  setInstrument(i);
                  setAnswers({});
                  setStep(2);
                }}
              >
                <strong>{i.code}</strong>
                <span>{PUPITRE_LABELS[i.pupitre]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && instrument && (
        <div className="card">
          <h1>
            Quel problème sur <span className="nowrap">{instrument.code}</span> ?
          </h1>
          <div className="choice-grid">
            {meta.types.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`choice ${type === t.key ? "selected" : ""}`}
                onClick={() => {
                  setType(t.key);
                  setAnswers({});
                }}
                aria-pressed={type === t.key}
              >
                <span className="choice-icon" aria-hidden="true">
                  {TYPE_ICONS[t.key]}
                </span>
                <strong>{t.label}</strong>
              </button>
            ))}
          </div>

          {questions.length > 0 && (
            <fieldset className="checklist-questions">
              <legend>Avant d'envoyer, quelques vérifications :</legend>
              {questions.map((q) => (
                <div key={q.key} className="question" role="group" aria-label={q.label}>
                  <p>{q.label}</p>
                  <div className="segmented">
                    {meta.answers.map((a) => (
                      <button
                        key={a.key}
                        type="button"
                        className={answers[q.key] === a.key ? "active" : ""}
                        aria-pressed={answers[q.key] === a.key}
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.key]: a.key }))}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </fieldset>
          )}

          {type && (
            <>
              <label htmlFor="rw-desc">{type === "autre" ? "Précisez le problème" : "Précisions (facultatif)"}</label>
              <textarea
                id="rw-desc"
                rows="3"
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required={type === "autre"}
              />
            </>
          )}

          <div className="form-actions end">
            {instruments.length > 1 && !instrumentId && (
              <button type="button" className="btn btn-ghost" onClick={() => setStep(1)}>
                ← Instrument
              </button>
            )}
            <button type="button" className="btn btn-primary" disabled={!canGoToRecap} onClick={() => setStep(3)}>
              Continuer
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="card">
          <h1>Vérifiez et envoyez</h1>
          <dl className="facts">
            <dt>Instrument</dt>
            <dd>
              {instrument.code} · {PUPITRE_LABELS[instrument.pupitre]}
            </dd>
            <dt>Problème</dt>
            <dd>{typeLabel}</dd>
            {questions
              .filter((q) => answers[q.key])
              .map((q) => (
                <div key={q.key} className="fact-row">
                  <dt>{q.label}</dt>
                  <dd>{meta.answers.find((a) => a.key === answers[q.key]).label}</dd>
                </div>
              ))}
            {description.trim() && (
              <>
                <dt>Précisions</dt>
                <dd>{description.trim()}</dd>
              </>
            )}
          </dl>
          <p className="muted small">La Com' Instru sera prévenue et l'instrument passera « à réparer ».</p>
          <p className="form-error" role="alert">
            {error}
          </p>
          <div className="form-actions end">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(2)} disabled={sending}>
              ← Modifier
            </button>
            <button type="button" className="btn btn-primary" onClick={send} disabled={sending}>
              {sending ? "Envoi…" : "Envoyer le signalement"}
            </button>
          </div>
        </div>
      )}

      {step !== 3 && (
        <p className="wizard-cancel">
          <button type="button" className="btn btn-ghost" onClick={() => navigate(-1)}>
            Annuler
          </button>
        </p>
      )}
    </section>
  );
};
