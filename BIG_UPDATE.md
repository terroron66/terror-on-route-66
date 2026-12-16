# HauntDesk Live — Cumulative Beta Update
December 15, 2026

This replaces the earlier **Photo Update** and **Button Update**; you no longer need to install them separately. It assumes your Operations and Notification Preview updates are installed. The patch contains complete source folders, but not account credentials, Wrangler settings, .env files, or package configuration.

## 1. Add the two photo tables
Open Cloudflare > Storage & databases > D1 SQLite Database > hauntdesk-live > Console.
Open APPLY_FIRST.sql from the extracted ZIP, select all, copy, paste into the SQL console, and Execute.
These statements create tables and indexes only if absent. They do not drop, reset, or rewrite existing records. Verify:
```sql
SELECT name FROM sqlite_master WHERE type='table' AND name IN ('haunt_photos','haunt_report_photos');
```
Both names should appear.

## 2. Upload the update
1. Extract the ZIP before uploading. Open your existing private GitHub repo: https://github.com/terroron66/hauntdesk-live
2. On the Code screen choose Add file > Upload files.
3. Drag the six extracted folders **app**, **lib**, **worker**, **public**, **migrations**, **tests** into the upload area, at the root of the repo. Do not upload the ZIP or an enclosing folder. The two root instruction files are for your reference and do not need uploading.
4. Commit to main with a message such as "HauntDesk Live cumulative beta update".
5. Cloudflare > Workers & Pages > hauntdesk-live > Deployments: wait until the new GitHub commit is Ready. Existing D1 binding and runtime variables should remain. No new secrets or paid services are needed.
6. Close and reopen the installed phone app, or reload https://hauntdesklive.com.

## 3. Test the workflows
- Owner > More > Appearance: light, dark, device setting. Preference is local to the device.
- Costume Inventory: create and assign a demo costume, upload item and condition pictures. Actor: open own profile and add a headshot, character/makeup references.
- Event Schedule: archive a closed event in Event History, verify payroll and attendance remain, restore it as closed. No permanent event deletion in this pilot.
- Show > Event Announcement: publish a demo announcement; actor should see it prominently on the Show screen for the selected published event.
- Report Issue: choose Maintenance, attach photo(s), submit. Authorized maintenance manager can open photos and add repair pictures.
- More > Incident Reports: create a fictional incident and attach photos, then review through an authorized Safety & Incidents account; verify an unrelated manager cannot see it. These are records, not emergency alerts. Continue to use in-person emergency procedures.
- More > Manager Permissions: choose a manager, departments and permitted actions for this venue. Grant Recruitment / HR plus View, Review, Contact and Manage Recruitment as appropriate. Grant Safety & Incidents plus View / Manage Incidents as appropriate. Grant paperwork and emergency contact permissions only to trusted roles. Confirm the restricted account cannot access other applicants or incidents.
- More > Recruitment: enable Demo Applications and save open positions. Open the link (https://hauntdesklive.com/?apply=terror) in a private browser or another phone. Use fictional names and example.test email addresses. Submit a test application. Back in the owner/authorized manager dashboard find it in New. Record review/notes. Accept for Interview, then Confirm. It moves to Awaiting Contact; no message is sent. Claim or assign a manager, reserve contact, open the preferred text/email/phone composer only when appropriate, record the outcome, schedule a demo audition and save a follow-up date. The other manager should see the assigned reviewer/contact history and not be able to claim or reserve duplicate contact. Approve Hire only after an interview; this creates a demo staff record. In Terror, an owner can prepare a separate invitation. The existing haunt website has not been changed. Disable demo applications once the test is finished.
- Actor profile > Emergency Contact: save a fictional demo profile; authorized owner/manager sees red Call Now on a valid saved phone number. Tap it and cancel to verify the confirmation. Confirm only if the number is one you control and you intend to dial it. The app logs a dialer request, not whether a call connected.
- Regression: schedule an actor, publish, confirm, check in with your configured test method, break, return and check out, review timekeeping. Verify notifications and the previous costume/venue tools.

## Known pilot limitations
Private beta, demo records only; the public form must not be advertised to real applicants yet. No real SSNs, tax records, ID images, sensitive incident evidence, or minor images. Use fictional data and demo/consenting adult photos. A public form is opt-in and rate-limited; production recruitment needs additional security, retention and privacy review. Approval does not send anything. Native text/email/phone composition is manual; the app does not send or verify delivery without an SMS/email provider. Follow-up due dates are shown inside the app, not scheduled outside it. Emergency calling opens the phone dialer rather than placing a silent call; phones may display their own additional confirmation. Report photos are compressed JPEGs, up to four per category, subject to existing photo limits. No Square integration was attempted. No live deploy or device validation was performed by the assistant.
