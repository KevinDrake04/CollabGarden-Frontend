# CollabGarden Frontend

CollabGarden connects New Jersey businesses with local content creators. This repository is the web client. A separate backend API provides accounts, profiles, campaigns, collaborations, and administration.

## Technology stack

- React and TypeScript
- Vite
- React Router
- Tailwind CSS and HeroUI
- Lucide icons
- Supabase Auth for optional Google sign-in
- pnpm

Email and password accounts are handled by the backend. Google sign-in uses Supabase Auth, and the client then confirms that session with the API. Google sign-in stays off unless the environment variables below enable it.

## Local development

Use Node.js 22.12 or later and pnpm. Node.js 20.19 or later on the 20.x release also works. The Docker image uses Node.js 22 and pnpm 10.

```bash
pnpm install
```

Copy `.env.example` to `.env.local`, then set `VITE_API_URL` to the backend origin. For the API on this machine, use `http://127.0.0.1:8000`.

```bash
pnpm dev
```

Open http://localhost:5173. The backend must allow that origin.

## Environment variables

The client reads these variables:

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Backend origin, with no trailing slash. Local development uses `http://127.0.0.1:8000`. |
| `VITE_GOOGLE_OAUTH_ENABLED` | Set to `true` to offer Google sign-in. Any other value keeps it disabled. |
| `VITE_SUPABASE_URL` | Supabase project URL. Leave empty while Google sign-in is disabled. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key. Leave empty while Google sign-in is disabled. |

Google sign-in is shown only when the flag is `true`, both Supabase values are set, and the page is a secure context. `.env.example` lists every supported variable. Copy it to `.env.local` for local work. `.env.local` is ignored by git. Set the same variables in the hosted environment. Vite includes `VITE_` values in the client build, so a change requires a new build.

## Docker

Docker is optional. With Docker Desktop running:

```bash
docker compose up --build
```

The Compose service runs `pnpm dev` and publishes port 5173. Stop it with `docker compose down`.

Compose mounts the project directory, so the dev server reads the host `.env.local`. API requests run in the browser. When the API runs on the Windows host, keep `VITE_API_URL` at `http://127.0.0.1:8000` and open http://localhost:5173. The host browser can reach the API at that address. `host.docker.internal` is the host name seen by a process inside the container. This dev server leaves API calls to the browser, so the local address stays correct.

`.dockerignore` keeps `.env.local` out of the image. The Compose mount supplies it when the dev server starts.

## Features

Administrators approve business and creator accounts. Approved profiles are the ones listed in the public directory.

### Public

- Landing page and New Jersey county map
- Directory of businesses, creators, and open campaigns, with search, county, and offer filters
- Public business and creator profiles
- Open campaign discovery. Drafts stay hidden. Campaigns whose end date is before today are hidden in this app. That filter is not enforced by the API, and `/campaigns` opens the same Discover campaign list
- Sign up as a business or creator, then sign in and sign out
- Terms of Use, Privacy Policy, and contact form

### Creators

- Dashboard for applications, open campaigns, and deliverables
- Apply to open campaigns, withdraw a pending application, and follow application status
- Save and submit deliverables for accepted campaigns
- Update the public profile, photo, social links, and sample posts

### Businesses

- Dashboard for campaigns and deliverable review
- Create, edit, and close campaigns
- Accept or reject creator applications
- Approve deliverables or request a revision
- Update the business profile, logo, counties, and collaboration types. Contact email, phone, and website stay on the business account and are not shown on the public profile

### Administrators

- Overview of pending accounts, the waitlist, and campaigns
- Approve, suspend, or restore business and creator accounts
- Review and update waitlist status. Marking a row invited does not send an invitation email
- Review campaigns across the platform
- Read messages submitted through Contact Us

## Production build

```bash
pnpm build
pnpm preview
```

`pnpm build` typechecks the project and writes the static site to `dist`. `pnpm preview` serves that build at http://localhost:4173.

## Deployment

The production site is a static Vite build on Vercel. Use pnpm, build with `pnpm build`, and publish `dist`. `vercel.json` sends client routes to `index.html` and sets `Referrer-Policy: no-referrer` on `/auth/callback`.

Set `VITE_API_URL` to the deployed API origin. Set `VITE_GOOGLE_OAUTH_ENABLED`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY` in the Vercel project as well. Leave Google sign-in disabled until the API accepts Supabase Google sessions and the Supabase project allows the production `/auth/callback` URL.

The frontend depends on the CollabGarden API for authentication, directories, profiles, campaigns, applications, deliverables, contact messages, and administration. The API must allow the deployed site origin.
