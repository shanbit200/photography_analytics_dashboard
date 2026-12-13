# Photography Analytics Dashboard

FastAPI (Python) + React (Vite, Recharts) dashboard that analyses the photos you pick from **Google Photos**:
cameras, focal lengths, apertures, ISO, shutter speeds, resolution, ratings, a monthly timeline and a
weekday × hour heatmap of when you shoot. Includes a gallery with a metadata lightbox and star ratings.

## How Google Photos is used

Since 31 March 2025 Google no longer lets third-party apps read a user's whole library through the Library API.
This app therefore uses the **Google Photos Picker API**:

1. The user signs in with Google (scope `photospicker.mediaitems.readonly`).
2. *Import → Choose photos* creates a picker session and opens Google Photos in a new window.
3. The user selects photos and presses **Done**; the app polls the session, then imports in the background.
4. For each photo it stores the metadata (camera, focal length, aperture, ISO, exposure, size, capture time)
   and a resized copy (`IMAGE_SIZE`, default 1024px), because Google's `baseUrl`s expire after ~60 minutes.

Re-picking a photo updates it rather than duplicating it. Videos are skipped.

## Project layout

```
backend/app/       FastAPI app (main.py, auth.py, picker.py, photos.py, analytics.py, models.py, demo.py)
frontend/          React + Vite app (built into frontend/dist and served by FastAPI in production)
Procfile           Heroku web process (uvicorn)
package.json       Root build script so Heroku's Node buildpack builds the frontend
requirements.txt   Python dependencies; .python-version pins Python for Heroku
app.json           Heroku app manifest (buildpacks + env vars)
```

## 1. Google Cloud setup (one time)

1. Create a project at <https://console.cloud.google.com/>.
2. **APIs & Services → Library**: enable **Google Photos Picker API**.
3. **OAuth consent screen**: External, add your email as a test user, and add the scope
   `https://www.googleapis.com/auth/photospicker.mediaitems.readonly` (plus `openid`, `email`, `profile`).
4. **Credentials → Create credentials → OAuth client ID → Web application**. Authorized redirect URIs:
   - `http://localhost:8000/auth/callback` (local)
   - `https://<your-app>.herokuapp.com/auth/callback` (Heroku)
5. Copy the client ID and secret.

## 2. Free database

Heroku Postgres no longer has a free plan, so use any free Postgres and paste its URL into `DATABASE_URL`:

- **Neon** (<https://neon.tech>) — 0.5 GB free; use the *pooled* connection string.
- **Supabase** (<https://supabase.com>) — 500 MB free; use the *Session pooler* URI.

Both `postgres://` and `postgresql://` URLs work. Each cached image is ~100–250 KB at 1024px, so ~2,000 photos fit
in a 0.5 GB tier; lower `IMAGE_SIZE` (e.g. 640) to fit more. Without `DATABASE_URL` the app uses a local SQLite file.
Tables are created automatically on startup.

## 3. Run locally

```bash
cp .env.example .env        # fill in GOOGLE_CLIENT_ID / SECRET (optional: demo mode works without them)
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn backend.app.main:app --reload --port 8000
```

In a second terminal:

```bash
cd frontend && npm install && npm run dev
```

Open <http://localhost:5173>. Without Google credentials, click **Explore with demo data** (420 synthetic photos).
To test the production build instead, run `npm run build` in `frontend/` and open <http://localhost:8000>
(set `FRONTEND_URL=` empty in `.env` so login returns to port 8000).

## 4. Deploy to Heroku

```bash
git init && git add . && git commit -m "Initial commit"
heroku create your-app-name
heroku buildpacks:add --index 1 heroku/nodejs
heroku buildpacks:add --index 2 heroku/python
heroku config:set \
  SECRET_KEY=$(python3 -c "import secrets;print(secrets.token_urlsafe(48))") \
  BASE_URL=https://your-app-name.herokuapp.com \
  DATABASE_URL='postgresql://user:pass@host/db?sslmode=require' \
  GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... \
  DEMO_MODE=false
git push heroku main
heroku open
```

The Node buildpack runs the root `build` script (builds `frontend/dist`); the Python buildpack installs
`requirements.txt`; the `Procfile` starts uvicorn, which serves both the API and the built React app.
Heroku no longer has free dynos — the cheapest is **Eco** (~$5/month, sleeps when idle). Do **not** leave `FRONTEND_URL`
set on Heroku.

Imports run as a background task after the request returns, so they aren't cut off by Heroku's 30-second
request timeout. If a dyno restarts mid-import, simply pick the photos again.

## AI Analytics

The **AI Analytics** page sends each photo's cached copy plus its camera settings to an AI model once, and stores
the result (quality score 1–10, genre, mood, colours, composition checks, title and caption) in the `photo_ai` table.
From that it shows keeper rate, best light, score distribution, an AI Coach summary, portfolio picks and a chat.

| Config var | Default | |
| --- | --- | --- |
| `OPENAI_API_KEY` | – | Required to analyse real photos (platform.openai.com → API keys) |
| `OPENAI_MODEL` | `gpt-6-luna` | Any OpenAI model with image input and Structured Outputs |
| `AI_PROVIDER` | `openai` | Set to `anthropic` (with `ANTHROPIC_API_KEY`) to use Claude instead |
| `AI_IMAGE_DETAIL` | `auto` | `low` makes each photo cheaper to analyse |
| `AI_MAX_PER_RUN` | `500` | Most photos analysed per click |

Photos are analysed only when you ask, and only once unless you re-analyse. Any photo already in the library can
be analysed: everything not yet analysed (**Analyse** on the AI Analytics page), every photo again (**Re-analyse all**),
a selection (**Select → Analyse with AI** in Photo Explorer), or one photo (**Analyse photo** in its viewer). The demo account uses fake analysis and needs no key.

## Downloads

In **Photo Explorer**, filter by AI score (8+, 7+, 6+, below 6, not analysed) and sort by **Highest AI score**.
**Download** gives every photo matching the filters (up to 2,000) as a ZIP with `images/` and `photos.xlsx`, or the
Excel sheet alone; in **Select** mode, **Download ZIP** takes just the selected photos. The sheet lists each image's
file name (with a link to it inside the ZIP), camera metadata, star rating, portfolio status and the AI analysis.
Images are the resized copies the dashboard caches; originals stay in Google Photos.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/auth/login`, `/auth/callback` | Google OAuth |
| POST | `/auth/demo`, `/auth/logout` | Demo sign-in / sign out |
| GET | `/api/me`, `/api/config` | Current user / feature flags |
| GET | `/api/analytics?start&end&camera&min_rating` | All dashboard aggregates |
| GET | `/api/photos?page&page_size&sort&…filters` | Gallery page |
| GET | `/api/photos/{id}/image` | Cached image |
| PATCH / DELETE | `/api/photos/{id}` | Rate / remove (never touches Google Photos) |
| GET | `/api/filters` | Camera list and date span |
| POST | `/api/picker/sessions` | Start a Google Photos picking session |
| GET | `/api/picker/sessions/{id}` | Poll whether the user finished picking |
| POST | `/api/picker/sessions/{id}/import` | Start the background import |
| GET | `/api/picker/jobs/{id}` | Import progress |

## Notes

- Capture times come from Google Photos in UTC, so the hour heatmap is in UTC.
- Focal lengths are as recorded by the camera (phone focal lengths are not 35mm-equivalent).
- Google's Picker API does not expose lens model, so analytics are per camera body.
