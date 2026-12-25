# Leather Gateway

Full-stack web application for **Leather Gateway** — a leather buying house.
React (Create React App) frontend + Express/PostgreSQL backend with Cloudinary
image uploads and JWT admin authentication.

---

## Project Structure

```
├── CL/
│   ├── backend/            # Express API (routes, db, server.js)
│   └── frontend/           # React app (Create React App)
├── api/
│   └── index.js            # Vercel serverless function (wraps Express)
├── vercel.json             # Vercel build, function and rewrite config
├── .vercelignore           # Files excluded from the Vercel deploy
└── package.json            # Root scripts + shared backend deps
```

---

## Deploy on Vercel

### 1. Connect the repo

1. Go to <https://vercel.com/new> → **Import** your Git repository.
2. Vercel reads [`vercel.json`](vercel.json), so the settings are pre-filled:
   - **Install command:** `npm install` (root)
   - **Build command:** `npm run vercel-build`
   - **Output directory:** `CL/frontend/build`
   - **Function:** `api/index.js`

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

Click **Deploy**. Vercel installs the root deps, runs
`npm run vercel-build` (which installs the frontend deps and builds the React
app), and deploys `api/index.js` as a Node function.

### How routing works on Vercel

- `/api` and `/api/*` → the `api/index.js` Express function
- `/uploads/*` → the `api/index.js` function (legacy uploaded files)
- any other path → `index.html` (SPA fallback for React Router)

### Limits to know

- **Request body size:** Vercel Functions accept up to **4.5 MB** per request
  by default. Image uploads through `/api/upload` work up to that size.
  Larger files (videos, PDFs up to 30–50 MB) return `413 FUNCTION_PAYLOAD_TOO_LARGE`.
- **Local uploads:** files in `CL/backend/uploads` are not deployed. New
  uploads go to Cloudinary. Run `node migrate-assets.js` locally to move old
  local images to Cloudinary.
- **Time limit:** `vercel.json` sets `maxDuration: 30` seconds for the API.

---

## Local development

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
