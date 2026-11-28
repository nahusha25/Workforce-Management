# Workforce Management System (Frappe Field Operations ERP)

A full-stack, role-based **Field Operations ERP & Workforce Management System** built on **Frappe Framework v16** and **React (Vite + Tailwind CSS)** for construction, telecom, and infrastructure field teams.

---

## Tech Stack

- **Backend:** Frappe Framework v16 (Python), MariaDB, Redis Cache
- **Frontend:** React 19, Vite 6, Tailwind CSS v4, Framer Motion, Recharts, Lucide Icons, Sonner
- **Maps & Geofencing:** Leaflet (`react-leaflet`) + OpenStreetMap + Haversine distance verification
- **Authentication:** Email/Password + Mobile 6-digit OTP (Dev Toast & Live SMS Gateways)

---

## Complete Feature Matrix (Phases 1–5 + Production Upgrades)

| Module | Capabilities |
|---|---|
| **Auth & RBAC** | Email/password & Mobile 6-digit OTP login, `Field Employee`, `Supervisor`, `Director`, and `Administrator` roles, User Profile & site assignments |
| **Master Data** | Clients (GSTIN & billing address), Projects, Geofenced Project Sites (interactive map picker), Activities & Rates, Work Orders, Materials Catalogue, Employee Onboarding (with password & site access) |
| **Attendance & Geofencing** | GPS Check-In / Check-Out with optional selfie, Haversine distance check against site radius, auto-flagging out-of-radius check-ins, pre-checkout work-log warning, Supervisor team attendance review & override |
| **Daily Work Logging** | Multi-line daily work logs, point-to-point measurements auto-summing `total_quantity`, Start/Progress/End photos, Site Stock & Local Purchase material entries (with bill photo & high-value flag) |
| **Supervisor Verification** | Consolidated daily verification queue, Employee Day Review screen, line-level Approve / Reject / Correction Required actions, day finalization with verification audit trail |
| **Site Inventory & Assets** | Real-time site stock balances, stock inward & inter-site transfers, automatic stock deduction on approved work logs, immutable movement ledger, physical asset registry, issue/return/issue-reporting lifecycle |
| **Payroll & Reimbursements** | Automated payroll preview & run generation (`Daily` / `Hourly` / `Monthly`), `1.5x` overtime > 8h/day, approved Local Purchase reimbursements, Draft bonus/deduction adjustments, overlapping-period guard, CSV export, mobile **My Payslips** |
| **Client Billing & Invoicing** | Consolidate unbilled verified measurements into GST (18%) client invoices, double-billing prevention, Draft → Issued → Partially Paid → Paid / Cancelled lifecycle, payment recording, printable Tax Invoice view |
| **Executive Analytics** | Operations Command Center (`/admin`) with date/site filters, KPIs (attendance rate, billable output, spend, gross margin, AR), 14-day Recharts trend, Work Order progress bars, site financial breakdown, and actionable alerts |
| **Live SMS OTP & Settings** | `/admin/settings` UI supporting `Dev Toast` (offline) and `Live SMS` via **Twilio**, **2Factor.in**, **MSG91**, and **Fast2SMS** with resend cooldown and max-attempt lockout |

---

## Architecture Summary

### Custom DocTypes (`workforce_management/doctype/`)
- **Master Data:** `WF Client`, `WF Project`, `WF Project Site`, `WF Activity`, `WF Work Order`, `WF Material`, `WF Employee`, `WF Employee Site`
- **Field & Verification:** `WF Attendance`, `WF Daily Work Log`, `WF Work Activity Line`, `WF Work Measurement`, `WF Work Material Entry`, `WF Verification Audit`
- **Inventory & Assets:** `WF Site Stock`, `WF Material Movement`, `WF Asset`, `WF Asset Movement`
- **Finance & Config:** `WF Payroll Run`, `WF Payslip`, `WF Client Invoice`, `WF Client Invoice Item`, `WF Settings`

