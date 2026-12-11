# ImpactLens

**Software Dependency & Change Impact Analyzer**

ImpactLens is a planned MERN application for developers and engineering teams. It models services, data stores and other architecture components so teams can estimate which parts of a system could be affected by an incompatible change or failure.

In a system with many interconnected services, shared dependencies and indirect callers make manual impact assessment difficult. ImpactLens will let users record relationships, explore them in an interactive graph and analyze a component before changing it.

## Planned MVP

- Manage architecture projects, components and directed dependencies.
- Explore a graph with automatic layout, component types and criticality, selection, zoom, pan and impact highlighting.
- Analyze direct dependencies, direct and indirect dependents, shortest propagation paths, critical impact, blast radius and relevant circular dependencies.
- See dashboard statistics derived from saved project data. Use repeatable sample data to explore disconnected components, shared dependencies and cycles.

`Order Service → Payment Service` means Order Service depends on Payment Service. To estimate the impact of a Payment Service change, ImpactLens follows incoming dependency edges to Order Service and then to its dependents. The resulting report describes potential impact from the modeled relationships. Confirming a runtime failure requires runtime evidence.

## Planned stack

React, Vite, Tailwind CSS, React Flow, React Router, Axios and Lucide React for the client. Node.js, Express, JavaScript ES modules, Mongoose, MongoDB and Zod for the server, with dotenv and CORS for configuration. Vitest and Supertest will cover graph and API behavior, with Postman for manual API verification.

## Architecture

```mermaid
flowchart LR
    UI[React and Tailwind] -->|GET /api/health| API[Express]
    API --> Driver[Mongoose connection]
    Driver -->|ping| DB[(MongoDB)]
```

The API starts after a successful database connection and ping. Express application creation sits apart from startup so Supertest can exercise it directly. Each MongoDB project document embeds its components and directed dependencies. A project deletion removes the entire document, and metadata changes update only the project name or description.

## Run locally

Use Node.js 22.12 or later, npm and a running MongoDB instance. The server template defaults to local MongoDB. To use Atlas, put its connection string in `server/.env` and keep that file private.

From the repository root, set up the server in one PowerShell terminal.

```powershell
Set-Location server
npm ci
Copy-Item .env.example .env
npm run dev
```

Set up the client in a second terminal.

```powershell
Set-Location client
npm ci
Copy-Item .env.example .env
npm run dev
```

Copy the templates on the first run. Keep existing `.env` files when rerunning. Open the client at `http://127.0.0.1:5173`. It calls the API given by `VITE_API_URL`, which defaults to `http://127.0.0.1:3000`. Set `CLIENT_ORIGIN` on the server to the client origin if you change it. Vite embeds `VITE_` settings in the client bundle, so keep secrets in server configuration.

## API and verification

`GET /api/health` returns `200` with `{"status":"ok","mongodb":"connected"}` after a database ping. If the running API cannot reach the database, it returns `503` with `{"status":"unavailable","mongodb":"disconnected"}`. The client shows the result and lets you retry.

| Project endpoint | Result |
| --- | --- |
| `POST /api/projects` | `201` with the new project and empty graph arrays. Send a `name` and an optional `description`. |
| `GET /api/projects` | `200` with project summaries and component and dependency counts. |
| `GET /api/projects/:projectId` | `200` with the complete project document. |
| `PATCH /api/projects/:projectId` | `200` with the updated project. Send `name`, `description` or both. |
| `DELETE /api/projects/:projectId` | `204` with an empty body. |

Project responses with a body wrap the result in `data`. Errors include an `error` object with a stable `code`, a `message` and validation `details` when applicable.

Run these checks from the repository root. The server suite requires MongoDB on `127.0.0.1:27017` and writes only to a uniquely named test database that it removes afterward.

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
npm --prefix server test
npm --prefix client run build
```

## Development status and limitations

M03 provides the project API and embedded graph schemas. The React client currently shows connection status. Graph editing, graph analysis and the final demonstration are planned. The assessment MVP is scoped for local single-user use.
