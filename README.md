# ImpactLens

**Software Dependency & Change Impact Analyzer**

ImpactLens is a MERN application for developers and engineering teams. It models services, data stores and other architecture components so teams can estimate which parts of a system could be affected by an incompatible change or failure.

In a system with many interconnected services, shared dependencies and indirect callers make manual impact assessment difficult. ImpactLens lets users record those relationships and exposes an impact report through its API.

## Architecture management

- Create, search, edit and delete projects. The dashboard shows project, component and dependency totals from the API.
- Open a project to view its architecture summary, register components, set types and criticality, filter the inventory and manage directed dependencies.
- Component deletion removes its incoming and outgoing edges. The workspace updates its counts and both lists from the saved project.
- The Architecture tab shows an interactive dependency map and asks the backend for change impact, shortest propagation paths, blast radius and cyclic groups.

`Order Service → Payment Service` means Order Service depends on Payment Service. To estimate the impact of a Payment Service change, ImpactLens follows incoming dependency edges to Order Service and then to its dependents. The resulting report describes potential impact from the modeled relationships. Confirming a runtime failure requires runtime evidence.

## Stack

React, Vite, Tailwind CSS, React Router, Axios and Lucide React power the client. React Flow renders the graph and Dagre computes its initial layout. The server uses Node.js, Express, JavaScript ES modules, Mongoose, MongoDB and Zod, with dotenv and CORS for configuration. Vitest and Supertest cover graph and API behavior. Client contract and visualization tests use Node’s built-in test runner.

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

### Load and explore the demonstration projects

Start MongoDB, install both packages with `npm ci`, and configure `server/.env` and `client/.env` as above. Set `MONGODB_URI` to the database you want to populate, with permission to read and insert projects. From the repository root, run the seed before or after starting the app.

```powershell
npm --prefix server run seed
```

The command inserts complete graphs for **Commerce Platform — Demo** and **Service Mesh — Demo** and reports their IDs. Seeding is explicit. On repeat runs, the command skips recognized demos and keeps their edits. Names may be shared with other projects. The seed uses reserved project IDs and verifies ownership through the original component IDs. If a reserved ID is occupied without any matching original component IDs, it reports a conflict, leaves that project intact and exits nonzero. Each project is inserted atomically. A project created earlier in the run remains available if a later insert fails. A demo explicitly deleted through project management can be created again by running the seed.

1. Start the API and the Vite client using the commands above. On **Projects**, select **Commerce Platform — Demo** to open the architecture map with 12 components and 16 dependencies.
2. Analyze **PostgreSQL**. Expect four direct and two indirect dependents, three affected critical components, and a **54.55%** potential blast radius. Choose **Web Frontend** under **Representative shortest path** to trace PostgreSQL → Authentication Service → API Gateway → Web Frontend.
3. Analyze **Analytics Service** to see an isolated component with **0%** potential impact.
4. Open **Service Mesh — Demo**. Focus each of its two **Project cycle groups** to highlight the internal edges. Analyze **Service A** to see **42.86%** potential impact confined to three other components and one relevant cycle group. Analyze **Shared Database** to see **85.71%** potential impact with both cycle groups involved.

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

Open the **Architecture** tab to explore the top-to-bottom layout. Pan, zoom, fit the whole graph or drag nodes to rearrange the view. **Reset layout** restores Dagre's positions. Refreshing the same topology keeps dragged positions in the current canvas session. Changing topology or reopening the canvas restores the automatic layout. Use the Components and Dependencies tabs to change the saved architecture.

Select a node or use **Analyze component**. The selected node is labeled and outlined in indigo. Direct and indirect impact also use labels, with orange and yellow borders respectively. Criticality stays visible independently. The panel shows affected counts, immediate dependencies, critical impacted components and potential blast radius. Focus buttons adjust the viewport and keep the original analysis selection.

Stored arrows show dependency direction. `A → B` means A depends on B. Impact propagates in reverse. Choosing a representative shortest path highlights its nodes and the corresponding stored edges in cyan. The arrowheads keep their dependency direction. Cycle groups use dashed purple edges, and the project cycle list can focus a group. Each group contains mutually reachable components and may contain multiple overlapping cycles. The impact report shows only groups relevant to the selection.

The graph, cycles and impact endpoints each include a `graphRevision`, a deterministic lowercase SHA-256 fingerprint of the ordered graph fields used for that response. The client validates the results and displays cycle and impact data only for the displayed revision. Separate reads can still see different revisions. A matching fingerprint detects snapshot agreement for the hashed fields, and the graph may change again after a read. During refresh, the last graph stays visible with analysis paused. A failed refresh labels the retained graph as stale and offers recovery. Impact reports show potential structural impact, and the server remains the source of the calculation.

All three endpoints return `200` with their result under `data`.

| Method and path relative to `/api/projects/:projectId` | `data` fields |
| --- | --- |
| `GET /graph` | `components` and `dependencies`, including isolated components, in stored array order. |
| `GET /analysis/cycles` | `cyclicComponentGroups`, an array of groups of component IDs. |
| `GET /analysis/impact/:componentId` | The impact report described below. |

Every `data` object above includes `graphRevision` as a 64-character string. Existing fields remain available in the same envelope.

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

The finalized M07 verification passed 112 server tests and 37 client tests, and the production build succeeded. Edge checks covered the Commerce Platform graph, canvas controls, PostgreSQL and Analytics Service impact, shortest paths, and two cycle groups in a disposable project. Intercepted responses verified that invalid reports are withheld, revisions must match, and refresh failures retain graph positions while pausing analysis. The original Commerce Platform review data was preserved.

M08 verification passed 123 server tests and 39 client tests, and the production build succeeded. Seed integration tests used a disposable database. Live Edge checks opened both demos and verified impact, shortest paths, cycle focus and refresh persistence. The second local seed run skipped both demos and preserved the manually created Commerce Platform project.

## Development status and limitations

M08 adds the two seedable demo projects to the interactive architecture workspace. The assessment MVP is scoped for local single-user use.