### Backend APIs (`workforce_management/api/`)
- `auth.py` — Email login, Mobile OTP request/verify, logout, profile
- `master_data.py` — Master data CRUD, employee onboarding, user context
- `attendance.py` — Check-in/out, geofence calculation, supervisor attendance review
- `work_log.py` — Daily work logs, measurements, photos, material entries
- `verification.py` — Supervisor daily queue, line-level review, day finalization
- `inventory.py` — Site stock, inward, transfers, movement ledger
- `assets.py` — Asset registry, issue, return, damage/maintenance reporting
- `payroll.py` — Payroll preview, runs, adjustments, approvals, CSV export, `get_my_payslips`
- `billing.py` — Billable work preview, GST invoice creation, payments, cancellation
- `analytics.py` — Executive dashboard KPIs, 14-day trend, work order progress, site financials
- `settings.py` — SMS gateway settings & test SMS dispatch (`services/sms.py`)

### Frontend Routes & RBAC Matrix

| Route | Field Employee | Supervisor | Director | Administrator |
|---|:---:|:---:|:---:|:---:|
| `/field/attendance`, `/field/work-log`, `/field/assets`, `/field/payslips`, `/profile` | ✅ | ✅ | ✅ | ✅ |
| `/supervisor/attendance`, `/supervisor/verification`, `/inventory`, `/assets` | ❌ | ✅ | ✅ | ✅ |
| `/admin` (Command Center), `/payroll`, `/billing` | ❌ | ❌ | ✅ | ✅ |
| `/admin/clients`, `/projects`, `/sites`, `/activities`, `/work-orders`, `/materials`, `/employees`, `/admin/settings` | ❌ | ❌ | Read-only | ✅ |

---

## Local Installation & Bench Setup

1. **Get & install app into your Frappe bench:**
   ```bash
   bench get-app /path/to/workforce_management
   bench --site <your-site> install-app workforce_management
   bench --site <your-site> migrate
   ```
2. **Create default Operations Admin & Site Supervisor accounts:**
   ```bash
   bench --site <your-site> execute workforce_management.setup_roles_users.create_default_accounts
   ```
   Default accounts created idempotently:
   - **Operations Admin:** `admin@workforce.local` / `Admin@1234` (`EMP-ADMIN-01`)
   - **Site Supervisor:** `rajesh.supervisor@workforce.local` / `Super@1234` (`EMP-SUP-01`)
3. **Build Frontend & Frappe Assets:**
   ```bash
   cd apps/workforce_management/frontend && npm install && npm run build
   cd /path/to/frappe-bench && bench build --app workforce_management
   ```
4. **WSL2 / Chrome GPS Note:**
   Browser Geolocation API requires a secure context (`https://` or `http://localhost`). When testing over a non-localhost `.localhost` or `.local` hostname in Chrome on WSL2, either access via `http://localhost:8000/workforce` or add the origin to `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.

---

## Real SMS OTP Configuration (`/admin/settings`)

1. Sign in as an **Administrator** and open **SMS & App Settings** (`/admin/settings`).
2. Keep **Dev Toast** enabled for offline/local development (OTPs are logged and returned as a toast hint).
3. For production, switch **SMS Delivery Mode** to **Live SMS**, choose your provider (**Twilio**, **2Factor.in**, **MSG91**, or **Fast2SMS**), enter credentials, click **Save Settings**, and use **Send Test SMS** to verify delivery.

---

## Verification Suite

Run end-to-end backend & RBAC verification scripts against your site:

```bash
# Phase 5: Payroll, Billing, Analytics & Phase 3/4 Regression
/path/to/frappe-bench/env/bin/python apps/workforce_management/verify_phase5.py

# Phase 6: Non-Administrator Admin RBAC, Supervisor Restrictions & Live SMS OTP Security
/path/to/frappe-bench/env/bin/python apps/workforce_management/verify_phase6.py
```
