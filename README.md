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

Vercel and MongoDB are pending. Set credentials through environment secrets and keep them out of Git.
