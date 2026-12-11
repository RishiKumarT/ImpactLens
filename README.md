# ImpactLens

**Software Dependency & Change Impact Analyzer**

ImpactLens is a MERN application for developers and engineering teams. It models services, data stores and other architecture components so teams can estimate which parts of a system could be affected by an incompatible change or failure.

In a system with many interconnected services, shared dependencies and indirect callers make manual impact assessment difficult. ImpactLens lets users record those relationships and exposes an impact report through its API.

## Architecture management

- Create, search, edit and delete projects. The dashboard shows project, component and dependency totals from the API.
- Open a project to view its architecture summary, register components, set types and criticality, filter the inventory and manage directed dependencies.
- Component deletion removes its incoming and outgoing edges. The workspace updates its counts and both lists from the saved project.
- The graph endpoints provide impact, propagation paths, blast radius and cyclic groups. The interactive graph and impact views are planned for M07.

`Order Service → Payment Service` means Order Service depends on Payment Service. To estimate the impact of a Payment Service change, ImpactLens follows incoming dependency edges to Order Service and then to its dependents. The resulting report describes potential impact from the modeled relationships. Confirming a runtime failure requires runtime evidence.

## Stack

React, Vite, Tailwind CSS, React Router, Axios and Lucide React power the client. The server uses Node.js, Express, JavaScript ES modules, Mongoose, MongoDB and Zod, with dotenv and CORS for configuration. Vitest and Supertest cover graph and API behavior. Client contract tests use Node’s built-in test runner.

## Architecture

```mermaid
flowchart LR
    UI[React workspace] -->|Axios JSON requests| API[Express routes]
    API --> Services[Project and graph services]
    Services --> Driver[Mongoose]
    Driver --> DB[(MongoDB)]
    Services --> Analysis[Graph engine]
```

The API starts after a successful database connection and ping. Express application creation sits apart from startup so Supertest can exercise it directly. Each MongoDB project document embeds its components and directed dependencies. A project deletion removes the entire document, and metadata changes update only the project name or description. The client uses project summaries on the dashboard and one full project read for all workspace tabs. After a confirmed graph mutation, it refreshes the workspace snapshot.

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

`GET /api/health` returns `200` with `{"status":"ok","mongodb":"connected"}` after a database ping. If the running API cannot reach the database, it returns `503` with `{"status":"unavailable","mongodb":"disconnected"}`. On desktop, the sidebar shows the result and lets you retry.

| Project endpoint | Result |
| --- | --- |
| `POST /api/projects` | `201` with the new project and empty graph arrays. Send a `name` and an optional `description`. |
| `GET /api/projects` | `200` with project summaries and component and dependency counts. |
| `GET /api/projects/:projectId` | `200` with the complete project document. |
| `PATCH /api/projects/:projectId` | `200` with the updated project. Send `name`, `description` or both. |
| `DELETE /api/projects/:projectId` | `204` with an empty body. |

Project responses with a body wrap the result in `data`. Errors include an `error` object with a stable `code`, a `message` and validation `details` when applicable.

### Components and dependencies

The paths below are relative to `/api/projects/:projectId`.

| Method and path | Result |
| --- | --- |
| `POST /components` | `201` with the created component. Send `name`, `type`, `criticality` and an optional `description`. |
| `GET /components` | `200` with this project's components. |
| `GET /components/:componentId` | `200` with a component from this project. |
| `PATCH /components/:componentId` | `200` with the updated component. Send one or more metadata fields accepted at creation. |
| `DELETE /components/:componentId` | `204`. Removes the component and all its incoming and outgoing dependencies. |
| `POST /dependencies` | `201` with the created dependency. Send `sourceComponentId`, `targetComponentId` and an optional `description`. |
| `GET /dependencies` | `200` with this project's directed dependencies. |
| `DELETE /dependencies/:dependencyId` | `204` with an empty body. |

Example component body for `POST /components`:

```json
{"name":"Orders API","type":"MICROSERVICE","criticality":"HIGH","description":"Receives checkout requests"}
```

Example dependency body for `POST /dependencies`. Replace both example ObjectIds with component IDs from the selected project. The source depends on the target.

