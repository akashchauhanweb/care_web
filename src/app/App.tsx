// HashRouter so the single-file build works when opened straight from disk.
import { HashRouter, Routes, Route, useLocation } from "react-router";
import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { TooltipProvider } from "@/components/ui/overlay";
import { Toaster } from "@/components/ui/toaster";
import { SessionProvider } from "./session";
import { RequirePassenger, RequireStaff, Gate } from "./guards";
import { DataProvider } from "./data";
import { StaffShell, PortalShell } from "./shells";
import { allStaffItems } from "./nav";
import { DesignSystemPage } from "@/pages/system/DesignSystemPage";
import { ComingSoon, NotFoundPage } from "@/pages/system/StatusPages";
import { LandingPage } from "@/pages/public/LandingPage";
import { AdminDashboard } from "@/pages/staff/admin/AdminDashboard";
import { StaffAccounts } from "@/pages/staff/admin/StaffAccounts";
import { PassengerLogins } from "@/pages/staff/admin/PassengerLogins";
import { EntertainmentPage, PackagesPage, PortsPage, StateroomTypesPage } from "@/pages/staff/admin/Catalogs";
import { ShipBuilderPage, ShipsPage } from "@/pages/staff/admin/Ships";
import { InsightsPage } from "@/pages/staff/admin/Insights";
import { AuditLogPage } from "@/pages/staff/admin/AuditLog";
import { TripsPage } from "@/pages/staff/planner/Trips";
import { TripEditorPage } from "@/pages/staff/planner/TripEditor";
import { CabinPricingPage } from "@/pages/staff/planner/CabinPricing";
import { BookingDashboard, CheckInPage, GroupsPage, PassengersPage } from "@/pages/staff/booking/BookingPages";
import { GroupWorkspacePage } from "@/pages/staff/booking/GroupWorkspace";
import { NewBookingPage } from "@/pages/staff/booking/NewBooking";
import { CabinPage, EntertainmentPage as PortalEntertainmentPage, MyVoyagePage, PackagesPage as PortalPackagesPage, ProfilePage, StatementPage, WalletPage } from "@/pages/portal/PortalPages";
import { useSession } from "./session";
import type { ReactNode } from "react";
import { LoginPage } from "@/pages/public/LoginPage";
import { SignUpPage } from "@/pages/public/SignUpPage";
import { SetPasswordPage } from "@/pages/public/SetPasswordPage";
import { ForgotPasswordPage } from "@/pages/public/ForgotPasswordPage";
import { VoyageDetailPage, VoyagesPage } from "@/pages/public/ExplorePages";
import { BookingWizard } from "@/pages/public/BookingWizard";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

const rel = (to: string, base: string) => to.slice(base.length + 1);

/** Built screens by nav path. Anything not listed shows its placeholder. */
const SCREENS: Record<string, ReactNode> = {
  "/staff/accounts/staff": <StaffAccounts />,
  "/staff/accounts/passengers": <PassengerLogins />,
  "/staff/catalogs/ports": <PortsPage />,
  "/staff/catalogs/stateroom-types": <StateroomTypesPage />,
  "/staff/catalogs/entertainment": <EntertainmentPage />,
  "/staff/catalogs/packages": <PackagesPage />,
  "/staff/ships": <ShipsPage />,
  "/staff/trips": <TripsPage />,
  "/staff/pricing": <CabinPricingPage />,
  "/staff/bookings/new": <NewBookingPage />,
  "/staff/passengers": <PassengersPage />,
  "/staff/groups": <GroupsPage />,
  "/staff/check-in": <CheckInPage />,
  "/staff/insights": <InsightsPage />,
  "/staff/audit": <AuditLogPage />,
};

function StaffHome() {
  const { session } = useSession();
  return session?.role === "ADMIN" ? <AdminDashboard /> : <BookingDashboard />;
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <SessionProvider>
          <HashRouter>
            <ScrollToTop />
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/voyages" element={<VoyagesPage />} />
              <Route path="/voyages/:tripId" element={<VoyageDetailPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignUpPage />} />
              <Route path="/set-password" element={<SetPasswordPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/book/:tripId" element={<RequirePassenger><BookingWizard /></RequirePassenger>} />
              <Route path="/design-system" element={<DesignSystemPage />} />

              <Route path="/staff" element={<RequireStaff><DataProvider><StaffShell /></DataProvider></RequireStaff>}>
                {allStaffItems.map((i) => i.to === "/staff"
                  ? <Route key={i.to} index element={<StaffHome />} />
                  : <Route key={i.to} path={rel(i.to, "/staff")} element={<Gate cap={i.cap} label={i.label}>{SCREENS[i.to] ?? <ComingSoon item={i} />}</Gate>} />)}
                <Route path="ships/:shipId" element={<Gate cap="manageShips" label="Ship builder"><ShipBuilderPage /></Gate>} />
                <Route path="groups/:groupId" element={<Gate cap="book" label="Group workspace"><GroupWorkspacePage /></Gate>} />
                <Route path="trips/new" element={<Gate cap="manageTrips" label="Trip editor"><TripEditorPage /></Gate>} />
                <Route path="trips/:tripId" element={<Gate cap="manageTrips" label="Trip editor"><TripEditorPage /></Gate>} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              <Route path="/portal" element={<RequirePassenger><PortalShell /></RequirePassenger>}>
                {/* Explore and booking are the public pages (/voyages, /book); the portal links out to them. */}
                <Route index element={<MyVoyagePage />} />
                <Route path="cabin" element={<CabinPage />} />
                <Route path="packages" element={<PortalPackagesPage />} />
                <Route path="entertainment" element={<PortalEntertainmentPage />} />
                <Route path="statement" element={<StatementPage />} />
                <Route path="wallet" element={<WalletPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              <Route path="*" element={<NotFoundPage standalone />} />
            </Routes>
          </HashRouter>
          <Toaster />
        </SessionProvider>
      </TooltipProvider>
    </MotionConfig>
  );
}
