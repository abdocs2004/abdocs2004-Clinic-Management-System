# Clinic Management System

A full-stack, multi-specialty clinic management system covering the complete patient journey:
**Reception → Specialty Queue → Doctor → Diagnosis / Prescription / Radiology → Pharmacy / Radiology Center → Completed**,
plus a full Admin console with real-time, MongoDB-backed analytics.

Patients are never system users — no login, no password, no role. They exist only as database records referenced by their visits.

## 1. Overview

- **Backend:** Node.js + Express + MongoDB (Mongoose)
- **Frontend:** Next.js 14 (App Router)
- **Auth:** JWT + bcrypt, role-based authorization enforced entirely on the backend
- **Roles:** `ADMIN`, `RECEPTIONIST`, `DOCTOR`, `PHARMACIST`, `RADIOLOGY`

## 2. Features

- Patient registration with an auto-generated unique serial number (`CL-000001`, ...)
- Visits carry the specialty, not the patient — the same patient can have an Orthopedics visit today and a Dermatology visit next month
- **Automatic doctor assignment**: the receptionist picks a specialty; the backend finds the active doctor for it
- Specialty-partitioned queues, urgent/priority handling, full visit status machine enforced server-side
- Diagnosis, treatment, multi-item prescriptions, pharmacy dispensing (full or per-item)
- Radiology request → accept → in-progress → completed → result, visible back to the requesting doctor
- Complete patient timeline built from real visit/prescription/radiology records — never a flattened "latest diagnosis" field
- Admin console: doctor management, specialty management, user management, and analytics (patients, visits, doctors, specialties, radiology, pharmacy) with date-range filtering and charts
- Audit log for every state-changing action
- Helmet, CORS allow-list, rate limiting, Mongo query sanitization, centralized error handling, graceful shutdown

## Screenshots

### Login

![Login screen](login.png)

### Reception Dashboard

![Reception dashboard](reception.png)

### Doctor Dashboard

![Doctor dashboard](doctor.png)

### Dental Doctor Dashboard

![Dental doctor dashboard](أسنان.png)

### Accountant Dashboard

![Accountant dashboard](accountant.png)

### Admin Dashboard

![Admin dashboard](admin.png)

## 3. Architecture

```text
project/
├── frontend/                Next.js app (App Router)
│   └── src/app/
│       ├── login/, reception/, doctor/, pharmacy/, radiology/
│       └── admin/dashboard|doctors|specialties|users|analytics/
└── backend/
    ├── config/               MongoDB connection + readiness state
    ├── controllers/          business logic
    ├── middleware/           auth, role authorization, ObjectId validation, error handling
    ├── models/                User, Patient, Specialty, Visit, Prescription, RadiologyRequest, AuditLog
    ├── routes/                one router per resource, mounted under /api/v1
    ├── seed/                  seed.js (full demo data) + createUser.js (single account)
    ├── utils/                 shared helpers (audit log, date ranges, safe regex search, sanitizers)
    └── server.js
```

**A "doctor" is a `User` with `role: DOCTOR` and a `specialty` reference — there is no separate `Doctor` collection.** This keeps authentication, activation, and password handling in one place instead of duplicated across two collections.

## 4. Folder structure

See the tree above. `frontend/` and `backend/` are fully independent Node projects with their own `package.json`.

## 5. Installation

```bash
git clone <your-repo-url>
cd project
```

## 6. Environment variables

### Backend (`backend/.env`, copy from `backend/.env.example`)

| Variable       | Required | Notes                                             |
|----------------|----------|----------------------------------------------------|
| `MONGO_URI`    | yes      | Your MongoDB Atlas connection string. Never commit a real one. |
| `JWT_SECRET`   | yes      | Long random value; enforced (32+ chars) in production. |
| `PORT`         | no       | Defaults to 5000.                                   |
| `NODE_ENV`     | no       | `development` \| `production`.                       |
| `FRONTEND_URL` | yes      | Comma-separated list of allowed CORS origins.        |
| `SEED_PASSWORD`| no       | Password used for all demo accounts created by `npm run seed` (defaults to `ChangeMe123!`). |

### Frontend (`frontend/.env.local`, copy from `frontend/.env.example`)

| Variable               | Required | Notes                                    |
|------------------------|----------|-------------------------------------------|
| `NEXT_PUBLIC_API_URL`  | yes      | Base URL of the backend API, including `/api/v1`. |

## 7. MongoDB Atlas setup

1. Create a free Atlas cluster.
2. Create a database user and allow network access from your IP (or `0.0.0.0/0` for quick local testing).
3. Copy the connection string into `backend/.env` as `MONGO_URI` (include a database name in the path, e.g. `.../clinic?retryWrites=true...`).

