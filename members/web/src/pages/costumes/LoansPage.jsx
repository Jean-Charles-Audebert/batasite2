import { useEffect, useState } from "react";
import { Link } from "react-router";
import { costumesApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { dayLabel } from "../events/format";
import { LoanForm } from "./LoanForm";

const LoanCard = ({ loan, canManage, onReturn }) => (
  <li className="card loan-card">
    <div className="piece-head">
      <strong>
        {loan.borrower.userId ? (
          <Link to={`/membres/${loan.borrower.userId}`}>{loan.borrower.displayName}</Link>
        ) : (
          loan.borrower.displayName
        )}
      </strong>
      {loan.returnedOn ? (
        <span className="chip">Rendu le {dayLabel(loan.returnedOn)}</span>
      ) : loan.overdue ? (
        <span className="chip chip-repair">En retard</span>
      ) : null}
    </div>
    <p className="small">
      {loan.reason}
      {loan.event && (
        <>
          {" "}
          · <Link to={`/agenda/${loan.event.id}`}>{loan.event.title}</Link>
        </>
      )}
    </p>
    <p className="muted small">
      Prêté le {dayLabel(loan.lentOn)} · retour prévu le {dayLabel(loan.dueOn)}
    </p>
    <span className="stock-chips">
      {loan.items.map((i) => (
        <span key={`${i.pieceId}-${i.size}`} className="chip" title={i.collection}>
          {i.quantity} × {i.piece} {i.size}
        </span>
      ))}
    </span>
    {canManage && !loan.returnedOn && (
      <div className="form-actions start">
        <button type="button" className="btn btn-secondary btn-small" onClick={() => onReturn(loan)}>
          Tout est rendu
        </button>
      </div>
    )}
  </li>
);

/**
 * Prêts ponctuels de costumes : en cours (les retards d'abord), et les anciens sur demande.
 */
export const LoansPage = () => {
  const { can } = useSession();
  const canManage = can("costumes.manage");
  const [all, setAll] = useState(false);
  const [loans, setLoans] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = () =>
    costumesApi
      .loans(all)
      .then((d) => setLoans(d.loans))
      .catch((err) => setError(err.message));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);

  const giveBack = async (loan) => {
    if (!window.confirm(`Toutes les pièces prêtées à ${loan.borrower.displayName} sont rendues ?`)) return;
    try {
      await costumesApi.returnLoan(loan.id);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section>
      <Link to="/costumes" className="back-link">
        ← Costumes
      </Link>
      <div className="page-head">
        <h1>Prêts de costumes</h1>
        {canManage && !creating && (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            + Prêt
          </button>
        )}
      </div>
      {creating && (
        <div className="card">
          <h2>Nouveau prêt</h2>
          <LoanForm
            onCancel={() => setCreating(false)}
            onSaved={() => {
              setCreating(false);
              load();
            }}
          />
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Voir aussi les prêts rendus
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!loans ? (
        <p className="muted" role="status">
          Chargement…
        </p>
      ) : (
        <ul className="collection-list">
          {loans.map((l) => (
            <LoanCard key={l.id} loan={l} canManage={canManage} onReturn={giveBack} />
          ))}
        </ul>
      )}
      {loans && !loans.length && <p className="muted">Aucun prêt en cours.</p>}
    </section>
  );
};
