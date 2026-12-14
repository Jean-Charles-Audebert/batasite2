import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { membersApi } from "../lib/api";
import { useSession } from "../lib/session";

/**
 * Première connexion : explique qui voit quoi (RGPD), puis propose de régler son profil.
 */
export const Onboarding = () => {
  const { member, reload } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const firstButton = useRef(null);

  useEffect(() => {
    if (member && !member.onboardingDone) firstButton.current?.focus();
  }, [member]);

  if (!member || member.onboardingDone) return null;

  const done = async (goToProfile) => {
    setBusy(true);
    try {
      await membersApi.onboardingDone();
      await reload();
      if (goToProfile) navigate("/moi");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
        <h2 id="onboarding-title">Bienvenue {member.displayName} !</h2>
        <p>Avant de commencer, voici qui voit quoi dans l'application :</p>
        <ul className="checklist">
          <li>
            <strong>Tous les membres</strong> voient votre avatar, votre nom affiché, votre pupitre, votre
            instrument principal et le jour de votre anniversaire.
          </li>
          <li>
            <strong>Vos coordonnées et tailles de costume</strong> sont visibles par les membres, sauf si vous les
            masquez : chaque information a sa case dans votre profil (votre photo, en haut). Masquées, elles restent visibles par les
            responsables (bureau, meneurs).
          </li>
          <li>
            <strong>Votre cotisation et votre caution</strong> ne sont visibles que par vous et les responsables.
          </li>
        </ul>
        <div className="form-actions">
          <button ref={firstButton} type="button" className="btn btn-primary" onClick={() => done(true)} disabled={busy}>
            Régler mon profil
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => done(false)} disabled={busy}>
            Plus tard
          </button>
        </div>
      </div>
    </div>
  );
};
