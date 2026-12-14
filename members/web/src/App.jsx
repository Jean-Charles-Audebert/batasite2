import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { SessionProvider, useSession } from "./lib/session";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { DemoPage } from "./pages/DemoPage";
import { TrombiPage } from "./pages/TrombiPage";
import { MemberPage } from "./pages/MemberPage";
import { MyProfilePage } from "./pages/MyProfilePage";
import { MyClaimsPage } from "./pages/MyClaimsPage";
import { InstrumentsPage } from "./pages/instruments/InstrumentsPage";
import { InstrumentPage } from "./pages/instruments/InstrumentPage";
import { ReportWizard } from "./pages/repairs/ReportWizard";
import { RepairsPage } from "./pages/repairs/RepairsPage";
import { RepairPage } from "./pages/repairs/RepairPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { LightsPage } from "./pages/lights/LightsPage";
import { LightPage } from "./pages/lights/LightPage";
import { AdminMembersPage } from "./pages/admin/AdminMembersPage";
import { DashboardPage } from "./pages/admin/DashboardPage";
import { AdminMemberPage } from "./pages/admin/AdminMemberPage";
import { SeasonsPage } from "./pages/admin/SeasonsPage";
import { AuditLogPage } from "./pages/admin/AuditLogPage";
import { ActivityPage } from "./pages/admin/ActivityPage";
import { RolesPage } from "./pages/admin/RolesPage";
import { ActivatePage, ForgotPage } from "./pages/AccountPages";
import { AgendaPage } from "./pages/events/AgendaPage";
import { EventPage } from "./pages/events/EventPage";
import { NewEventPage } from "./pages/events/NewEventPage";
import { VenuesPage } from "./pages/events/VenuesPage";
import { SeriesPage } from "./pages/events/SeriesPage";
import { StatsPage } from "./pages/events/StatsPage";
import { CalendarSubscribePage } from "./pages/events/CalendarSubscribePage";
import { CostumesPage } from "./pages/costumes/CostumesPage";
import { CollectionPage } from "./pages/costumes/CollectionPage";
import { LoansPage } from "./pages/costumes/LoansPage";
import { OutfitsPage } from "./pages/costumes/OutfitsPage";
import { CostumesOverviewPage } from "./pages/costumes/CostumesOverviewPage";
import { TreasurySettingsPage } from "./pages/treasury/TreasurySettingsPage";
import { EntriesPage } from "./pages/treasury/EntriesPage";
import { SummaryPage } from "./pages/treasury/SummaryPage";
import { AccountsPage } from "./pages/treasury/AccountsPage";
import { PrestationsPage } from "./pages/treasury/PrestationsPage";
import { ClaimsPage } from "./pages/treasury/ClaimsPage";
import { ClientsPage } from "./pages/tour/ClientsPage";
import { ClientPage } from "./pages/tour/ClientPage";
import { QuotesPage } from "./pages/tour/QuotesPage";
import { QuotePage } from "./pages/tour/QuotePage";
import { OrganizationPage } from "./pages/tour/OrganizationPage";
import { InvoicesPage } from "./pages/tour/InvoicesPage";
import { InvoicePage } from "./pages/tour/InvoicePage";

// Pages réservées aux membres connectés
const Protected = ({ children }) => {
  const { member, status, demoEnabled } = useSession();
  if (status === "loading") {
    return (
      <div className="splash" role="status">
        Chargement…
      </div>
    );
  }
  if (!member) return <Navigate to={demoEnabled ? "/demo" : "/connexion"} replace />;
  return children;
};

// Pages réservées à une permission (l'API vérifie aussi, ceci évite d'afficher une page vide)
const RequirePermission = ({ permission, children }) => {
  const { can } = useSession();
  const allowed = Array.isArray(permission) ? permission.some(can) : can(permission);
  return allowed ? children : <Navigate to="/" replace />;
};

// Accès à l'espace de gestion
const ADMIN = ["members.read_private", "dues.manage", "roles.manage", "seasons.manage"];
const adminRoute = (element) => <RequirePermission permission={ADMIN}>{element}</RequirePermission>;

