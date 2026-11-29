# KAN-156 — Decision log

ADR-style entries. Chronological.

---

## ADR-001: Store amounts as NUMERIC(10,2) dollars, nullable, not integer cents

**Status:** Accepted

### Context

The product needs a customer price and a technician pay per property. Values like $120.50 are natural for the office. Existing properties have no amounts today.

### Options

1. `INTEGER` cents (e.g. 12050).
2. `NUMERIC(10,2)` dollars, nullable.
3. `TEXT` / money display strings.

### Decision

Option 2. Nullable means “not set” and needs no backfill. Checks enforce `>= 0`. Display as USD-style currency in the UI. No currency column in this ticket.

### Consequences

- Positive: matches how the office talks about prices; safe to add to the shared prod/develop database.
- Negative / follow-ups: later Excel import (KAN-160) must parse into this numeric form. Integer cents can still be adopted later only with a migration.

---

## ADR-002: History is an append-only table written by the API / bulk RPC, not a generic audit trigger on all property columns

**Status:** Accepted

### Context

Every price change must be auditable, including bulk applies that share a batch id.

### Options

1. A trigger on `cadenza_properties` for every column change.
2. Application code plus a transactional bulk RPC that inserts history rows only when `customer_price` or `technician_pay` actually change.
3. A general audit-log table for the whole app.

### Decision

Option 2. The history table is specific to these two fields (`field` check constraint). Single-property updates load the current row, compare, update, and insert history in one helper. Bulk apply uses one transaction so preview staleness and negative results cannot partially commit. `source` is `manual` or `bulk`; bulk rows share a `batch_id`.

### Consequences

- Positive: no trigger side effects on unrelated property edits; batch id is explicit; easier to test.
- Negative / follow-ups: any future path that updates these columns (e.g. Excel import) must use the same helper or RPC so history stays complete.

---

## ADR-003: Bulk apply is transactional and requires a preview token (or equivalent set check); stale previews return 409

**Status:** Accepted

### Context

The office example is “add $0.50 to every property currently at $120.” Between preview and apply, someone may edit a property.

### Options

1. Apply blindly from the same filter, even if the set changed.
2. Re-run the filter and apply whatever matches now, without telling the office.
3. Require the previewed property set (signed token or id list + expected count) and abort with 409 if it does not match at apply time.

### Decision

Option 3. Preview writes nothing. Apply re-checks in the same transaction. A mismatch is 409 and no writes. This is the safe default for a shared production database.

### Consequences

- Positive: the office applies exactly what they reviewed.
- Negative / follow-ups: they may need to preview again after a concurrent edit. That is acceptable.

---

## ADR-004: Pricing is office-only; technicians never see customer price (or technician pay) in this ticket

**Status:** Accepted

### Context

Customer price is sensitive. The admin portal is also used by technicians for their assigned properties.

### Options

1. Every signed-in company member can see both amounts; only office can edit.
2. Office can see and edit both; technicians see neither in this ticket.
3. Technicians can see technician pay but not customer price.

### Decision

Option 2 for this ticket. Amounts are stripped from property payloads for non-office roles; UI is hidden; write attempts are 403. A later ticket can expose technician pay to technicians if the office wants that.

### Consequences

- Positive: no accidental disclosure of customer pricing.
- Negative / follow-ups: technicians still cannot see their own pay in the app; out of scope here.

---

## ADR-005: No email, no feature flag, no Vercel production env changes

**Status:** Accepted

### Context

Standing rule: no customer-facing email without approval; production env vars are not changed by agents.

### Options

1. Email the office (or customers) when prices change.
2. Ship behind an env flag.

### Decision

No email is sent at all. The feature is a portal UI + API and can ship without a flag or new env vars.

### Consequences

- Positive: no risk of mailing customers; nothing for Gabriel to paste in Vercel.
- Negative / follow-ups: none.
