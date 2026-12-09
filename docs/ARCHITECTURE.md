# Architecture principles — historical summary

Numbering below is historical (v0.1), not the canonical ADR identifiers. Use docs/specifications/ADR_REGISTER.md v1.0 for decisions and phase status.
- ADR-001: Modular monolith first, API and workers separated only where operationally necessary.
- ADR-002: PostgreSQL relational entities for core/financial/security data; JSONB with versioned schemas for user-defined records.
- ADR-003: OIDC/Keycloak candidate. Server validates tokens and maps verified subject to active membership; no client role trust. Provider and contracts need approval.
- ADR-004: Money represented in integer minor units and explicit ISO currencies. No binary floating point for authoritative monetary totals; domain-specific rounding policy required.
- ADR-005: Workflow versions immutable after publication; production transitions in transactions with idempotency keys, role checks, outbox and audit.
- ADR-006: Import staging is non-executing; preview before commit, store original batch fingerprint, validate row keys and record reconciliation.
- ADR-007: Initial prototype uses local browser state and generic templates. It is not a security or production architecture.
- ADR-008: Production APIs use OpenAPI, typed contracts, versioning, pagination, idempotency and audited mutations.
- ADR-009: Future worker with Redis/BullMQ, bounded retries and dead-letter handling. Object storage uses tenant-prefixed keys and access-controlled download.
- ADR-010: Separate environments; no production secrets in public GitHub; infrastructure configuration and recovery evidence before go-live.

## Foundation implementation (F01 technical baseline)
Workspace boundaries: web imports only browser-safe domain and UI; contracts are independent; API and worker can import runtime and contracts; database holds SQL draft only. Runtime owns configuration and logging. Health is the sole HTTP surface. See [F01 technical record](progress/F01_FOUNDATION.md). The ADR register is canonical for phase numbering.
