# HauntDesk Live — Photo Update

Requires the Operations and Notification Preview updates already installed. This ZIP is a patch, not a full replacement project. It contains no credentials and does not replace your Wrangler configuration.

## Step 1 — Add the photo table
In Cloudflare, open **Storage & databases → D1 SQLite Database → hauntdesk-live → Console**. Copy the full contents of `migrations/0006_photos.sql` into the SQL console and execute. It creates only a new table and indexes; it does not delete or reset anything. Verify with:
```sql
SELECT name FROM sqlite_master WHERE type='table' AND name='haunt_photos';
```
The result should be `haunt_photos`.

## Step 2 — Upload and deploy
Extract this ZIP. Upload the contents into the root of your existing private `terroron66/hauntdesk-live` repository, preserving the folders (`app`, `lib`, `worker`, `migrations`, `tests`). Commit to main. Do not nest them in an extra folder. Cloudflare should build and deploy automatically. Wait for the latest deployment to show ready. Your existing DB binding, Supabase and push settings should remain unchanged; if needed confirm the existing settings are still present.

## Step 3 — Test on phones
Close and reopen the home-screen app or reload the site. Use demo pictures or pictures of consenting adults only in the beta.
1. Owner: More → Costume Inventory → + Costume. Save a test costume. Select Take Photo or Choose Photos on its card, then confirm the thumbnail appears. Tap to enlarge it. Assign the costume to an actor. Use Condition Photos for pictures of damage or cleaning needs.
2. Actor: open your own profile, find Actor Photos, and add a Profile Picture and/or Character & Makeup References. Sign out and back in; the images should persist. Actors can view normal photos of their own assigned costumes.
3. Manager: open a staff profile and costume inventory using permissions assigned by the owner. Verify unauthorized staff cannot see unrelated actor photos or condition photos.
4. Remove a test photo and confirm it disappears. Test uploads on Wi-Fi and cellular.

Images are privately served through the existing authenticated Worker, stored as compressed JPEGs in D1, not on GitHub or a public URL. No new keys, buckets, or subscriptions are required. This pilot supports up to 4 normal photos and 4 condition photos per costume, one replaceable headshot and 4 character/makeup references per profile. Images are resized/compressed to at most 320 KiB (1400 pixels on the longest edge, normally); supported input formats depend on the device's image decoder. Use JPG or camera capture if HEIC does not open. A shared capacity limit of 100 MiB or 1,000 photos across venues protects the beta; storage will need review before wider rollout. Do not upload sensitive documents, pictures of minors, or customer images. The beta is not yet approved for production personnel records. A future release can use dedicated private object storage with retention and cleanup policies.

## Verification
TypeScript, production Vite build, and automated database/permission tests passed locally. A mobile browser smoke test could not launch in the build environment because the Chromium executable was unavailable; verify camera and library uploads on your actual phones. The update has not been deployed to your live site by us.
