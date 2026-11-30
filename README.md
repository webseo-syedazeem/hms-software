# Meridian HMS | Client demo

## Start on Windows

1. Extract the ZIP into a folder you can write to. Install Node.js 24 or newer if needed.
2. Double-click **Start Meridian.cmd**. Keep the server window open.
3. In Chrome or Edge, go to **http://127.0.0.1:4178/** and enter the access code in the server window.

On macOS or Linux, open a terminal in the extracted folder and run `node server.cjs`, then follow step 3. No npm installation is required.

## Client walkthrough

- Open **Digital twin**. Select a department, change the map layer, and switch facilities.
- Open **Workspaces → Patients**, register a fictional patient, and update their record. Reload the page to confirm the record stays saved.
- Open **Audit log** to see the record creation and update. Try the same fictional patient name again to see the demo duplicate check.
- Switch facilities and review that facility’s separate sample records.
- Open **Supply chain** for the inventory view, **Intensive care** for the simulated waveform, and **Emergency** for the Code Blue training drill.
- Search by a module or workflow name using **Ctrl+K** on Windows or **Command+K** on macOS.

## What is implemented

- Local web server, access-code sign-in, session cookie, and SQLite persistence.
- Facility-separated queues for example records, with create, edit, search, and status changes.
- Server-side validation, duplicate-name checks for demo patients, conflicting-update protection, and a server audit event for each saved change.
- 31 hospital application screens with simulated data and previews of workflows from the attached scope.

## Scope boundary

This package is for a client demonstration with fictional data. The local server binds to the machine running it. It does not include public hosting.

The requirements for production use still include end-to-end clinical and financial workflows, role-based access, MFA/SSO, clinical validation, device and healthcare interfaces, claims and payments, live video, native mobile apps, production backup/recovery, and regulatory readiness. The AI and predictive screens use illustrative logic and sample data. Inventory quantities in the dashboard are demo fixtures. The demo access code does not identify individual staff members.

SQLite creates `meridian-demo.sqlite` in the extracted folder. This is where demo edits and audit events are stored.

## Repository and deployment

Run `npm start` to launch locally. Run `npm test` to verify navigation markup and the sign-in, record, and audit endpoints.

The current demo uses Node.js and SQLite on localhost. Vercel deployment will require adapting request handling and replacing SQLite with durable hosted storage. MongoDB connectivity and Vercel configuration are pending. Store any future credentials in the deployment platform's environment settings.
