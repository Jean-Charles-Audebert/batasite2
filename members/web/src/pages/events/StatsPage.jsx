import { useEffect, useState } from "react";
import { Link } from "react-router";
import { eventsApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AttendanceRanking } from "./AttendanceRanking";

const decimal = (n) => (n == null ? "—" : n.toLocaleString("fr-FR"));

/**
 * Récap de la saison pour le groupe : événements tenus et annulés, présents en moyenne, et par pupitre ;
 * pour les meneurs et le bureau, le classement des adhérents par présence.
 */
export const StatsPage = () => {
  const { can } = useSession();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    eventsApi
      .stats()
      .then(setStats)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section>
      <Link to="/agenda" className="back-link">
        ← Agenda
      </Link>
      <h1>Statistiques {stats?.season}</h1>
      {error && <p className="form-error">{error}</p>}
      {!stats && !error && (
        <p className="muted" role="status">
          Chargement…
        </p>
      )}
      {stats && (
        <>
          <div className="card">
            <h2>Événements</h2>
            <table className="stats-table">
              <thead>
                <tr>
                  <th scope="col">Catégorie</th>
                  <th scope="col">Tenus</th>
                  <th scope="col">Annulés</th>
                  <th scope="col">Présents en moyenne</th>
                </tr>
              </thead>
              <tbody>
                {stats.categories.map((c) => (
                  <tr key={c.key}>
                    <th scope="row">{c.label}</th>
                    <td>{c.held}</td>
                    <td>{c.cancelled}</td>
                    <td>{decimal(c.averagePresent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card">
            <h2>Par pupitre</h2>
            <p className="muted small">Joueurs présents en moyenne par événement.</p>
            <table className="stats-table">
              <thead>
                <tr>
                  <th scope="col">Pupitre</th>
                  <th scope="col">Répétitions</th>
                  <th scope="col">Prestations</th>
                </tr>
              </thead>
              <tbody>
                {stats.pupitres.repetition.map((p, i) => (
                  <tr key={p.key}>
                    <th scope="row">{p.label}</th>
                    <td>{decimal(p.average)}</td>
                    <td>{decimal(stats.pupitres.prestation[i].average)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {can("events.manage") && <AttendanceRanking />}
          <p className="muted small">
            Événements passés et confirmés de la saison, d'après les présences corrigées par les meneurs et le bureau.
          </p>
        </>
      )}
    </section>
  );
};