```json
{"sourceComponentId":"507f1f77bcf86cd799439011","targetComponentId":"507f1f77bcf86cd799439012","description":"Reads inventory availability"}
```

The API accepts reverse edges and cycles. Invalid input and self-dependencies return `400`. Resources outside the selected project or missing resources return `404`. Duplicate directed pairs, graph capacity conflicts and guarded writes whose failure can no longer be classified return `409`. Each project supports up to 200 components and 2,000 dependencies. After a graph write conflict, refresh the project before retrying.

### Graph and change impact

All three endpoints return `200` with their result under `data`.

| Method and path relative to `/api/projects/:projectId` | `data` fields |
| --- | --- |
| `GET /graph` | `components` and `dependencies`, including isolated components, in stored array order. |
| `GET /analysis/cycles` | `cyclicComponentGroups`, an array of groups of component IDs. |
| `GET /analysis/impact/:componentId` | The impact report described below. |

Component records contain string `_id`, `name`, `description`, `type`, `criticality`, `createdAt` and `updatedAt`. Dependency records contain string `_id`, `sourceComponentId`, `targetComponentId`, `description`, `createdAt` and `updatedAt`. Timestamps are ISO 8601 strings. Errors use the same envelope as project CRUD. Invalid identifiers return `400`. A missing project or a missing selected component in that project returns `404`. An inconsistent stored graph returns a generic `500`.

| Impact report fields | Type and order |
| --- | --- |
| `selectedComponent` | Component record. |
| `totalComponentCount`, `totalImpactedCount` | Integer counts, including isolated components in the total and excluding the selection from impact. |
| `directDependencies` | Component records in stored edge order. |
| `directDependents`, `indirectDependents`, `impactedComponents` | Component records in breadth-first discovery order. A component reached by a direct edge appears only in the direct classification. `impactedComponents` is the direct list followed by the indirect list. |
| `blastRadiusPercentage` | Unrounded number. Divide the impacted count by the count of all other project components, then multiply by 100. A singleton returns zero. |
| `impactPaths` | `{ componentId: string, path: string[] }[]` in impacted-component order. Each representative shortest path starts at the selection and ends at its dependent. |
| `impactedCriticalComponents` | Component records with `CRITICAL` criticality in impacted-component order. |
| `cyclicComponentGroups` | `string[][]` restricted to groups intersecting the selection or impacted set. Members and groups follow stored component order, with groups ordered by their first member. |

The server reads the embedded project graph once. `A → B` means A depends on B, so breadth-first search follows reverse edges from a changed component to find dependents. Stored edge order breaks shortest-path ties. Tarjan's algorithm finds strongly connected groups along the stored edge direction. A group identifies mutually reachable components and can contain multiple cycles. The recursive implementation is bounded by the 200-component project limit.

Graph construction and traversal take `O(V + E)` time. Building the complete report also takes time and space proportional to the total length of the returned paths, which can be quadratic in a long chain. Reports describe potential impact given the stored dependencies.

For a manual check, create `A → B` and `B → C` with `D` disconnected. Select C. The direct list contains B, the indirect list contains A, and the report gives paths `C → B` and `C → B → A`, no cyclic groups, and `2 / 3 × 100` percent blast radius.

For a diamond, create `Left → Base` before `Right → Base`, and make `Top` depend on both. Selecting Base gives `Base → Left → Top` as the representative path to Top. For a cycle, add `B → A` to the chain example. The cycle endpoint and C's impact report both show the group containing A and B. C remains outside the group.

Run these checks from the repository root. The server suite requires MongoDB on `127.0.0.1:27017`. Each integration suite uses a uniquely named test database and removes it afterward.

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
npm --prefix server test
npm --prefix client test
npm --prefix client run build
```

The M06 verification passed 108 server tests and four client contract tests. A disposable MongoDB database was used for the Edge walkthrough, which checked project and component CRUD, dependency creation and deletion, duplicate handling, refresh persistence and incident-edge cleanup. The desktop and mobile walkthrough also checked routing, request recovery and keyboard dialog dismissal.

## Development status and limitations

M06 provides a browser dashboard and project workspaces for architecture management. The architecture tab links to the component and dependency editors and reserves the interactive map area for M07. The assessment MVP is scoped for local single-user use.
