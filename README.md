# CARE Cruise — Web App

React + TypeScript single-page app for the **CARE (Cruise Anytime Recreation
Excellence)** booking system: the public marketing site, sign-in, the staff app
(three roles) and the passenger portal. Built with Vite, React Router (hash
routing), Tailwind CSS v4 and Radix-based UI primitives. It talks to the
`care_backend` API; a deployed build is served from GitHub Pages with the API on
AWS and media on CloudFront.

## Run it

Requires Node and the backend running (`care_backend/run_local.py` on :8000).

```bash
cd care_web
npm install
npm run dev      # Vite dev server (reads VITE_API_BASE from .env)
npm run build    # type-check + vite build → dist/
```

`.env` sets the API base: `VITE_API_BASE=http://localhost:8000` for local dev;
a deployed build points it at the API Gateway URL. Desktop, light mode.

## Demo accounts

The sign-in page has a **Demo accounts** panel that one-click-fills both the
username and password, so the credentials aren't listed here (they aren't kept in
source — they're seeded by `care_backend/scripts/seed_demo_accounts.py`).

| Account | Role / notes |
|---|---|
| `admin@care.test` | Admin — everything |
| `yun.agent` | Staff — trips and bookings |
| `agent1@care.test` | Booking agent — bookings only |
| `ben.okafor43@example.com` | Passenger — CARE Aurora booking |
| `marina.delgado0@example.com` | Passenger — first sign-in (must set a password) |

## How it's wired

Staff screens read an in-memory store (`src/mock/data.ts`) filled once by
`GET /snapshot`. Writes go through `useWrite` (`src/app/use-write.ts`): it calls
the API, reloads the snapshot so every screen re-renders with the server's truth,
and toasts; it also guards double-submits and exposes `pending` for button
spinners. The server is authoritative — client-side rule checks (`src/lib/rules.ts`)
are instant pre-flight only. The passenger portal uses self-scoped `/me/*`
endpoints instead of the store.

## Structure

```
src/main.tsx              App entry; mounts <App/>.
src/app/                  App shell and cross-cutting state:
  App.tsx                   Routes (hash router): public, /login, /staff/*, /portal/*, /design-system.
  shells.tsx                StaffShell (sidebar, command menu ⌘K, account menu) and PortalShell (top nav, voyage switcher, notifications bell).
  session.tsx               Auth/session context (JWT, current user, sign-out).
  guards.tsx                Route guards by role.
  data.tsx / use-write.ts   Snapshot load/reload; the write helper (see above).
  nav.ts                    Sidebar/portal nav definitions and role filtering.
  portal-trip.tsx           Passenger's voyages + the header trip switcher.
src/api/                  Typed API clients: client (fetch + bearer token), snapshot, portal,
                          wallet, insights, audit, auth, payload (camelCase → snake_case for writes).
src/pages/
  public/                 LandingPage (video hero, pinned route, staterooms, deck plan, venues,
                          packages, agent contact form), LoginPage, ForgotPasswordPage,
                          SetPasswordPage, AuthLayout, landing-data, security-questions.
  staff/admin/            AdminDashboard, StaffAccounts, PassengerLogins, Catalogs (ports,
                          stateroom types, entertainment, packages), Ships (list + ship builder,
                          lock/unlock), Insights, AuditLog.
  staff/planner/          Trips, TripEditor (itinerary, ship picker — locked ships only), CabinPricing.
  staff/booking/          BookingPages (desk, passengers, groups list), NewBooking (multi-step
                          wizard; group name is system-assigned), GroupWorkspace (members, cabins
                          and occupancy, packages, entertainment, payments, statement).
  portal/                 PortalPages (my voyage, cabin, packages and dining, entertainment,
                          statement, wallet, profile).
  system/                 StatusPages (404/coming-soon), DesignSystemPage (component showcase at /design-system).
src/components/
  ui/                     Primitives (Radix, adapted from shadcn/ui): button, dialog, sheet,
                          select, overlay (menu/popover/tooltip), table, field, input, tabs, etc.
  domain/                 Route line, deck map, itinerary, bed meter, page header, logo, states.
  booking/                Payment gateway, wallet-charge dialog, passenger drawer, booking parts.
  marketing/              Landing pieces: send-hello, boarding folder, expanded/flick cards,
                          focus reveal, section index, reveal, landing media.
  insights/               Charts for the Insights page.
src/lib/                 cn (class merge), format (dates/money/TODAY), derive (computed values),
                          rules (business rules + role permissions).
src/mock/                types (mirror the AK_ schema, camelCase), data (the in-memory store,
                          filled by /snapshot), store (reactive store + mutate).
src/design-system/       tokens.css (Tailwind @theme), motion.css (dialog/sheet/pop animations).
public/media/            Hero video and landing photos.
```

## Docs

| File | For |
|---|---|
| `docs/design.md` | Design system: tokens, components, states, landing interactions, accessibility |
| `docs/direction.md` | Creative direction: character, voice, imagery, motion |
| `docs/db-assumptions.md` | Columns the UI needs beyond the schema, rules to enforce, derived values, roles |
| `docs/plan.md` / `docs/checklist.md` | Original scope and build phases |
| `brand/logo/README.md` | Logo files and usage |

## Deploy

`npm run build` type-checks and builds `dist/`; a push to `main` publishes it to
GitHub Pages. Set `VITE_API_BASE` to the API Gateway URL for the deployed build.
Because the API and DB are shared, deploy the web and API together when a change
spans both.

## Credits

Components adapted from shadcn/ui and Origin UI (MIT); Motion and Lenis (MIT);
landing pieces from the Veloria and Solenne references. Hero footage by Andre
Palitot (Pexels), edited to remove the ship's branding; stateroom and venue photos
generated with Gemini.
