# Leather Gateway

Full-stack web application for **Leather Gateway** — a leather buying house.
React (Create React App) frontend + Express/PostgreSQL backend with Cloudinary
image uploads and JWT admin authentication.

---

## Project Structure

```
├── CL/
│   ├── backend/            # Express API service (routes, db, server.js)
│   └── frontend/           # React app service (Create React App)
├── vercel.json             # Vercel Services config: services + public rewrites
├── .vercelignore           # Files excluded from the Vercel deploy
└── package.json            # Root scripts (Netlify only)
```

---

## Deploy on Vercel (Services)

The repo deploys as one Vercel project with two services, defined in
[`vercel.json`](vercel.json):

| Service | Root | Framework | Public path |
| --- | --- | --- | --- |
| `backend` | `CL/backend` | Express | `/api`, `/api/*`, `/uploads/*` |
| `frontend` | `CL/frontend` | Create React App | all other paths (`/*`) |

Each service builds in its own folder with its own `package.json`. The
frontend calls the API from the browser on the same domain (`/api/...`), so
no service binding is needed and the backend has no private URL variable.

### 1. Connect the repo

1. Go to <https://vercel.com/new> → **Import** your Git repository.
2. Vercel reads [`vercel.json`](vercel.json) and detects the two services.

### 2. Set environment variables

In **Project → Settings → Environment Variables**, add these for
Production (and Preview if you need it):

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (e.g. Neon / Supabase / Render Postgres). Must start with `postgresql://`. |
| `JWT_SECRET` | Secret string used to sign admin JWT tokens. Use a long random value. |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name (for image/PDF/video uploads). |
| `CLOUDINARY_API_KEY` | Cloudinary API key. |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret. |

Do **not** set `REACT_APP_API_URL`. In production it must be empty, so the
frontend calls `/api/*` on the same domain as the site.

### 3. Database setup

The backend expects a PostgreSQL database with `users`, `pages`, `products`,
`settings`, and `contact_messages` tables. Run the schema/seed scripts once
against your hosted Postgres instance:

```bash
cd CL/backend
npm install
npm run seed
```

Set `DATABASE_URL` in `CL/backend/.env` before you run the script.

### 4. Deploy

Click **Deploy**. Vercel installs and builds each service in its own folder:
`CL/backend` as an Express function and `CL/frontend` as a static React app.

### How routing works on Vercel

- `/api` and `/api/*` → the `backend` service (path prefix is kept, so
  Express routes stay at `/api/...`)
- `/uploads/*` → the `backend` service (legacy uploaded files)
- any other path → the `frontend` service (Create React App SPA fallback to
  `index.html` for React Router)

### Limits to know

- **Request body size:** Vercel Functions accept up to **4.5 MB** per request
  by default. Image uploads through `/api/upload` work up to that size.
  Larger files (videos, PDFs up to 30–50 MB) return `413 FUNCTION_PAYLOAD_TOO_LARGE`.
- **Local uploads:** files in `CL/backend/uploads` are not deployed. New
  uploads go to Cloudinary. Run `node migrate-assets.js` locally to move old
  local images to Cloudinary.
- **Time limit:** `vercel.json` sets `memory: 1024` and `maxDuration: 30`
  seconds for the backend functions.

---

## Local development

Run both services together the way Vercel does:

```bash
vercel dev --local
```

Or run them separately:

### Backend

```bash
cd CL/backend
npm install
npm run dev      # nodemon, runs on http://localhost:5000
```

Create `CL/backend/.env` with the variables listed above.

### Frontend

```bash
cd CL/frontend
npm install
npm start        # runs on http://localhost:3000
```

`CL/frontend/.env.development` sets `REACT_APP_API_URL=http://localhost:5000`
so the dev server talks to the local backend.