## 8. Seed data

```bash
cd backend
npm install
npm run seed
```

This is idempotent — safe to run multiple times. It creates:

- 5 specialties: Internal Medicine, Ophthalmology, Dermatology, Orthopedics, Gastroenterology / Hepatology
- 5 doctors, one per specialty (see demo accounts below)
- 1 Admin, 1 Receptionist, 1 Pharmacist, 1 Radiology account

To add a single extra account later without re-running the full seed:

```bash
npm run seed:user -- "Front Desk 2" desk2@clinic.local ChangeMe123! RECEPTIONIST
npm run seed:user -- "Dr. Sara" sara@clinic.local ChangeMe123! DOCTOR DERMATOLOGY
```

## 9. Demo accounts (local development only — change these before any real deployment)

All demo accounts use the password `ChangeMe123!` (or whatever `SEED_PASSWORD` was set to).

| Role | Name | Email |
|---|---|---|
| Admin | Medical Center Admin | admin@clinic.local |
| Receptionist | Front Desk | reception@clinic.local |
| Pharmacist | Pharmacy | pharmacy@clinic.local |
| Radiology | Radiology Center | radiology@clinic.local |
| Doctor — Internal Medicine | Dr. Ahmed Hassan | ahmed.hassan@clinic.local |
| Doctor — Ophthalmology | Dr. Mohamed Ali | mohamed.ali@clinic.local |
| Doctor — Dermatology | Dr. Omar Mahmoud | omar.mahmoud@clinic.local |
| Doctor — Orthopedics | Dr. Youssef Ibrahim | youssef.ibrahim@clinic.local |
| Doctor — Gastroenterology / Hepatology | Dr. Mostafa Khaled | mostafa.khaled@clinic.local |

## 10. Run backend

```bash
cd backend
npm install
npm run dev      # nodemon-style auto-reload via `node --watch`
# or: npm start
```

## 11. Run frontend

```bash
cd frontend
npm install
npm run dev
```

Visit `http://localhost:3000/login`.

## 12. API overview

```
/api/v1/auth                 login, me
/api/v1/users                legacy alias of /admin/users (ADMIN only)
/api/v1/patients              CRUD + /:id/history (full timeline)
/api/v1/specialties            list (any staff) / create,update,status (ADMIN)
/api/v1/visits                 create/queue/today/call/urgent/cancel/start/consultation/dashboard
/api/v1/prescriptions          pending list, patient search, dispense
/api/v1/pharmacy               thin alias over pharmacist-facing prescription actions
/api/v1/radiology              request/list/dashboard/accept/start/complete/cancel
/api/v1/queue, /dashboard      thin aliases over visit queue/dashboard actions
/api/v1/admin/dashboard        overview snapshot
/api/v1/admin/analytics[...]   patients, visits, doctors, specialties, radiology, pharmacy — all support ?range=today|7d|month or ?from=&to=
/api/v1/admin/doctors          full doctor CRUD, status, reset-password
/api/v1/admin/users            full staff user management
GET /health, /ready            (also mirrored at /api/health, /api/health/ready)
```

Spec examples used `/api/admin/...`; these are mounted at `/api/v1/admin/...` to stay consistent with the rest of the project's existing `/api/v1` convention.

## 13. Roles & permissions

