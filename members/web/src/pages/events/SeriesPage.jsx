import { useEffect, useState } from "react";
import { Link } from "react-router";
import { eventsApi } from "../../lib/api";
import { SeriesForm } from "./SeriesForm";
import { WEEKDAYS } from "./format";

const dateLabel = (iso) => new Date(`${iso}T12:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

const SeriesCard = ({ series, venues, onSaved }) => {
  const [editing, setEditing] = useState(false);
  const save = async (changes) => {
    onSaved((await eventsApi.updateSeries(series.id, changes)).series);
    setEditing(false);
  };
  return (
    <li className="card">
      <h2>{series.title}</h2>
      {editing ? (
        <SeriesForm series={series} venues={venues} onSubmit={save} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <p>
            Chaque {WEEKDAYS[series.weekday - 1]}, {series.startTime.replace(":", "h")} – {series.endTime.replace(":", "h")}
            {series.venue && ` · ${series.venue.name}`}
          </p>
          <p className="muted small">
            Du {dateLabel(series.startsOn)} au {dateLabel(series.endsOn)} · {series.upcoming} séance(s) à venir
          </p>
          <div className="form-actions start">
            <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing(true)}>
              Modifier
            </button>
          </div>
        </>
      )}
    </li>
  );
};

/**
 * Répétitions régulières (meneurs et bureau) : un modèle génère une séance par semaine.
 */
export const SeriesPage = () => {
  const [series, setSeries] = useState(null);
  const [venues, setVenues] = useState([]);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    eventsApi.series().then((d) => setSeries(d.series));
    eventsApi.venues().then((d) => setVenues(d.venues));
  }, []);

  const create = async (data) => {
    const res = await eventsApi.createSeries(data);
    setSeries((list) => [...list, res.series]);
    setNotice(`${res.created} séance(s) ajoutée(s) à l'agenda.`);
  };
  const replace = (saved) => setSeries((list) => list.map((s) => (s.id === saved.id ? saved : s)));

  return (
    <section>
      <Link to="/agenda" className="back-link">
        ← Agenda
      </Link>
      <h1>Répétitions régulières</h1>
      <p className="muted small">
        Chaque modèle ajoute une séance par semaine à l'agenda. Le modifier met à jour les séances à venir, sauf celles déjà
        modifiées à la main. Pour sauter une séance, annulez-la depuis l'agenda.
      </p>

      {!series && (
        <p className="muted" role="status">
          Chargement…
        </p>
      )}
      <ul className="series-list">
        {series?.map((s) => (
          <SeriesCard key={s.id} series={s} venues={venues} onSaved={replace} />
        ))}
      </ul>

      <div className="card">
        <h2>Nouvelle répétition régulière</h2>
        {notice && (
          <p className="notice success" role="status">
            {notice}
          </p>
        )}
        <SeriesForm venues={venues} onSubmit={create} />
      </div>
    </section>
  );
};