export const App = () => (
  <SessionProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/connexion" element={<LoginPage />} />
        <Route path="/demo" element={<DemoPage />} />
        <Route path="/activer" element={<ActivatePage />} />
        <Route path="/mot-de-passe-oublie" element={<ForgotPage />} />
        <Route
          element={
            <Protected>
              <Layout />
            </Protected>
          }
        >
          <Route index element={<TrombiPage />} />
          <Route path="membres/:id" element={<MemberPage />} />
          <Route path="moi" element={<MyProfilePage />} />
          <Route path="moi/defraiements" element={<MyClaimsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="gestion" element={adminRoute(<DashboardPage />)} />
          <Route path="gestion/membres" element={adminRoute(<AdminMembersPage />)} />
          <Route path="gestion/membres/nouveau" element={adminRoute(<AdminMemberPage />)} />
          <Route path="gestion/membres/:id" element={adminRoute(<AdminMemberPage />)} />
          <Route path="gestion/saisons" element={adminRoute(<SeasonsPage />)} />
          <Route path="gestion/roles" element={adminRoute(<RolesPage />)} />
          <Route
            path="gestion/journal"
            element={
              <RequirePermission permission="audit.read">
                <AuditLogPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/journal/:view"
            element={
              <RequirePermission permission="audit.read">
                <ActivityPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tresorerie"
            element={
              <RequirePermission permission="treasury.read">
                <EntriesPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tresorerie/bilan"
            element={
              <RequirePermission permission="treasury.read">
                <SummaryPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tresorerie/comptes"
            element={
              <RequirePermission permission="treasury.read">
                <AccountsPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tour"
            element={
              <RequirePermission permission="tour.read">
                <ClientsPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tour/devis"
            element={
              <RequirePermission permission="tour.read">
                <QuotesPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tour/factures"
            element={
              <RequirePermission permission="tour.read">
                <InvoicesPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tour/factures/:id"
            element={
              <RequirePermission permission="tour.read">
                <InvoicePage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tour/association"
            element={
              <RequirePermission permission="tour.read">
                <OrganizationPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tour/devis/:id"
            element={
              <RequirePermission permission="tour.read">
                <QuotePage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tour/clients/:id"
            element={
              <RequirePermission permission="tour.read">
                <ClientPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tresorerie/defraiements"
            element={
              <RequirePermission permission="treasury.read">
                <ClaimsPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tresorerie/prestations"
            element={
              <RequirePermission permission="treasury.read">
                <PrestationsPage />
              </RequirePermission>
            }
          />
          <Route
            path="gestion/tresorerie/reglages"
            element={
              <RequirePermission permission="treasury.read">
                <TreasurySettingsPage />
              </RequirePermission>
            }
          />
          <Route path="agenda" element={<AgendaPage />} />
          <Route path="agenda/nouveau" element={<NewEventPage />} />
          <Route
            path="agenda/lieux"
            element={
              <RequirePermission permission="events.manage">
                <VenuesPage />
              </RequirePermission>
            }
          />
          <Route
            path="agenda/repetitions"
            element={
              <RequirePermission permission="events.manage">
                <SeriesPage />
              </RequirePermission>
            }
          />
          <Route path="agenda/statistiques" element={<StatsPage />} />
          <Route path="agenda/abonnement" element={<CalendarSubscribePage />} />
          <Route path="agenda/:id" element={<EventPage />} />
          <Route path="costumes" element={<CostumesPage />} />
          <Route path="costumes/prets" element={<LoansPage />} />
          <Route path="costumes/dotations" element={<OutfitsPage />} />
          <Route
            path="costumes/suivi"
            element={
              <RequirePermission permission="costumes.manage">
                <CostumesOverviewPage />
              </RequirePermission>
            }
          />
          <Route path="costumes/:id" element={<CollectionPage />} />
          <Route path="signaler" element={<ReportWizard />} />
          <Route path="signaler/:instrumentId" element={<ReportWizard />} />
          <Route path="reparations/:id" element={<RepairPage />} />
          <Route
            path="lumieres"
            element={
              <RequirePermission permission="instruments.read">
                <LightsPage />
              </RequirePermission>
            }
          />
          <Route
            path="lumieres/:id"
            element={
              <RequirePermission permission="instruments.read">
                <LightPage />
              </RequirePermission>
            }
          />
          <Route
            path="reparations"
            element={
              <RequirePermission permission="instruments.read">
                <RepairsPage />
              </RequirePermission>
            }
          />
          <Route
            path="instruments"
            element={
              <RequirePermission permission="instruments.read">
                <InstrumentsPage />
              </RequirePermission>
            }
          />
          <Route
            path="instruments/:id"
            element={
              <RequirePermission permission="instruments.read">
                <InstrumentPage />
              </RequirePermission>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </SessionProvider>
);
