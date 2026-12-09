# CivicVoice Zambia

**Intelligent Citizen Feedback and Public Service Monitoring System. This is Project 7, an academic pilot set in Lusaka.**

Citizens use it to report public service problems (water, electricity, roads, waste, public facilities). They can attach a photo or video, mark the location, get a reference number and follow the report through each status. Officers review, assign and resolve cases for their unit. Administrators manage users, units and categories. Analysts see aggregated dashboards only.

> Academic pilot prototype. It is not an official government service. All seeded data is synthetic.

---

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 18, React Router 6, Vite, Leaflet + OpenStreetMap |
| Backend | Node.js, Express 5 |
| Database | SQLite via Node's built-in `node:sqlite` (Node 22.13+), so nothing needs installing or compiling. Every query is parameterised, so moving to PostgreSQL is straightforward |
| Auth | bcrypt password hashing and a JWT in an **httpOnly, SameSite=Strict** cookie |
| Validation | Zod (server). The client also validates, for better UX |

## Getting started (Windows / macOS / Linux)

You need **Node.js 20 or newer** (`node -v`).

```bash
cd civicvoice
npm install            # root tools (concurrently)
npm run install:all    # server + client dependencies
npm run setup          # creates server/.env with a random secret and seeds demo data
npm run dev            # API on :4000, web app on http://localhost:5173
```

Open **http://localhost:5173**.

### Demo accounts (password `Demo12345!`)

| Email | Role |
|---|---|
| `citizen@civicvoice.test` | Citizen |
| `water.officer@civicvoice.test` | Officer, Water & Sanitation Unit |
| `roads.officer@civicvoice.test` | Officer, Roads & Drainage Unit |
| `admin@civicvoice.test` | System administrator |
| `analyst@civicvoice.test` | Management / analyst |

You can also register a new citizen account from the home page.

To reset the data: `npm run seed --prefix server -- --reset`

### Production-style run (single server)

```bash
npm run build   # builds client/dist
npm start       # Express serves the API and the built app on http://localhost:4000
```

When you deploy, set `NODE_ENV=production` (this makes cookies `Secure`, so HTTPS is required), put your real domain in `ALLOWED_ORIGINS`, and set `TRUST_PROXY=1` if the app sits behind a reverse proxy.

---

## Roles and what they can do

| | Citizen | Officer | Admin | Analyst |
|---|:-:|:-:|:-:|:-:|
| Register themselves | ✓ | – | – | – |
| Submit reports, attach evidence | ✓ | – | – | – |
| View a report | own only | own unit only | all | – |
| See reporter contact details | – | ✓ (chosen channel only) | ✓ | – |
| Change status, add notes, assign | – | own unit | all | – |
| Reopen closed/rejected cases | – | – | ✓ | – |
| Dashboard and reports | – | own unit | all | all (no personal data) |
| Users, units, categories, audit log | – | – | ✓ | – |

Staff accounts can only be created by an administrator. Self-registration always produces a citizen account, and the server ignores any `role` field sent by the client.

## How the requirements are covered

| Req. | Where |
|---|---|
| FR1 Authentication / RBAC | `server/src/lib/auth.js`, `routes/auth.js`. Roles are checked on every route, and the user is reloaded from the DB on each request, so disabling an account takes effect immediately |
| FR2 Complaint registration | `POST /api/complaints`, `client/src/pages/NewReport.jsx` |
| FR3 Location | GPS only after the user clicks *Use my current location*, a clickable map pin, or a typed area (`components/maps.jsx`) |
| FR4 Evidence | JPG/PNG/WEBP ≤ 5 MB, MP4/WEBM ≤ 25 MB, max 4 files (`lib/uploads.js`) |
| FR5 Categorisation | Keyword scoring in `lib/intelligence.js` suggests a category while the citizen types. Officers confirm or correct it |
| FR6 Tracking | Reference format `CV-YYYYMMDD-XXXXXX`, a progress bar and a full status history |
| FR7 Case management | Status workflow with allowed transitions, assignment and transfer between units, internal notes |
| FR8 Notifications | In-app bell. A notification is created on every status change and every public note |
| FR9 Dashboards | Totals, open count, average handling time, category/status/unit breakdowns, weekly trend, hotspot map |
| FR10 Reporting | Filters by date, category, unit, status and area. CSV export. Print to PDF |
| FR11 Audit trail | `audit_log` table: logins, views, status changes, assignments, exports, admin changes. Read-only in the UI |
| FR12 Administration | Users (create staff, change role/unit, disable, unlock), units, categories and keywords |

