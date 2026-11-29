import { useSession } from "../lib/session";
import { Avatar, MemberBadges } from "../components/Identity";

const PERMISSION_LABELS = {
  "members.read_private": "Voir les coordonnées masquées, cotisations et cautions",
  "members.manage": "Gérer les fiches des membres",
  "members.delete": "Supprimer définitivement des données",
  "dues.manage": "Gérer cotisations et cautions",
  "seasons.manage": "Gérer les saisons",
  "roles.manage": "Gérer rôles et commissions",
  "instruments.read": "Consulter instruments, réparations et matériel lumière",
  "instruments.manage": "Gérer instruments, attributions, réparations et matériel lumière",
  "repairs.notify": "Recevoir les signalements",
};

/**
 * Accueil (étape 0) : le trombinoscope arrive à l'étape 1.
 * En attendant, présente le profil connecté et ses droits, utile pour tester les profils de démo.
 */
export const HomePage = () => {
  const { member } = useSession();

  return (
    <section className="home">
      <div className="welcome">
        <Avatar member={member} size={72} />
        <div>
          <h1>Bonjour {member.displayName} 👋</h1>
          <MemberBadges member={member} />
        </div>
      </div>

      <div className="card">
        <h2>Ce que vous pouvez faire</h2>
        <ul className="checklist">
          <li>Consulter le trombinoscope et les profils</li>
          <li>Modifier votre profil et choisir ce que les autres voient</li>
          <li>Signaler un problème sur votre instrument</li>
          {member.permissions.map((p) => (
            <li key={p}>{PERMISSION_LABELS[p] || p}</li>
          ))}
        </ul>
      </div>

      <div className="card muted-card">
        <h2>Bientôt</h2>
        <p>Le trombinoscope, par pupitre, arrive dans la prochaine version du prototype.</p>
      </div>
    </section>
  );
};
