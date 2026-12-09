# AULENTIS — Master specification (draft v0.1)
## Product
Multi-institution and multi-campus SaaS for digitizing Excel-based administrative workflows. CESUN is a prospective customer. Actual departments, workflows, policies, volumes and APIs must be validated; the examples are fictional.
## Target domains
Core (institutions, campuses, departments, memberships, entitlements); Studio (versioned entities, fields, forms, views); Data (XLSX/CSV staging, mapping, validation, reconciliation); Formula (deterministic typed arithmetic); Flow (assignments, approvals, versioned workflows, deadlines, retries); Notifications; Insights (permission-aware reporting); Operations (requests, reservations, projects); Academic and Scheduling (programs, groups, rooms, teacher availability and constraints); People (employees, leave, contracts); Finance (budget and procurement, teacher payment, not payroll or accounting replacement); Assets (inventory, maintenance, optional QSS integration); Quality (evidence, findings, audits); Connect (SSO, authorized institutional APIs, webhooks); Assist (permission-scoped AI proposals); SaaS (subscriptions, entitlements, support).
## Principal user journeys
1. Administrator creates a schema with typed fields and ordered approvals. A requester enters a record or previews imported rows. A reviewer approves or rejects each step. Dashboard reflects status, export reflects authorized records. Production requires separation of duties, persisted identities and audit.
2. Academic coordinator checks overlapping teacher, room and group assignments. Optimized timetable generation is a separate feature with hard constraints and explicitly reviewed soft weights.
3. Finance records integer-cent values, reviews requests and verifies budgets before approvals; no autonomous transfers, tax advice or payroll settlement.
## Data lifecycle
Obtain authorization and data inventory; stage imports; preview invalid records and duplicate keys; commit transactionally only after approval; record batch provenance; export safely; retain and delete per institutional policies. Reject macros, unsupported formulas and external connections unless separately reviewed. No live CESUN data in a public repository.
## Architecture decision
Target: modular Next.js/React/TypeScript frontend, NestJS API, PostgreSQL, Redis/BullMQ worker, OIDC/Keycloak, object storage and observability. This initial prototype deliberately runs client-side in Next.js; it is not the target backend. Implement server auth and tenant-scoped API before adding live records. Use stable typed contracts and a migration strategy; no implicit trust of client identity.
## Acceptance
Functional E2E journeys and evidence, schema and workflow versioning, deterministic formulas, authorization tests for every tenant boundary, import limits, accessibility, secure deployment and recovery drill. Performance targets (p95 API <500ms, 500 concurrent users, 99.9% monthly availability, RPO 1h/RTO 4h) are proposals, not measured results.
## Pending discovery
Confirm real Excel samples with data anonymized, formulas, data owners, exception paths, approval matrix, existing portals, API contracts, retention and legal notices, licensing and budget, SLA, migration acceptance criteria, pilot sponsor and go-live authority. Brand clearance and trademark also pending.