**Status workflow:** Submitted → Under review → Assigned → In progress → Resolved → Closed. A case can also be **Rejected** or marked **Duplicate**, and the reason is shown to the citizen. Only the moves listed in `TRANSITIONS` (`routes/complaints.js`) are accepted.

### Intelligent (decision-support) features
- **Category suggestion.** Keywords in the title are weighted ×2 and keywords in the description ×1. Admins can edit the keywords.
- **Possible-duplicate flagging.** A report is flagged when it has the same category, is within 500 m and is within 7 days of another report. Nothing is ever merged or deleted automatically: an officer either marks the case as a duplicate or dismisses the flag.
- **Hotspots.** Located reports are grouped into ~1.1 km grid cells, and cells with 2 or more reports are highlighted along with their most common category.
- **Trends.** Weekly counts for the last 8 weeks, compared with the 8 weeks before.
- **Recurring problems.** The same category reported in the same named area 2 or more times.

## Security and privacy measures

- Passwords are hashed with **bcrypt (cost 12)**. The policy is at least 10 characters, with a letter and a number.
- **Login protection:** a generic error message, the same response time for unknown emails, the account locks for 15 minutes after 5 failures, and the auth endpoints are rate-limited per IP.
- **Sessions:** a 2-hour JWT in an `httpOnly` (not readable by scripts), `SameSite=Strict` cookie that is `Secure` in production. As a CSRF defence, requests with an unknown `Origin` header are also rejected.
- **Least privilege:** every complaint query is scoped by role (`scope()` in `routes/complaints.js`). If you request someone else's report you get a 404, so the API doesn't even confirm it exists.
- **Input validation** with Zod on every endpoint, and **parameterised SQL only**.
- **Uploads:** a whitelist of MIME types, a check of the real file signature (magic bytes), random server-side filenames, storage outside any public folder, and files served only through an access-checked route.
- **Helmet** security headers, including a Content Security Policy and `X-Content-Type-Options: nosniff`.
- **CSV injection protection** in exports.
- **Data minimisation:** no NRC number is collected. Reports and dashboards never include names, emails or phone numbers. Map points are rounded to ~100 m, citizens never see officers' names, and internal notes are hidden from citizens.
- An explicit **privacy consent** step at registration, and an explanation of how location is used before GPS is requested.

## Project structure

```
civicvoice/
├── server/
│   ├── src/
│   │   ├── index.js            Express app, security middleware, error handler
│   │   ├── db.js               Schema (users, units, categories, complaints, attachments,
│   │   │                       status_history, duplicate_flags, notifications, audit_log)
│   │   ├── seed.js             Synthetic pilot data + demo accounts
│   │   ├── lib/                auth, audit, intelligence, uploads
│   │   └── routes/             auth, complaints, notifications, analytics, admin
│   ├── data/                   SQLite database (created at runtime)
│   └── uploads/                Evidence files (created at runtime, never public)
└── client/
    └── src/
        ├── api.js, auth.jsx    API wrapper and session context
        ├── components/         UI pieces, maps
        └── pages/              Home, Login/Register, MyReports, NewReport, ReportDetail,
                                Cases, Dashboard, Reports, Admin, Account
```

## Main API endpoints

```
POST   /api/auth/register | /login | /logout     GET/PATCH /api/auth/me     POST /api/auth/change-password
POST   /api/complaints                    (multipart, citizen)
GET    /api/complaints?status&category_id&search&flagged&page
GET    /api/complaints/:ref
POST   /api/complaints/:ref/updates       {status?, note?, internal?, reason?, duplicate_of?}
PATCH  /api/complaints/:ref/category      {category_id, reroute}
PATCH  /api/complaints/:ref/assignment    {unit_id? | officer_id?}
POST   /api/complaints/:ref/duplicate-flags/:id   {action: "dismiss"}
POST   /api/complaints/suggest-category   {title, description}
GET    /api/attachments/:id
GET    /api/notifications                 POST /api/notifications/:id/read | /read-all
GET    /api/analytics/dashboard?from&to&category_id&unit_id&status&area
GET    /api/analytics/report?...&format=csv
GET/POST/PATCH /api/admin/users | /units | /categories      GET /api/admin/audit
```

## Known limitations (for your report)

- Notifications are in-app only. Email and SMS are recorded as the citizen's contact preference, but nothing is sent.
- SQLite suits a single-server pilot. For multi-user deployment, move to PostgreSQL (and PostGIS for spatial queries).
- Map tiles come from the public OpenStreetMap servers, so they need an internet connection and must be used within OSM's usage policy.
- Rate-limit counters are kept in memory and reset when the server restarts.
- Categorisation is rule-based. Machine learning is deliberately left out until an ethically obtained, labelled dataset is available.
#   C i v i c V o i c e  
 