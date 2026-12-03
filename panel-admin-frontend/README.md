# Batgram Admin Panel

Standalone Next.js App Router project for the Batgram admin panel. It uses TypeScript, Refine, Tailwind CSS, and shadcn/ui. See the [admin panel guide](../docs/admin-panel.md) for backend setup, Super Admin bootstrap, permissions, quotas, and verification.

## Local development

Use Node.js 22 and npm. Start the migrated backend on port `3333`, then run these commands from `panel-admin-frontend/`:

```sh
npm ci
npm run dev
```

Open [http://localhost:3011/login](http://localhost:3011/login) with a staff account. Protected pages live under `/dashboard`. The staff session is retained in an HttpOnly cookie. Set `ADMIN_BACKEND_URL` before starting Next.js if the backend listens on a different origin.

## Verification

```sh
npm run lint
npm run typecheck
npm run build
npm start
```

The production server also defaults to port `3011`.
