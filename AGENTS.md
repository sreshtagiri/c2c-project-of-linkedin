<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- The user-facing app is plain HTML/CSS/JS in public/finder (index.html, style.css, script.js); src/routes/index.tsx only embeds it. Why: user asked for beginner-friendly vanilla files.
- Jobs and recruiter data live in the Cloud jobs table; public/finder/script.js reads it with supabase-js from CDN. Why: vanilla files need a real backend.
- Shared pure search rules and Zod schema factories live in public/finder/rules.mjs; use the locally vendored Zod browser module. Why: the vanilla app and tests must apply the same rules without a remote runtime import.
- Any authenticated user can post listings, and database owner policies authorize management; deletion archives listings. Why: no privileged recruiter role was requested, and saved/application history must survive listing removal.
- Read growing collections in ordered pages and count dashboard totals with exact database counts. Why: client row limits must not silently truncate search or statistics.
