<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## System map (backend repo)
Before changing anything, read the cross-repo code map in `../weight-verification-backend/docs/SYSTEM_MAP.md` (portals, apps ↔ services ↔ components, end-to-end flows, guard rails, "change X → check Y").
Backend tests read this repo's `src/messages/*.json` (errors.api in en/zh/zh-TW/ms), `src/lib/permission-catalogue.json` and `src/lib/menu-name-keys.json`. Keep them in step with backend changes.
Run `npm run lint` (not bare eslint), `npm run typecheck` and `npx vitest run --maxWorkers=4` locally; never trigger GitHub workflows by hand.
