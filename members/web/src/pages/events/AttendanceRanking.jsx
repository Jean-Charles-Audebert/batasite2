import { useEffect, useState } from "react";
import { Link } from "react-router";
import { eventsApi } from "../../lib/api";
import { Avatar } from "../../components/Identity";

const RankingList = ({ title, members, held }) => (
  <>
    <h3>{title}</h3>
    <ol className="ranking-list">
      {members.map((m) => (
        <li key={m.id}>
          <Link to={`/membres/${m.id}`} className="ranking-row">
            <Avatar member={m} size={36} />
            <span className="ranking-name">
              {m.name}
              <span className="muted small">
                {m.repetitions}/{held.repetitions} répét. · {m.prestations}/{held.prestations} presta.
              </span>
            </span>
            <strong>{m.rate} %</strong>
          </Link>
        </li>
      ))}
    </ol>
  </>
);

/**
 * Classement des adhérents de la saison, pour les meneurs et le bureau : les 5 ou 10 plus présents et moins
 * présents aux répétitions et prestations tenues ; chaque nom mène au profil et à ses présences détaillées.
 */
export const AttendanceRanking = () => {
  const [count, setCount] = useState(5);
  const [data, setData] = useState(null);

  useEffect(() => {
    eventsApi
      .ranking(count)
      .then(setData)
      .catch(() => setData(null));
  }, [count]);

  if (!data?.members) return null;
  return (
    <div className="card">
      <div className="card-head">
        <h2>Présences des adhérents</h2>
        <div className="segmented" role="group" aria-label="Nombre de membres">
          {[5, 10].map((n) => (
            <button key={n} type="button" className={count === n ? "active" : ""} onClick={() => setCount(n)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <RankingList title="Les plus présents" members={data.top} held={data.held} />
      {data.bottom.length > 0 && <RankingList title="Les moins présents" members={data.bottom} held={data.held} />}
      <p className="muted small">
        {data.members} adhérents de la saison, sur les répétitions et prestations tenues. Visible uniquement par les meneurs et le
        bureau.
      </p>
    </div>
  );
};
