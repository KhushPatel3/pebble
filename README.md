# K's Wall

## Run locally
    python3 -m http.server 8000      # then open http://localhost:8000

## Turn on sync (Supabase)
1. Create a project at supabase.com.
2. SQL Editor: run `schema.sql` once.
3. Authentication > URL Configuration: set Site URL and Redirect URLs to the address you host the wall at (and http://localhost:8000 for testing).
4. Copy the project URL and anon/publishable key into `config.js`.

## Publish
Upload these files to any static host (GitHub Pages, Netlify, Cloudflare Pages). Open the same address on each device and sign in with the same email.

## Tests
    node test.js

## Google Calendar
1. In Google Cloud Console create a project and enable the Google Calendar API.
2. Configure the OAuth consent screen (External, Testing) and add your own Google account as a test user.
3. Create an OAuth client ID of type "Web application". Add your site's address (and http://localhost:8000) under Authorised JavaScript origins.
4. Put the client ID in `config.js` (`googleClientId`) or in Planner settings.
5. Open Plan, press Connect Google Calendar.
Access tokens last about an hour; press Connect again when it expires. Sync runs only while the app is open. Do not run sync on two devices at the same moment.

## Planner
Add an estimate (`~90m`, `~2h`) to tasks, checklists or habits. See PLAN.md for the algorithm.
