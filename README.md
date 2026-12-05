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
