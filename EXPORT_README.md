# C2C Career Finder — Project Export

This ZIP contains the updated project source, database change files, automated tests and the complete testing report.

## Main application files
- `public/finder/index.html`
- `public/finder/style.css`
- `public/finder/script.js`
- `public/finder/rules.mjs`
- `public/finder/vendor/zod.js`

## Run
Extract the ZIP, install Bun, then run `bun install` and `bun run dev` from the extracted project folder. Open the local address printed by the server. Do not double-click index.html: the app uses JavaScript modules and needs a web server.

The app requires its existing Lovable Cloud service for jobs, accounts and saved records. This ZIP is source code, not an offline database backup. Environment files, private credentials, installed dependencies, build output and repository metadata are not included. A separate deployment requires its own configured environment and authentication return URLs. No private server keys are supplied.

## Verification
See `TESTING_REPORT.md` for passed tests and limitations. Real successful registration/login, private saves and two-user access tests remain unverified because temporary-account creation was declined. Demo jobs are explicitly labeled fictional.
