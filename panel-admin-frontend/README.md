# Batgram Admin Panel

Standalone Next.js App Router project for the Batgram admin panel. It uses TypeScript, Refine, Tailwind CSS, and shadcn/ui. The initial page is a placeholder for the panel.

## Local development

Use Node.js 22 and npm. Run these commands from `panel-admin-frontend`:

```sh
npm ci
npm run dev
```

Open [http://localhost:3011](http://localhost:3011). The app runs independently of the chat frontend and backend.

## Verification

```sh
npm run lint
npm run typecheck
npm run build
npm start
```

The production server also uses port `3011`.
