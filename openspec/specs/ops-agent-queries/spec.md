# ops-agent-queries Specification

## Purpose

Define how Preguntar a Cadenza read-only tools return accurate, company-scoped counts and lists: server-side filters, SQL-side aggregates, and honest truncation so the assistant never presents a capped sample as a complete result.

## Requirements

### Requirement: Tool results expose accurate total_count

Every list-oriented ops-agent tool SHALL return a `total_count` that equals the number of rows matching the same filters for the caller’s company under RLS, computed with SQL or Supabase exact count (or an approved RPC), and MUST NOT derive that total solely from the length of a truncated sample or a pre-cap fetch window.

#### Scenario: Total exceeds sample cap
- **WHEN** more than the sample cap of rows match the tool filters for the caller’s company
- **THEN** the tool returns `total_count` equal to the full match count and a sample whose length equals the sample cap

#### Scenario: Total within sample cap
- **WHEN** the number of matching rows is less than or equal to the sample cap
- **THEN** the tool returns `truncated` false and a sample length equal to `total_count`

### Requirement: Aggregates are not computed over slices

Status breakdowns, sums, and similar aggregates returned by ops-agent tools SHALL be computed over the full filtered set in SQL (or an approved aggregate RPC/view), never by scanning only the sample rows or only a bounded fetch (for example a 200-row window) when more rows may match.

#### Scenario: Status breakdown with more than fetch window
- **WHEN** a jobs tool returns a per-status breakdown and more jobs match than any intermediate fetch limit
- **THEN** each status count still matches SQL ground truth for those filters

### Requirement: Truncation flag and honesty contract

List and sample payloads SHALL include a boolean `truncated` that is true when `total_count` exceeds the returned sample length. The ops-agent system instructions SHALL require the assistant to state the accurate total, disclose that the list is partial when `truncated` is true, ask the user to narrow filters, and NEVER present a truncated list as complete. The assistant SHALL NOT invent counts when a tool errors.

#### Scenario: Model receives truncated tool JSON
- **WHEN** a tool result has `truncated` true and a positive `total_count`
- **THEN** the assistant answer states the total, indicates the list is partial, and asks the user to narrow (technician, date, status, pool, or visit type as applicable)

#### Scenario: Tool load failure
- **WHEN** a tool returns a load-failure payload
- **THEN** the assistant tells the user data could not be loaded and does not guess a count

### Requirement: Server-side filters before returning rows

Job and visit tools SHALL accept and apply server-side filters for technician, date range (where the tool supports dates), visit type, customer/pool (property), and status before returning sample rows. All queries SHALL remain scoped to the caller’s `company_id` and SHALL use the authenticated user Supabase client (JWT + RLS), never the service-role client. Verified @mention user ids from the chat turn MAY be used as the technician filter; bare typed names SHALL NOT.

#### Scenario: Filter by technician and date range
- **WHEN** the user asks for incomplete visits for a verified technician mention in a date range
- **THEN** the incomplete-visits tool applies those filters in the query and `total_count` matches only that technician’s incomplete visits in range for the company

#### Scenario: Forged property or technician id
- **WHEN** a tool is invoked with a property or technician id that does not belong to the caller’s company
- **THEN** the result is empty or zero for that filter and no other company’s rows are returned

### Requirement: Deliveries and dashboard follow the same accuracy rules

Report-delivery tools SHALL expose property filtering already supported by the delivery-log query helper, keep SQL-backed `total_count` / unsent aggregates, and set `truncated` when the page is incomplete. Dashboard summary stats SHALL remain SQL company counts; pending and open-issue sample arrays SHALL expose totals and/or `truncated` so the assistant cannot treat the small sample as the full set.

#### Scenario: Delivery page shorter than total
- **WHEN** delivery `total_count` is greater than the number of delivery rows returned
- **THEN** `truncated` is true and unsent aggregates remain SQL-accurate

#### Scenario: Dashboard pending sample
- **WHEN** more pending jobs exist today than the dashboard sample length
- **THEN** the tool still returns accurate company stats and indicates the pending sample is truncated

### Requirement: Accuracy tests and evals on QA data only

Implementation SHALL include unit tests per tool for filters, `total_count`, `truncated`, and aggregates, plus evals that compare assistant or tool numeric answers to SQL ground truth using QA seed / QA tenants only. Tests MUST NOT embed real customer data. Default sample caps SHOULD remain small enough to protect Gateway token cost against the company monthly cap; raising caps for completeness is out of the default design.

#### Scenario: Unit fixture larger than sample cap
- **WHEN** a unit fixture inserts more matching jobs than the sample cap
- **THEN** assertions require accurate `total_count` and `truncated` true

#### Scenario: Eval disagrees with SQL
- **WHEN** an eval question has a known SQL ground-truth count on QA seed
- **THEN** the eval fails if the agent states a different complete count

### Requirement: No new admin navigation entry

This capability SHALL NOT add an admin-portal sidebar or menu item. Entry remains the existing Ask Cadenza / Preguntar a Cadenza header control and keyboard shortcut Sheet.

#### Scenario: Navigation unchanged
- **WHEN** the accurate-query behavior ships
- **THEN** `Navigation` menu structure gains no new item for this capability
