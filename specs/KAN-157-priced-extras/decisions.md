# KAN-157 — Decision log

ADR-style entries. Chronological.

---

## ADR-001: Store one pair of amounts on the job, not a line-item table

**Status:** Accepted

### Context

The office needs to attach a quoted extra to a job and have it show up in payroll. A full extras catalog (many named line items per job) would serve later payroll work, but this ticket is size S and the definition of done is "put a price on an ad-hoc / extra job" plus "that priced extra appears in payroll data."

### Options

1. Two nullable columns on `cadenza_service_jobs` (`extra_customer_price`, `extra_technician_pay`).
2. A child table of extras rows (description + amounts) per job.
3. Reuse property `customer_price` / `technician_pay` and skip job-level amounts.

### Decision

Option 1. Align types and validation with KAN-156, but keep the values on the job so a quote for this visit is not overwritten when the property rate changes later. A line-item table can be added later (KAN-158 or a follow-up) without throwing these columns away — they remain the job-level totals.

### Consequences

- Positive: small schema change, easy to set at dispatch and at close, stable for payroll.
- Negative / follow-ups: multiple distinct extras on one visit must be summed by the office into one pair of amounts until a later ticket.

---

## ADR-002: Do not auto-toggle paid-extras email flags

**Status:** Accepted

### Context

`has_paid_extras` and `send_paid_extra_report` already exist and can cause a customer report email when a job is completed (KAN-151). Automatically turning them on when a price is entered would be convenient, but it could send customer email without a separate office decision.

### Options

1. Setting a non-null `extra_customer_price` sets `has_paid_extras = true`.
2. Leave the flags completely independent of the new amounts.

### Decision

Option 2. Standing rule: no customer email without an existing, default-off path the office already controls. Amounts may be stored on jobs that never send a report.

### Consequences

- Positive: this ticket cannot newly trigger customer email.
- Negative / follow-ups: the office may still need to tick "paid extras" / "send report" separately when they also want the customer emailed.

---

## ADR-003: Payroll extras come only from the job columns

**Status:** Accepted

### Context

KAN-156 added property-level rates. Payroll could also show those rates, but the current property value is not necessarily what was in effect on the job date, and this ticket does not snapshot property rates onto the job.

### Options

1. Payroll columns are only `extra_customer_price` and `extra_technician_pay` from the job.
2. Also include the property's current rates, labelled as such.
3. Snapshot property rates onto the job at complete time.

### Decision

Option 1 for this ticket. Append the two job extra columns to the existing payroll JSON and CSV. Snapshotting or showing property rates is left to KAN-158 if needed.

### Consequences

- Positive: no implied historical accuracy for property rates; extras are the quoted amounts stored on the job.
- Negative / follow-ups: payroll still does not show base technician pay from the property.

---

## ADR-004: Technician pay and customer price are both stored

**Status:** Accepted

### Context

The office quotes a customer-facing amount, and payroll is about what the technician is paid. KAN-156 already treats these as two fields. They are often the same number, but they are not guaranteed to be.

### Options

1. A single `extra_amount` field.
2. Both `extra_customer_price` and `extra_technician_pay`, matching KAN-156.

### Decision

Option 2. Either field may be null independently.

### Consequences

- Positive: payroll can show technician pay without forcing it to equal the customer price.
- Negative / follow-ups: the office must fill the field they care about; we do not copy one into the other.

---

## ADR-005: No new sidebar or menu item

**Status:** Accepted

### Context

Gabriel asked for a UX analysis on this ticket and is preparing a navigation proposal. Until then, no new admin-portal sidebar or menu entries should be added. New UI should live inside existing pages, tabs, or actions. This ticket could have added a payroll or extras screen, but the definition of done is amounts on the job plus those amounts in existing payroll data.

### Options

1. Add a new sidebar item or a standalone extras / payroll page.
2. Place the fields and the payroll columns on existing Jobs and Reports screens.

### Decision

Option 2. The ticket does not need a new menu entry. Amounts go on `/jobs/new` (including ad-hoc dispatch) and `/jobs/[id]`. Payroll columns are appended to the existing Reports export.

### Consequences

- Positive: no navigation change while the proposal is in progress; office users find the fields where they already create, close, and export jobs.
- Negative / follow-ups: a dedicated payroll screen remains KAN-158 and should wait for the navigation proposal if it would need a new menu item.
