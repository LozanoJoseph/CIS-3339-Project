# Final verification: F1 / F2 / B2 / D2

Run from repository root: `node --test tests/review.test.cjs`. These tests use mocked dependencies for isolated logic and static checks; they do not replace a full build or real database tests.

With MongoDB running, open two terminals. In the first, `cd backend`, `npm install`, `npm run db:init`, `npm start`. In the second, `cd frontend`, `npm install`, `npm run build`, `npm run preview`. Stop any Vite dev server first. Preview deliberately uses `http://localhost:5173`, matching the committed single-origin CORS configuration. Open a third terminal in the repository root and run `node tests/live-smoke.cjs`. It checks public health, real login for both course roles, rejected tokens, validation, not-found and viewer denial, configured CORS, seeded read endpoints, and the production HTML and SPA fallback. It does not write data or print tokens. Run against the dedicated course database, not production.

Browser checks still required:
- Log in as editor, open Dashboard and all three lists, check charts and search, open client details and refresh. Confirm browser console has no uncaught errors. Create/update/delete **disposable** client, event and service records (remove registrations first); verify form validation and navigation. Do not delete shared seed records.
- On a list while logged in, stop backend, reload, confirm readable error and Retry. Restart backend and click Retry; data should return. Test each list. Use Network throttling to view loading; search for a nonexistent record to view empty state.
- To test 401, change the stored `authToken` in DevTools to a syntactically valid, unexpired token with an invalid signature (e.g. change a character in the middle of its signature), then refresh a protected route. Confirm login redirect and storage clearing. Log in again. Do not share JWTs in screenshots.
- Log in as viewer; verify editor-only navigation and actions are unavailable. Log out and refresh.
- If hosting externally, set `VITE_ROOT_API` before build and `CORS_ORIGIN` to that exact frontend origin; repeat the browser/API checks on the real deployment. Netlify rewrite is configured, not evidence of live hosting.

A simulated unexpected database error is tested in the isolated suite. Do not deliberately damage the shared database to force a 500.
