import { Fragment, useState, useCallback } from "react";
import { useSite } from "../hooks/useSite";
import { useMedia } from "../hooks/useMedia";
import { useConsent } from "../hooks/useConsent";
import { YouTubeEmbed } from "../components/YouTubeEmbed";
import { ConsentBanner } from "../components/ConsentBanner";
import { ContactModal } from "../components/ContactModal";
import { LegalModal } from "../components/LegalModal";
import { LEGAL_COMPLETE } from "../config/legal";
import { SocialLinks, SectionLinks } from "../components/SocialLinks";
import { AnimatedImage } from "../components/AnimatedImage";
import "./PublicPage.css";

// Séparateur animé entre deux sections (décoratif)
const Separator = ({ name }) => (
  <div className="separator" aria-hidden="true">
    <AnimatedImage name={name} width={1279} height={90} />
  </div>
);

export const PublicPage = () => {
  const { site, loading, error } = useSite();
  const { getMediaUrl, placeholder } = useMedia();
  const { reset: resetConsent } = useConsent();
  const [isContactOpen, setIsContactOpen] = useState(false);
  const openContact = useCallback(() => setIsContactOpen(true), []);
  const closeContact = useCallback(() => setIsContactOpen(false), []);
  const [isLegalOpen, setIsLegalOpen] = useState(false);
  const closeLegal = useCallback(() => setIsLegalOpen(false), []);

  if (loading) return <div className="loading" role="status">Chargement...</div>;
  if (error) return <div className="error" role="alert">Erreur : {error}</div>;
  if (!site) return <div className="error" role="alert">Aucun contenu disponible</div>;

  const sections = site.sections || [];

  const renderSection = (section) => {
    const settings = section.settings || {};

    switch (section.type) {
      case "hero": {
        const logoUrl = getMediaUrl(settings.logoMediaId);
        const backgroundUrl = getMediaUrl(settings.backgroundMediaId);
        return (
          <header className="section hero-section">
            <div
              className="hero-background"
              style={{
                backgroundImage: backgroundUrl
                  ? `url(${backgroundUrl})`
                  : "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
                backgroundSize: "cover",
                backgroundPosition: "center",
              }}
            >
              <div className="hero-overlay" />
              <div className="hero-content">
                <h1 className={`hero-title ${logoUrl ? "has-logo" : ""}`}>
                  {logoUrl ? (
                    <img src={logoUrl} alt="Batala La Rochelle" className="hero-logo" />
                  ) : (
                    "Batala La Rochelle"
                  )}
                </h1>

                <nav className="hero-nav" aria-label="Navigation principale">
                  <SectionLinks />
                  <button
                    type="button"
                    className="nav_link"
                    id="contact-button"
                    aria-haspopup="dialog"
                    aria-controls="contact-modal"
                    onClick={openContact}
                  >
                    Contact
                  </button>
                </nav>
                <SocialLinks className="hero-social" onContact={openContact} />
              </div>
            </div>
          </header>
        );
      }

      case "presentation":
        return (
          <>
            <section className="section presentation-section" aria-labelledby="presentation-title">
              <div className="container">
                <img
                  className="presentation-img"
                  src="/pres_deco-1600.webp"
                  srcSet="/pres_deco-800.webp 800w, /pres_deco-1600.webp 1600w"
                  sizes="(max-width: 1300px) min(100vw, 600px), 42vw"
                  width={1600}
                  height={855}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <div className="text-content">
                  <h2 id="presentation-title">Batala La Rochelle</h2>
                  {settings.text?.map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>
              </div>
            </section>
            <div className="separator pres-bg" aria-hidden="true">
              <img src="/FOOTER.svg" alt="" loading="lazy" />
            </div>
          </>
        );

      case "events":
        return (
          <>
            <section className="section events-section" id="events" aria-labelledby="events-title">
              <div className="container">
                <h2 id="events-title">Événements</h2>
                <div className="events-grid">
                  {settings.events?.map((event) => {
                    if (!event.visible) return null;
                    // Sans image (ou image supprimée) : visuel « À venir »
                    const imageUrl = getMediaUrl(event.mediaId) || placeholder?.url;
                    return (
                      <article key={event.id} className="event-card">
                        {imageUrl && (
                          <img src={imageUrl} alt="" className="event-image" loading="lazy" decoding="async" />
                        )}
                        <h3>{event.title}</h3>
                        <p>{event.description}</p>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>
            <Separator name="separator_red" />
          </>
        );

      case "mundo":
        return (
          <>
            <section className="section mundo-section" id="mundo" aria-labelledby="mundo-title">
              <div className="container">
                <div className="media" aria-hidden="true">
                  <AnimatedImage name="globe" width={1000} height={1000} />
                </div>
                <div className="text-content">
                  <h2 id="mundo-title">Mundo Batala</h2>
                  {settings.text?.map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>
              </div>
            </section>
            <Separator name="separator_black" />
          </>
        );

      case "gallery":
        return (
          <section className="section gallery-section" id="gallery" aria-labelledby="gallery-title">
            <div className="container">
              <h2 id="gallery-title">Galerie</h2>
              <div className="gallery-grid">
                {settings.images?.map((img) => {
                  const url = getMediaUrl(img.mediaId);
                  if (!img.visible || !url) return null;
                  return (
                    <a
                      key={img.id}
                      className="gallery-item"
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${img.alt || "Photo"} (agrandir dans un nouvel onglet)`}
                    >
                      <img src={url} alt={img.alt || ""} loading="lazy" decoding="async" />
                    </a>
                  );
                })}
              </div>
              <div className="videos-grid">
                {settings.videos?.map(
                  (video) =>
                    video.visible && (
                      <div key={video.id} className="video-item">
                        <YouTubeEmbed url={video.src} title={video.title} />
                      </div>
                    )
                )}
              </div>
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  return (
    <>
      <div className="public-page">
        <main>
          {sections.map((section) =>
            section.visible ? <Fragment key={section.id}>{renderSection(section)}</Fragment> : null
          )}
        </main>

        <ContactModal open={isContactOpen} onClose={closeContact} />
        <LegalModal
          open={isLegalOpen}
          onClose={closeLegal}
          onManageCookies={() => {
            setIsLegalOpen(false);
            resetConsent();
          }}
        />

        <footer className="footer">
          <img src="/FOOTER.svg" alt="" className="footer-background" loading="lazy" />
          <div className="container">
            <nav className="footer-nav" aria-label="Navigation de pied de page">
              <SectionLinks />
            </nav>

            <div className="contact" id="contact">
              <button
                type="button"
                className="btn-contact-modal"
                aria-haspopup="dialog"
                aria-controls="contact-modal"
                onClick={openContact}
              >
                Contact
              </button>
            </div>
            <SocialLinks className="footer-social" />
          </div>
        </footer>
        <div className="copyright">
          <p>
            © {new Date().getFullYear()} &nbsp;|&nbsp; Gros-oeuvre :&nbsp;
            <a href="https://caixadev.dev" target="_blank" rel="noopener noreferrer">
              caixaDev
            </a>
            &nbsp;|&nbsp; Déco :&nbsp;
            <a href="https://motionfab.fr/" target="_blank" rel="noopener noreferrer">
              motionFab
            </a>
            &nbsp;|&nbsp;
            {/* Affiché seulement une fois les informations de l'association complétées (config/legal.js) */}
            {LEGAL_COMPLETE && (
              <>
                <button type="button" className="consent-reopen" onClick={() => setIsLegalOpen(true)}>
                  Mentions légales
                </button>
                &nbsp;|&nbsp;
              </>
            )}
            <button type="button" className="consent-reopen" onClick={resetConsent}>
              Cookies
            </button>
          </p>
        </div>
      </div>
      <ConsentBanner />
    </>
  );
};
