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

## Development status

The project is at M01, repository and project documentation setup. The roadmap tracks ten milestones and five Code0 reviews. The assessment MVP is scoped for local single-user use. Authentication and public deployment are outside the MVP.

The README will grow with the implementation, including the final architecture and database design, algorithm explanation, setup and API reference, test and demonstration instructions, screenshots, verified Code0 activities and known limitations.
