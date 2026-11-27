# CollabGarden NJ Frontend

CollabGarden NJ connects New Jersey businesses with local content creators to discover opportunities, manage campaigns and collaborate.

## Tech Stack

- React
- TypeScript
- Vite
- React Router
- Tailwind CSS
- HeroUI

## Getting Started

Requires Node.js 22 and pnpm 10.



Install dependencies:
```
pnpm install
```

Copy `.env.example` to `.env.local` and configure the environment variables for your development environment.



Start the development server:
```
pnpm dev
```

The frontend runs at [http://localhost:5173](http://localhost:5173).

## Available Commands

| Command        | Description                  |
| -------------- | ---------------------------- |
| `pnpm dev`     | Start the development server |
| `pnpm build`   | Build the frontend           |
| `pnpm preview` | Preview the production build |

The project can also be run using Docker:
```
docker compose up --build
```

## Deployment

The frontend is hosted on Vercel and communicates with a separate backend API. Environment variables are configured for each deployment environment.