| Role | Can | Cannot |
|---|---|---|
| Receptionist | Patients, visits, specialty selection, queue, reception notes, visit-only summary history | Diagnosis, treatment, prescriptions, radiology results/requests, staff accounts |
| Doctor | Their own specialty's queue/visits and treated patients only, diagnosis, treatment, prescriptions, radiology requests, view results | Other doctors' visits/prescriptions or untreated patients, admin functions |
| Pharmacist | Search patients, view prescriptions, dispense, view visit + prescription | Patient history (`403`), radiology, diagnosis/prescription creation |
| Radiology | View/accept/process requests, add results | Diagnosis, treatment, prescriptions, doctor notes |
| Accountant / Lab | Login and `GET /auth/me` (placeholder modules in progress) | All clinical/admin data endpoints (`403`) |
| Admin | Doctors, specialties, users, full analytics, patient history & radiology read | Day-to-day clinical actions (by design — Admin oversees, doesn't treat patients) |

Every one of these is enforced centrally via `backend/config/permissions.js` + `can(...)` middleware and record-level ownership helpers in `backend/utils/access.js` (see [docs/PERMISSIONS.md](docs/PERMISSIONS.md)).

## 14. Admin Dashboard

`/admin/dashboard` — real-time totals (patients, visits, today's figures, waiting/urgent/completed/cancelled, doctor and specialty counts, prescriptions, radiology requests), all computed live from MongoDB.

## 15. Analytics

`/admin/analytics` — date-range filterable (Today / Last 7 days / This month / custom range) charts and tables built with MongoDB aggregation pipelines (never client-side computed from a full dump):
visits per day, visits per specialty, visit status distribution, doctor workload, a full specialty summary table, most-requested radiology exam types, and most-prescribed medications.

## 16. Doctor management

`/admin/doctors` — add/edit/activate/deactivate/reset password. A doctor with any historical visit can only be **deactivated**, never deleted (their visits must never be orphaned); a doctor with zero visits can be hard-deleted.

## 17. Specialty management

`/admin/specialties` — add/edit/activate/deactivate. Specialties are never hard-deleted, since historical visits reference them permanently.

## 18. Radiology workflow

Doctor requests imaging while actively examining a patient (`REQUESTED`) → Radiology accepts (`ACCEPTED`) → starts (`IN_PROGRESS`) → completes with a result (`COMPLETED`), or either side cancels before it starts. Radiology is a shared, center-wide service — not partitioned by specialty. Results flow back into the visit and the patient's full timeline automatically.

## 19. Pharmacy workflow

Pharmacist searches by name or serial number → opens a pending prescription (diagnosis and doctor/specialty shown read-only) → dispenses all or selected medication items → prescription marked `COMPLETED` once every item is dispensed, `PARTIALLY_DISPENSED` otherwise.

## 20. Deployment to GitHub

`.gitignore` excludes `node_modules/`, `.next/`, both `.env` files, build output, and logs. Only `.env.example` files are committed. Double-check `git status` before your first push if you've ever manually created a `.env` outside the given paths.

## 21. Deployment to Render

**Backend:** root directory `backend/`, build command `npm install`, start command `npm start`. Set `MONGO_URI`, `JWT_SECRET`, `FRONTEND_URL`, `NODE_ENV=production`. The server already uses `process.env.PORT || 5000` and handles `SIGTERM`/`SIGINT` gracefully (closes the HTTP server and the MongoDB connection before exiting), which Render relies on during redeploys.

**Frontend:** deploy wherever Next.js runs (Vercel, Render, etc.); set `NEXT_PUBLIC_API_URL` to the deployed backend's `/api/v1` URL.

For full LAN (Windows) and production deployment instructions, see [DEPLOYMENT.md](DEPLOYMENT.md).

## 22. Troubleshooting

- **"No active doctor is currently assigned to <specialty>"** when registering a visit → run `npm run seed`, or check that the specialty's doctor account is still `active`.
- **401 right after login** → check `JWT_SECRET` matches between requests (e.g. after restarting with a different `.env`), and that the account is `active`.
- **403 on `/admin/...`** as any non-admin role → expected; this is the authorization boundary from section 32 of the brief working correctly.
- **CORS errors in the browser console** → `FRONTEND_URL` in `backend/.env` must exactly match the origin the frontend is actually served from (protocol + host + port).
- **Frontend shows stale data after a backend change** → the frontend calls the API on every action; hard-refresh if you're testing against `next dev`'s fast refresh cache.

## Design decisions & known limitations

- **No separate `Queue` or `PrescriptionItem` collections** — `Visit` doubles as the queue entry, and prescription items are embedded subdocuments. Both are always read/written as a unit with their parent, so a separate collection would only be a duplicate to keep in sync (this also matches the brief's "do not create unnecessary models").
- **Doctor = User + specialty**, not a separate collection (see Architecture above).
- **Next.js dependency advisories**: pinned to the latest 14.x patch (`14.2.35`); several high-severity advisories against the App Router/Server Actions surface are fixed only in Next 15/16. A major-version bump wasn't done here since it can require App Router code changes and deserves its own test cycle.
- **`qs`/`body-parser` moderate advisories** (transitive, via Express 4) are fixed only in Express 5 — same reasoning, left as a deliberate follow-up rather than a silent major bump.
- **Not independently verified against a live MongoDB instance** in the environment this was built in (no network path to Atlas). Every module has been syntax-checked and the full import graph verified to load cleanly; a full click-through of the 33-step test plan should still be run against your own Atlas cluster before considering this production-ready.
- **A real bug was found and fixed during this pass**: the original single-account seed script used `findOneAndUpdate` to set a password, which bypasses Mongoose's `pre('save')` hashing hook — new passwords would have been stored as plaintext. Fixed to use `.save()` so the hook always runs.
