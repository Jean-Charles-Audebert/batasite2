// Liens vers les réseaux sociaux (en-tête et pied de page)
const LINKS = [
  {
    href: "https://www.facebook.com/batalalarochelle",
    label: "Page Facebook de Batala La Rochelle (nouvel onglet)",
    icon: "fa-facebook",
  },
  {
    href: "https://www.instagram.com/batalalarochelle/",
    label: "Compte Instagram de Batala La Rochelle (nouvel onglet)",
    icon: "fa-instagram",
  },
  {
    href: "https://www.youtube.com/channel/UC2nkR0cyMLRxYs1yk1ktHgQ",
    label: "Chaîne YouTube de Batala La Rochelle (nouvel onglet)",
    icon: "fa-youtube",
  },
];

export const SocialLinks = ({ className }) => (
  <nav className={className} aria-label="Réseaux sociaux">
    {LINKS.map((link) => (
      <a
        key={link.href}
        href={link.href}
        className="social_link"
        aria-label={link.label}
        target="_blank"
        rel="noopener noreferrer"
      >
        <i className={`fa-brands ${link.icon}`} aria-hidden="true"></i>
      </a>
    ))}
  </nav>
);

// Liens d'ancrage vers les sections de la page
export const SectionLinks = () => (
  <>
    <a href="#events" className="nav_link">
      Agenda
    </a>
    <a href="#mundo" className="nav_link">
      Mundo
    </a>
    <a href="#gallery" className="nav_link">
      Photos
    </a>
  </>
);
