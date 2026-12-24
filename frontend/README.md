# Fennec AI — Frontend

Next.js (App Router) frontend for Fennec AI. See the
[root README](../README.md) for the project overview, architecture, and
deployment notes. Note: this frontend was AI-generated under the author's
direction to demonstrate the backend; it is not presented as the author's
claimed skill set.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The API base URL defaults to
`http://localhost:8000` in development; override it with `NEXT_PUBLIC_API_URL`
(see [`.env.example`](.env.example)). The WebSocket URL is derived from the
API URL unless `NEXT_PUBLIC_WS_URL` is set.

## Scripts

- `npm run dev` — development server
- `npm run build` — production build
- `npm run start` — serve the production build
- `npm run lint` — ESLint
