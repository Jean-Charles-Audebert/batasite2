import { Fragment, useState, useCallback } from "react";
import Lottie from "lottie-react";
import { useSite } from "../hooks/useSite";
import { useMedia } from "../hooks/useMedia";
import { useConsent } from "../hooks/useConsent";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import separatorRedAnimation from "../../public/separator_red.json";
import separatorBlackAnimation from "../../public/separator_black.json";
import globeAnimation from "../../public/globe.json";
import { YouTubeEmbed } from "../components/YouTubeEmbed";
import { ConsentBanner } from "../components/ConsentBanner";
import { ContactModal } from "../components/ContactModal";
import { SocialLinks, SectionLinks } from "../components/SocialLinks";
import "./PublicPage.css";

// Animation décorative : figée si le visiteur a demandé moins d'animations
const Animation = ({ data, reducedMotion }) => (
  <Lottie
    animationData={data}
    loop={!reducedMotion}
    autoplay={!reducedMotion}
    style={{ width: "100%", height: "auto" }}
    aria-hidden="true"
  />
);

const Separator = ({ data, reducedMotion }) => (
  <div className="separator" aria-hidden="true">
    <Animation data={data} reducedMotion={reducedMotion} />
  </div>
);

export const PublicPage = () => {
  const { site, loading, error } = useSite();
  const { getMediaUrl, placeholder } = useMedia();
  const { reset: resetConsent } = useConsent();
  const reducedMotion = usePrefersReducedMotion();
  const [isContactOpen, setIsContactOpen] = useState(false);
  const openContact = useCallback(() => setIsContactOpen(true), []);
  const closeContact = useCallback(() => setIsContactOpen(false), []);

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
                <img className="presentation-img" src="/pres_deco.png" alt="" loading="lazy" decoding="async" />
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
            <Separator data={separatorRedAnimation} reducedMotion={reducedMotion} />
          </>
        );

      case "mundo":
        return (
          <>
            <section className="section mundo-section" id="mundo" aria-labelledby="mundo-title">
              <div className="container">
                <div className="media" aria-hidden="true">
                  <Animation data={globeAnimation} reducedMotion={reducedMotion} />
                </div>
                <div className="text-content">
                  <h2 id="mundo-title">Mundo Batala</h2>
                  {settings.text?.map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>
              </div>
            </section>
            <Separator data={separatorBlackAnimation} reducedMotion={reducedMotion} />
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
