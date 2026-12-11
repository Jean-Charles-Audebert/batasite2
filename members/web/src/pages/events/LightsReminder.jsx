// Rappel des lumières aux instruments, quand la prestation finit à la nuit (ou que le bureau l'a demandé)
export const LIGHTS_MESSAGE =
  "Pensez à apporter les lumières des instruments et à charger les batteries. Testez si tout fonctionne correctement";

export const LightsReminder = ({ event }) =>
  event.instrumentLights?.needed && event.status !== "annule" ? (
    <p className="notice demo" role="note">
      💡 {LIGHTS_MESSAGE}
    </p>
  ) : null;
