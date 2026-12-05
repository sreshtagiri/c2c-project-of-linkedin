# C2C Career Finder — Testing Report

**Date:** December 5, 2026 (UTC)
**Result:** Public features passed the checks below. Private-feature button flows passed isolated browser tests, but real signed-in database persistence is **not verified**.

## Test conditions and limits

- The existing blue-and-white app was tested in Chromium at **390 × 844** and **1280 × 1800**.
- Public searches used the real Lovable Cloud database and its **10 explicitly labeled demo listings**.
- Private-feature wiring was tested with a fake account and isolated, in-memory browser responses. These tests did **not** create any real account, job, profile, bookmark, draft or application.
- A temporary account was requested after permission was given, but the account-creation approval was ultimately declined. No personal account, personal information or real credentials were used.
- An invalid login used nonexistent dummy credentials. Registration was checked for validation only; no signup request or confirmation email was sent.
- A passed isolated test does **not** establish that the corresponding authenticated feature works against the real database.

## Results by requested area

| Area | Result | Evidence and remaining limits |
|---|---|---|
| **1. Registration and login** | **Partial** | Login/register forms open and toggle correctly. Invalid email and short registration password are blocked. A real request with nonexistent dummy login credentials returns “Invalid login credentials.” Hosted settings confirm email login and signup are enabled and email confirmation is required. Successful registration, email delivery/confirmation, and successful real login remain **unverified**. |
| **2. Profile saving** | **Isolated test passed; real save unverified** | The fake-account flow saves a display name and LinkedIn URL, leaves phone blank, and shows the saved result. Account email is read-only. Shared validation accepts optional phone and rejects unsafe LinkedIn URLs and blank names. Real authenticated write, refresh and read-back remain **unverified**. |
| **3. Job bookmarking** | **Isolated test passed; real save unverified** | Signed-out bookmark click opens login. Fake-account tests save/remove a bookmark, update the icon and saved count, and show the saved-job view. Real persistence and duplicate/concurrent requests remain **unverified**. |
| **4. Recruiter job posting** | **Isolated test passed; real posting unverified** | Fake-account tests post, edit and delete a dummy listing and read the updated listing through the dashboard. Reversed salary ranges fail validation. Listings require an authorization checkbox. Real writes and ownership enforcement between two signed-in users remain **unverified**. |
| **5. Job search and filters** | **Passed with stated limits** | Real database: 10 initial listings; “Java Developer” gives 3; US-only reduces that to 2; Dallas reduces it to 1; Clear restores all 10. Recruiter-posted-only gives 0 because current rows are demo data. Numeric filters exclude listings without supplied salary/experience. Automated tests verify combined keyword, location, skill, experience and salary matching, thresholds, US filtering and demo separation. Positive skill/salary/experience matches were tested using fixtures, not actual recruiter-posted rows. |
| **6. Application tracking** | **Isolated test passed; real tracking unverified** | Fake-account tests add a job as Pending, update it to Interview, read the changed status and interview count, and remove the record. Automated validation accepts exactly Applied, Pending, Interview and Rejected and rejects Hired. Real persistence remains **unverified**. |
| **7. Database connectivity and statistics** | **Public reads passed; authenticated writes unverified** | The live app loads all 10 demo rows. Database queries confirm the new search fields, saved-job and application structures, and access policies. Live active-listing and demo totals both show 10; matching totals change with search. Private saved/application/interview counts were tested only with fixtures. |
| **8. Mobile responsiveness** | **Passed for tested public views** | Phone and desktop checks found no horizontal overflow or JavaScript page errors. Job cards and details open through normal clicks. Phone screenshots were also inspected for the isolated profile and application views. Other browsers, tablets and real signed-in mobile sessions remain **unverified**. |
| **9. Security and access permissions** | **Checks passed; cross-account isolation unverified** | Basic security checks and the completed deep code review reported no findings. Live anonymous reads returned no private profile/bookmark/draft/application rows; anonymous job insertion failed, and an update targeting an existing demo listing returned no writable rows. Owner-scoped database policies were inspected. The private collections may be empty, so anonymous empty reads alone do not prove isolation of populated records. Two-user ownership tests and authenticated server-side validation probes remain **unverified**. The older dependency-scan result was not refreshed in this run. |

## Other checks

- **View Details:** Opens normally on phone and desktop and displays recruiter details and demo labels.
- **Email drafts:** Demo contacts cannot launch an email. Fake-account tests verify profile-personalized draft text, saving a draft, reading it in My Drafts, and deleting it.
- **Sign-out privacy:** An isolated test confirms the profile view disappears and the editable draft body is cleared after logout.
- **Automated tests:** **7 passed, 0 failed** across the finder rule tests and existing routing test.
- **App health:** Latest reported app build is successful; no JavaScript page errors were observed in the tested public or isolated flows.

## Issues addressed and retests

1. **Sticky navigation could intercept a job-details click.** Navigation no longer stays over scrolled controls. Normal View Details clicks passed at both tested sizes.
2. **Private data remained in editable fields after sign-out.** Sign-out now clears profile/job forms, personalized email fields, private collections and private counters. The isolated logout test passed.
3. **Growing reads could stop at the database row limit.** Reads now use ordered pages and dashboard totals use exact database counts. Current 10-row reads passed; a more-than-200-row live dataset was not available to stress-test pagination.
4. **Fictional rows could be confused with real opportunities.** Existing rows are explicitly marked Demo in cards and details and separated by source filtering. Database and browser checks confirmed 10 demo rows, with no invented salary or experience values.
5. **An anonymous-update test initially expected an error for a nonexistent row.** This was a test-assumption failure, not an observed permission vulnerability. It was corrected to target an existing demo row without changing its content and inspect returned writable rows. Retest passed: no rows were writable.
6. **One initial permissions script assertion failed.** After the correction above, it passed. The search, isolated button flows and automated suite were also rerun successfully.

**Known unresolved application bugs:** None demonstrated by the completed tests. This is not a claim that untested paths are bug-free.

## Remaining verification

The following remain blocked by the declined temporary-account creation:

- Successful real login and session persistence.
- New-user registration, confirmation email and first login.
- Real profile save and read-back after refresh.
- Real bookmark and draft save/delete persistence.
- Real recruiter post/edit/delete and search visibility.
- Real application status updates and private dashboard counts.
- Owner-versus-other-user isolation with populated private records.

No feature in this list is certified as working against the real authenticated database. No personal information or credentials were used, and no real listing was changed.
