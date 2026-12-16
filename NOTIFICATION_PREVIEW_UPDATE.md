# HauntDesk Live — Notification Preview + Costume Button Update

Install this incremental update over the already-deployed Operations Update. It does not replace your existing Cloudflare configuration, domain, Supabase, D1 data, users, VAPID signing key, lockfile or application state.

## 1. Add the database table (before upload)
In Cloudflare → Storage & databases → D1 → hauntdesk-live → Console, execute the complete SQL in migrations/0005_push_previews.sql. It is additive and safe to run again. No rows or tables are deleted. Your existing push registrations continue to work with their generic notifications.

## 2. Preserve your Web Push contact address
In GitHub, check your EXISTING wrangler.jsonc (do not replace it). If it does not already have VAPID_SUBJECT under vars, add this line inside the current vars object, using a comma where needed:
    "VAPID_SUBJECT": "mailto:terror.on.66@gmail.com"
Alternatively, if managing runtime variables in the Cloudflare dashboard, the top-level setting "keep_vars": true preserves dashboard environment variables on subsequent Wrangler deployments. Keep all your existing values and D1 binding. Never add VAPID_PRIVATE_JWK, SUPABASE_SECRET_KEY, auth tokens, or other secrets to GitHub.
Cloudflare reference: https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth

## 3. Upload incremental files
Unzip HauntDesk_Live_Notification_Preview_Update.zip. At the ROOT of the existing private terroron66/hauntdesk-live repository, upload the extracted folders (app, worker, public, migrations, tests) and optional this guide, preserving paths. Do not upload the ZIP itself. The folder contains only changed or new source files. Commit and wait for the Cloudflare Git deployment to finish. Confirm VAPID_PRIVATE_JWK and VAPID_SUBJECT still appear in runtime variables and secrets. Do not generate or rotate keys.

## 4. Opt in and test
- On iPhone, close/reopen the installed home-screen app; wait for any service-worker update, and reopen again if the old screen remains. Go to More → Notifications → Enable Notification Previews. If not already subscribed, enable or refresh push registration first. No need to delete or reinstall the app.
- Use a separate manager account in Chrome. Compose a staff message, check Send Push Alert and Include Message Preview, send. You should see the sender, subject and short body. If the notification shows no text, check the device notification preview settings, and retry after reopening the home-screen app to load the updated service worker.
- Send a non-sensitive maintenance or section-lead report from a different authorized actor. An eligible opted-in manager should see the issue category, section and short description.
- Test a private, staff, or customer report: only a generic alert should appear, even for an opted-in recipient. It is still routed to authorized accounts.
- Hide Notification Previews restores generic alerts without turning push off. New/existing registrations default to no previews until explicitly enabled per device. Targeted messages default to preview OFF for senders, announcements default to preview ON when push selected. The sender can opt out per message. Current OS settings may hide previews.
- Preview text is encrypted using RFC 8291 / RFC 8188 Web Push. Lock-screen previews can be read by people near the phone; never include confidential information in preview-enabled messages/operational reports. Previously delivered or in-flight alerts cannot be recalled. Actual handset delivery is still best effort. Use radios and established emergency procedures; do not depend on notifications for safety.
- SMS remains generic and is still optional; no extra provider or paid service is necessary for Web Push previews.

## Costume inventory
More → Costume Inventory → + Costume (pink primary button, full-width on phones) → fill Name, Tag, Size, Condition and optional Care Notes → Save Costume. Select a staff member and Assign Costume. The actor sees it in More → My Costumes. To bring the item back to inventory, choose a return condition and Return Costume. The update fixes a missing wardrobe color token that made the Add Costume action nearly invisible.

## Verification
All ten automated suites pass, including a separate Node cryptographic decryption of the payload, opt-in/out, sender suppression, privacy of sensitive issue types, reassigned device privacy, and the service worker's preview rendering/fallback. TypeScript and production build pass. Tested with mocked push providers, not a handset or deployed Worker. Keep beta profiles, issues, and hours fictional and validate using two accounts.
