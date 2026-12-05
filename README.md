# LinkedIn C2C Job & Recruiter Finder

The beginner-friendly app is in index.html, style.css and script.js, with shared validation in rules.mjs and a local Zod browser library in vendor/.

## Run and publish
Serve the project with `bun install` and `bun run dev`. The app uses this project's Lovable Cloud database and login service; opening index.html directly from disk is not supported because JavaScript modules need a web server. Use Lovable's Publish button to publish the connected app. A static hosting copy also needs this project's configured authentication return URLs.

## Data and accounts
Existing fictional listings are explicitly labeled Demo. No invented salary or experience values are assigned to them. Numeric and skills filters exclude listings without matching data. Salary filters compare your desired annual USD salary with the listing's maximum; experience filters show roles whose required years do not exceed your experience.

Register with an email and password, confirm the email, then log in. My Profile holds your name, account email (read-only), LinkedIn URL and optional phone. It personalizes recruiter email drafts.

Signed-in users can bookmark jobs, track applications as Applied, Pending, Interview or Rejected, and manage their own recruiter-posted listings. Posting requires permission to share recruiter contacts. Deleting a listing removes it from search, retaining application history. Database rules keep saved jobs, drafts, applications and profiles private. Fictional demo contacts cannot launch an email; all other email drafts must be reviewed and sent manually in your email app.
