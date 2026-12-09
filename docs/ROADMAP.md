# F00–F25 roadmap and release gates
Status below is scope, not certification. Initial branch delivers a prototype; completion requires evidence and review.

| Phase | Scope | Gate |
|---|---|---|
| F00 | Specifications, ADR, discovery | Stakeholder-approved requirements |
| F01 | Repository and base | Reproducible build, lockfile, green CI |
| F02 | PostgreSQL | Reviewed migrations, rollback, RLS integration tests |
| F03 | Security | OIDC, MFA, session revocation, tenant authorization tests |
| F04 | Core | Institution/campus/department/membership lifecycle |
| F05 | Design system | Responsive, keyboard and accessibility checks |
| F06 | Studio | Versioned dynamic fields, schema lifecycle, permissions |
| F07 | Data | XLSX/CSV import, mapping, provenance and rollback |
| F08 | Formula engine | Deterministic typed expressions and tested rounding |
| F09 | Flow | Versioned workflow, durable jobs, approval permissions |
| F10 | Notifications | Outbox, retries, delivery evidence |
| F11 | Insights | Authorized filters and validated report calculations |
| F12 | Operations | Requests and approvals end-to-end |
| F13 | Academic | Approved catalog and assignments |
| F14 | Scheduling | Constraint solver and conflict acceptance tests |
| F15 | People | Leave, personnel and policy tests |
| F16 | Finance | Budget, procurement and payment reconciliation |
| F17 | Assets | Inventory and work orders, QSS integration decision |
| F18 | Quality | Evidence, audits, findings and corrective actions |
| F19 | Connect | Authorized API contracts and sandbox integration tests |
| F20 | Assist | Permission-aware tools, human confirmation, evaluation |
| F21 | SaaS | Entitlements, subscriptions, billing verification |
| F22 | Performance | Load and capacity test results |
| F23 | Security review | Threat model, audit and remediation |
| F24 | Pilot | Institution approval, anonymized migration, UAT |
| F25 | Production | SLA, monitoring, recovery drill, legal approval |

## Order of delivery
Prototype first: Studio, Data, Flow, Insights and examples across domains. Then production-grade identity, API and persistence; then deep domain services, integrations and AI. No real data or institutional rollout without F02/F03/F23/F24 gates.
