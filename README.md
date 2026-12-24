# Workforce Management

A web app for running field teams, from checking in at a site to getting paid. Approved work becomes a GST invoice for the client.

Built with Frappe Framework v16 and React for construction, telecom and infrastructure teams.

![Dashboard with attendance, billable work, spending and margin](https://nahushar.online/assets/projects/work-dashboard.webp)

## How it works

1. **Check in.** The worker's GPS location is compared with the site radius. Check-ins outside it are flagged.
2. **Log the work.** Workers add measurements, materials and photos.
3. **Get approval.** A supervisor approves, rejects or returns each line. Approved materials are deducted from site stock.
4. **Pay and bill.** Approved work feeds payroll and client invoices.

## Features

| Area | What it does |
|---|---|
| Attendance | GPS check-in and check-out, optional selfie, supervisor review |
| Work logs | Measurements with automatic totals, photos, stock and local purchases |
| Approval | Daily queue with line-by-line decisions |
| Stock and tools | Site balances, transfers, and tool issue, return and damage reports |
| Payroll | Daily, hourly and monthly pay, overtime past 8 hours at the normal rate, reimbursements, CSV export, payslips |
| Billing | 18% GST invoices, payments and a printable tax invoice |
| Dashboard | Attendance, output, spending, margin and a 14-day trend |

## A problem worth explaining: billing work only once

Each approved work line stores the invoice it was billed on. Only lines without an invoice can be billed, so the same work can't appear on two invoices. Cancelling an invoice clears the link and makes the lines billable again. An invoice with recorded payments can't be cancelled.

See [`workforce_management/api/billing.py`](workforce_management/api/billing.py).

## Who can see what

| Screens | Employee | Supervisor | Director | Admin |
|---|:---:|:---:|:---:|:---:|
| Own attendance, work logs, tools and payslips | Yes | Yes | Yes | Yes |
| Team attendance, approvals, stock and tools | No | Yes | Yes | Yes |
| Dashboard, payroll and billing | No | No | Yes | Yes |
| Clients, projects, sites and other master data | No | No | Read only | Yes |

## Tech stack

- **Backend:** Python, Frappe Framework v16, MariaDB, Redis
- **Frontend:** React 19, Vite, Tailwind CSS, Recharts
- **Maps:** Leaflet and OpenStreetMap

## Installation

You need a working Frappe v16 bench.

```bash
bench get-app https://github.com/nahusha25/Workforce-Management.git
bench --site <your-site> install-app workforce_management
bench --site <your-site> migrate
```

Create the first admin and supervisor. Choose your own strong passwords:

```bash
bench --site <your-site> execute workforce_management.setup_roles_users.create_default_accounts \
  --kwargs "{'admin_password': '<strong-password>', 'supervisor_password': '<another-strong-password>'}"
```

Build the frontend from your bench folder:

```bash
cd apps/workforce_management/frontend
npm install
npm run build
cd ../../..
bench build --app workforce_management
```

Then open `/workforce` on your site. Browsers only share GPS location over `https://` or on `localhost`.

## Before using it in production

Mobile OTP login is for **demos only**. It shows the code on screen instead of sending an SMS. Connect an SMS provider, and stop returning and logging the code, before putting the app online.

## Checks

These scripts create and change data, so run them on a test site only:

```bash
bench --site <your-site> execute workforce_management.verify_phase6.run
```

`verify_phase5.py` in the repository root covers payroll, billing and the dashboard.

## Author

Nahusha R: [Portfolio](https://nahushar.online) | [LinkedIn](https://www.linkedin.com/in/nahushar)
