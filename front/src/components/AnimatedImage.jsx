/**
 * Animation décorative en WebP animé (ex-animations Lottie, mêmes images à 30 i/s).
 * - chargée seulement à l'approche de l'écran (loading="lazy")
 * - image fixe si le visiteur a demandé moins d'animations (sans JavaScript)
 * - width/height réservent la place : pas de saut de mise en page au chargement
 */
export const AnimatedImage = ({ name, width, height, className = "" }) => (
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcSet={`/anim/${name}_static.webp`} />
    <img
      src={`/anim/${name}.webp`}
      alt=""
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      className={`anim ${className}`}
    />
  </picture>
);
