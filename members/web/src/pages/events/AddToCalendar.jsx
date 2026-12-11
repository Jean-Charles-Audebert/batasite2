import { calendarApi } from "../../lib/api";

/**
 * « Ajouter à mon agenda » : ouvre le fichier .ics de l'événement, que le téléphone propose d'ajouter
 * à son agenda. La session est d'abord renouvelée si besoin (un simple lien ne le ferait pas).
 */
export const AddToCalendar = ({ eventId }) => {
  const open = async () => {
    await calendarApi.status().catch(() => {});
    window.location.assign(calendarApi.eventFileUrl(eventId));
  };
  return (
    <button type="button" className="btn btn-secondary btn-small add-calendar" onClick={open}>
      📅 Ajouter à mon agenda
    </button>
  );
};
