# Meridian Hospital Management System

Meridian starts with empty record queues. It does not insert sample patients, stock, vitals, alerts, or financial records.

## Run locally

1. Install Node.js 24 or later.
2. Copy `.env.example` to `.env` and set `MERIDIAN_ACCESS_CODE` to a unique secret of at least 16 characters.
3. Run `npm start` or double-click **Start Meridian.cmd** on Windows.
4. Open `http://127.0.0.1:4178/`. Run `npm test` to verify the navigation and local HTTP workflows.

Local records and audit logs are stored in SQLite. The server binds to loopback. The access code provides local access but does not identify staff individually.

## Implemented

- Facility-separated record queues with create, edit, filtering, and status changes.
- Validation, duplicate-name detection for patient records, stale-update protection, and audit events.
- A single module menu with animated navigation and reduced-motion support.
- Hospital command counts derived from saved records.

## Required before hospital deployment

Configure a durable database and deployment, individual staff accounts, authorization, and audit attribution. Department-specific clinical and financial workflows, live feeds, AI, mobile clients, external integrations, backups, monitoring, and clinical validation are still pending. Menu entries for those areas currently lead to general record queues. Do not enter real patient data until the system and the deployment have been validated and approved for that use.

The Vercel adapter and Atlas storage are supported by the code. Live project configuration and connectivity require verification.

## Deploy on Vercel with Atlas

1. Link this GitHub repository to the Vercel project and select the Node.js 24 runtime.
2. Create a database user with read/write access restricted to the Meridian database. Provide access from the deployment's approved network path in Atlas.
3. Set `MONGODB_URI`, `MONGODB_DB` (for example, `meridian_hms`) and a strong, unique `MERIDIAN_ACCESS_CODE` as sensitive environment variables for the appropriate deployment environments. Create a new deployment after changing the variables.
4. Verify sign-in, an empty initial queue, record creation, and the corresponding audit event using non-patient data.

Vercel requires MongoDB and never falls back to SQLite. For local use, SQLite remains available when `MONGODB_URI` is absent. Set the URI for local Atlas testing. MongoDB writes the record and corresponding audit event in a transaction.
