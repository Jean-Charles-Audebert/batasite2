import { useState } from "react";
import { useConsent } from "../hooks/useConsent";
import "./Consent.css";

// Extrait l'identifiant d'une URL YouTube (watch, youtu.be, embed, shorts)
const getYoutubeId = (url) => {
  if (!url) return null;
  const match = String(url).match(
    /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? match[1] : null;
};

/**
 * Vidéo YouTube chargée seulement avec l'accord du visiteur.
 * Sans accord : une vignette locale (aucune requête vers YouTube).
 * Un clic sur « Lire » vaut accord pour cette vidéo et la lance directement.
 */
export const YouTubeEmbed = ({ url, title }) => {
  const { youtubeAllowed, acceptYoutube } = useConsent();
  const [playNow, setPlayNow] = useState(false);
  const id = getYoutubeId(url);

  if (!id) return null;

  if (youtubeAllowed || playNow) {
    const autoplay = playNow ? "?autoplay=1" : "";
    return (
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${id}${autoplay}`}
        title={title || "Vidéo YouTube"}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        loading="lazy"
      />
    );
  }

  return (
    <div className="yt-facade">
      <button
        type="button"
        className="yt-play"
        onClick={() => setPlayNow(true)}
        aria-label={`Lire la vidéo « ${title || "YouTube"} » (chargement depuis YouTube)`}
      >
        <svg viewBox="0 0 68 48" width="68" height="48" aria-hidden="true">
          <path d="M66.5 7.7a8.5 8.5 0 0 0-6-6C55.3.3 34 .3 34 .3s-21.3 0-26.5 1.4a8.5 8.5 0 0 0-6 6C.1 12.9.1 24 .1 24s0 11.1 1.4 16.3a8.5 8.5 0 0 0 6 6C12.7 47.7 34 47.7 34 47.7s21.3 0 26.5-1.4a8.5 8.5 0 0 0 6-6c1.4-5.2 1.4-16.3 1.4-16.3s0-11.1-1.4-16.3z" fill="#e00" />
          <path d="M45 24 27 14v20z" fill="#fff" />
        </svg>
      </button>
      <p className="yt-title">{title}</p>
      <p className="yt-notice">
        La lecture charge la vidéo depuis YouTube, qui peut déposer des traceurs.{" "}
        <button type="button" className="yt-always" onClick={acceptYoutube}>
          Toujours autoriser YouTube
        </button>
      </p>
    </div>
  );
};
