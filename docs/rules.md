# MWO Duty Roster System — Rules and Decision Register

**Document:** `docs/rules.md`  
**Version:** Working baseline 1.0  
**Date:** 11 December 2026  
**Project:** MWO Duty Roster System  
**Repository:** [KrishCodesw/imd-mwo](https://github.com/KrishCodesw/imd-mwo)  
**Document status:** Provisional. This document is not an MWO order or service rule.

---

## 1. Purpose and authority

This document records the rules for the MWO Duty Roster System. It covers operational rules, user access, data, approvals, validation, the solver, notifications and audit.

The source material does not confirm most local MWO duty rules. This document separates source facts, project decisions, proposed safeguards and open questions. It does not convert a sample entry into a general MWO rule.

**Do not use an unconfirmed operational rule to generate or publish a live roster.** Keep the affected feature manual or disabled until MWO confirms the required value.

As of 11 December 2026, this register records no local MWO operational duty rule with MWO confirmation. The entries marked `CONFIRMED` are project decisions. They are not MWO service policy.

### 1.1 Sources reviewed

1. `MWO Duty Roster System Team Plan for 3.docx`, supplied with this task.
2. `mwo-provisional-rules.md`, supplied with this task.
3. Repository `docs/rules.md`, `docs/assumptions.md`, `docs/admin-questions.md` and `docs/phase-0.md` on `main`.
4. Repository `docs/contracts/`, `docs/decisions/`, `seed/`, `services/api/` and `apps/web/` on `main`.
5. The user's decision in this conversation: a successful submission by an authorised admin counts as approval.
6. ASD-STE100, Issue 9, January 2025, for the writing method.

The supplied plan describes the intended product. Repository code and documentation describe the current implementation. The provisional rules file contains both source observations and recommendations. These sources do not have the same authority.

Public IMD material gives useful operational context. It describes weather observations, forecasts, warnings and round-the-clock functions in specified centres. It does not establish the local MWO Mumbai roster cycle, shift times, minimum staffing, staff eligibility, rest, Juhu allocation, leave approval or overtime rules. Do not infer a 24-hour employee rotation from a general description of round-the-clock services.

### 1.2 Rule status

Use only these four rule statuses in this document.

| Status | Meaning | How to use it |
|---|---|---|
| `CONFIRMED` | An authorised person has confirmed a project decision or an MWO rule. | Record the authority and date. Apply the rule only within its stated scope. |
| `OBSERVED` | The item appears in a supplied source, sample sheet, contract or current implementation. | Preserve the evidence. Do not treat it as an MWO policy without confirmation. |
| `PROPOSED` | The project should adopt this safeguard or system behaviour. | Keep it configurable where it depends on MWO policy. Do not present it as an MWO rule. |
| `UNRESOLVED` | The sources do not answer the question. | Do not guess. Block the affected automatic decision or request an admin decision. |

`CONFIRMED` does not always mean “confirmed by MWO”. The **Authority** column identifies who confirmed the item. A project decision does not establish an MWO service rule.

### 1.3 Implementation status

Implementation status is separate from rule status. Use these values when the document describes code.

| Value | Meaning |
|---|---|
| `IMPLEMENTED` | The current repository contains the described behaviour. |
| `PARTIAL` | The repository contains part of the described behaviour. |
| `NOT IMPLEMENTED` | The repository does not contain the described behaviour. |
| `NOT VERIFIED` | The source material does not prove the implementation state. |

### 1.4 Rule change record

Each change to a rule must record:

- rule ID;
- new status;
- rule text;
- source or decision;
- authority;
- date confirmed;
- effective date, when relevant;
- affected feature and contract;
- test or review reference.

Keep the original source wording when a rule is transcribed from a sheet. Add a plain-language description in a separate field. Do not replace source text with an interpretation.

---

## 2. Core system rules

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| CORE-001 | `OBSERVED` | The system prepares roster data and duty-arrangement output. It supports admin review and change. | Team plan, section 1. | `PARTIAL` |
| CORE-002 | `OBSERVED` | The system must not make a live assignment from a solver proposal. An authorised admin must approve the change. | Team plan, sections 1 and 3; solver contract. | `PARTIAL` |
| CORE-003 | `CONFIRMED` | A successful submission by an authorised admin counts as approval of the submitted roster changes. The submitted changes become part of the live API roster. The MVP does not require a second approver. | Project decision confirmed by the user on 11 December 2026. | `PARTIAL` |
| CORE-004 | `PROPOSED` | Record the submitting admin, submission time and submitted changes. | Audit and traceability safeguard. | `PARTIAL` |
| CORE-005 | `PROPOSED` | Keep a solver proposal separate from the live roster until an authorised admin submits it. | Human approval safeguard. | `PARTIAL` |
| CORE-006 | `PROPOSED` | Do not report a roster as fully valid when a required check is unresolved. Show `NOT_EVALUATED` or `NEEDS_ADMIN_REVIEW`. | Safe validation behaviour. | `NOT IMPLEMENTED` |
| CORE-007 | `PROPOSED` | Keep the source row or source reference for each imported duty-arrangement entry. | Import traceability safeguard. | `NOT IMPLEMENTED` |
| CORE-008 | `UNRESOLVED` | The person who signs the formal duty-arrangement sheet and the meaning of “For Head” are not confirmed. | Admin question F2. | `NOT IMPLEMENTED` |

### 2.1 Approval and live roster behaviour

The current web app stages roster edits in a local draft. It sends the staged actions when the admin selects **Submit changes**. The API then writes the entries. The UI reloads the roster after a successful submission.

Apply these rules:

1. Require authentication and the `roster:write` permission before submission.
2. Treat a successful submission as admin approval of those changes.
3. Show the accepted changes in the live roster after the API confirms them.
4. Do not add a second approval step to the MVP.
5. Do not treat a draft as approved or live.
6. Do not treat a solver proposal as approved before the admin submits it.
7. Keep formal sheet signing, distribution and external publication as separate questions. The user decision does not confirm those steps.

**Important implementation limit:** The current frontend sends create, update and delete actions as separate API requests. The requests run in sequence. A later request can fail after an earlier request has changed the database. The current flow is not an atomic batch transaction. Do not claim that the full submission either succeeds or fails as one unit. Before a retry, reload the roster and inspect the result of each action.

The current UI has an undo action. The API does not keep a complete audit history. Treat undo as a corrective action, not as proof of an audit record.

### 2.2 Formal roster publication and permissions

The project decision in CORE-003 applies to roster changes submitted through the MVP. A successful submission by an authorised admin approves those changes and makes them live in the API. It does not approve a formal duty-arrangement sheet, its signature or its external publication.

| ID | Status | Rule or proposal | Authority / evidence | Implementation |
|---|---|---|---|---|
| PUB-001 | `PROPOSED` | Keep a submitted live roster version as historical evidence. Do not overwrite the only copy of an approved version. | Version and history safeguard. | `NOT IMPLEMENTED` |
| PUB-002 | `PROPOSED` | Record the actor, time, reason and affected entries for each manual override. | Audit safeguard. | `NOT IMPLEMENTED` |
| PUB-003 | `PROPOSED` | Keep view, propose/edit, approve, manage-staff/rules and publish permissions separate where the workflow needs them. | Access-control proposal. | `PARTIAL` |
| PUB-004 | `PROPOSED` | For a future formal publication workflow, consider the states `DRAFT`, `UNDER_REVIEW`, `APPROVED`, `PUBLISHED` and `SUPERSEDED`. These states do not replace the MVP submit-as-approval decision. | Provisional publication model. | `NOT IMPLEMENTED` |
| PUB-005 | `PROPOSED` | Treat a published roster as an immutable historical version. Create a new version for a later change. | History safeguard. | `NOT IMPLEMENTED` |
| PUB-006 | `PROPOSED` | Show warnings and unresolved checks before a formal publication action. Do not report a roster as fully valid when a required check is unresolved. | Validation and publication safeguard. | `NOT IMPLEMENTED` |
| PUB-007 | `PROPOSED` | Show only fields approved for the target audience. Do not expose private leave remarks, contact details or account data in a public view. | Privacy safeguard. | `PARTIAL` |
| PUB-008 | `UNRESOLVED` | MWO has not confirmed the formal approver, signing authority, approval sequence, publication time or distribution process. | Admin questions F2 and F3. | `NOT IMPLEMENTED` |
| PUB-009 | `PROPOSED` | A staff or public view must show the approved live roster only. Do not expose unapproved solver proposals as assignments. | Read-only view and publication safeguard. | `PARTIAL` |

The provisional source proposes a restriction on self-approval. Do not add that restriction to the current MVP: it conflicts with CORE-003, which confirms that one authorised admin submission is the approval event. Any separate sign-off rule for a formal sheet remains unresolved.

Do not describe a successful API submission as a formally signed or published MWO duty-arrangement sheet.

---

## 3. Users, roles and access

### 3.1 Current access model

| ID | Status | Rule or current behaviour | Authority / evidence | Implementation |
|---|---|---|---|---|
| AUTH-001 | `OBSERVED` | The current project has two roles: `ADMIN` and `EMPLOYEE`. | Accepted decision `docs/decisions/0003-authentication-and-sessions.md`. | `IMPLEMENTED` |
| AUTH-002 | `OBSERVED` | An admin has roster write access. An employee has read access and can read the linked staff roster. | `services/api/src/auth/rbac.ts` and API route guards. | `IMPLEMENTED` |
| AUTH-003 | `OBSERVED` | The API checks authentication and permission on protected roster routes. | `services/api/src/auth/guards.ts` and `services/api/src/roster.ts`. | `IMPLEMENTED` |
| AUTH-004 | `OBSERVED` | The current login method uses email and password. Public account registration is not part of this phase. | Decision `0003`. | `IMPLEMENTED` |
| AUTH-005 | `OBSERVED` | The access token is held in frontend memory. The refresh token is an opaque value in an HttpOnly cookie. | Decision `0003`; frontend auth code. | `IMPLEMENTED` |
| AUTH-006 | `OBSERVED` | The API stores a hash of each refresh token. It rotates refresh tokens and stores sessions in PostgreSQL. | Decision `0003` and API implementation. | `IMPLEMENTED` |
| AUTH-007 | `PROPOSED` | Give each user only the permissions needed for that user's work. | Security safeguard. | `PARTIAL` |
| AUTH-008 | `PROPOSED` | Check permissions in the API. Do not rely on hidden or disabled UI controls as the security boundary. | Security safeguard. | `IMPLEMENTED` |
| AUTH-009 | `UNRESOLVED` | MWO has not confirmed its final admin list, staff account process or password policy. | Admin questions G2 and G4; decision `0003`. | `NOT IMPLEMENTED` |
| AUTH-010 | `UNRESOLVED` | The process to link employee accounts to staff records after initial setup is not confirmed. | Decision `0003`, open questions. | `PARTIAL` |

### 3.2 Current technical settings

These are software settings. They are not MWO duty or employment rules.

| Setting | Current default or behaviour | Rule status |
|---|---|---|
| Access token life | 900 seconds (15 minutes), configurable. | `OBSERVED` |
| Refresh session life | 30 days, configurable. | `OBSERVED` |
| Password hash | Node.js `scrypt` with a per-password salt. | `OBSERVED` |
| Refresh cookie | HttpOnly; SameSite=Lax; Secure in production; path `/api/auth`. | `OBSERVED` |
| Refresh token storage | Store a SHA-256 hash in PostgreSQL. | `OBSERVED` |
| Token rotation | Replace the refresh token on each successful refresh. | `OBSERVED` |
| Session revocation | Check the session during each authenticated API request. | `OBSERVED` |
| Magic-link login | Not part of the current phase. | `OBSERVED` |
| Multi-factor login | Not part of the current phase. | `OBSERVED` |

Do not describe a technical default as an MWO-approved security policy. Review settings before production use.

### 3.3 Access safeguards

| ID | Status | Rule | Implementation |
|---|---|---|---|
| AUTH-011 | `PROPOSED` | Do not log passwords, access tokens, refresh tokens or cookie values. | `PARTIAL` |
| AUTH-012 | `PROPOSED` | Use HTTPS for production traffic. | `NOT VERIFIED` |
| AUTH-013 | `PROPOSED` | Restrict CORS to approved frontend origins. | `IMPLEMENTED` |
| AUTH-014 | `PROPOSED` | Keep secrets outside source control. Use environment configuration or an approved secret store. | `PARTIAL` |
| AUTH-015 | `PROPOSED` | Do not show private leave remarks, contact details or account data on a public roster view. | `NOT IMPLEMENTED` |
| AUTH-016 | `UNRESOLVED` | MWO has not approved the hosting location, data retention period or staff-data access policy. | `NOT IMPLEMENTED` |

---

## 4. Staff, designations and work groups

| ID | Status | Rule or observation | Authority / evidence | Implementation |
|---|---|---|---|---|
| STAFF-001 | `OBSERVED` | The seed contains 16 sample staff records. | `seed/README.md` and `seed/staff.json`. | `IMPLEMENTED` |
| STAFF-002 | `OBSERVED` | The seed uses the groups `Meteorologist` and `Support`. | Seed data. These are sample labels, not approved MWO groups. | `IMPLEMENTED` |
| STAFF-003 | `OBSERVED` | The seed uses the designation labels `Meteorologist-A`, `Meteorologist-B`, `Scientific Assistant` and `MTS`. | Seed data. The source readings are not confirmed MWO designations. | `IMPLEMENTED` |
| STAFF-004 | `PROPOSED` | Give each staff member a stable staff ID. Do not use a person's name as the production ID. | Data integrity safeguard. | `PARTIAL` |
| STAFF-005 | `PROPOSED` | Store designation and work group as separate fields. | Data model safeguard. | `IMPLEMENTED` |
| STAFF-006 | `PROPOSED` | Keep staff status and roster eligibility separate. | Data model safeguard. | `PARTIAL` |
| STAFF-007 | `PROPOSED` | Keep changes to a staff member's designation and group with their effective dates. Do not rewrite old rosters. | History safeguard. | `NOT IMPLEMENTED` |
| STAFF-008 | `UNRESOLVED` | The complete staff list, approved designations, work groups and sanctioned strength are unknown. | Admin questions A5 and G4. | `NOT IMPLEMENTED` |
| STAFF-009 | `UNRESOLVED` | The authority and process for staff transfer, inactive status and batch change are unknown. | Admin questions A6 and G4. | `NOT IMPLEMENTED` |
| STAFF-010 | `PROPOSED` | Do not assign new roster or cover duties to a staff member during a configured inactive period. | Availability safeguard from the provisional rules baseline. | `NOT IMPLEMENTED` |
| STAFF-011 | `UNRESOLVED` | The earlier assumptions expand `Mau.Vi.A` and `Mau.Vi.B` as Meteorologist-A and Meteorologist-B, `SA` as Scientific Assistant, and `MTS` as Multi-Tasking Staff. MWO has not confirmed these readings as official designation names. | Earlier project assumptions; the authoritative designation list remains unresolved. | `NOT IMPLEMENTED` |

Do not use the 16 sample records as the live staff register. Do not infer official staff groups from the seed.

### 4.1 Seed data rules

These rules apply to test and development data.

1. Keep sample staff in `seed/staff.json`.
2. Keep sample duty rows in `seed/sample_duty_arrangements.json`.
3. Do not invent rows for either file.
4. Use new source sheets when the team adds sample rows.
5. Keep each sheet row linked to a known sample staff record.
6. Keep the designation in a sheet row consistent with the staff seed.
7. Keep each normalised staff name unique.
8. Do not treat seed data as the current live roster.

The current seed IDs use a normalised staff name. Keep this method for repeatable fixtures only.

---

## 5. Batches and roster cycles

### 5.1 Cycle in the current source

`docs/rules.md` and `docs/assumptions.md` record this cycle:

```text
E → M → E → M/N → - → N → - → OFF
```

| ID | Status | Rule or observation | Implementation |
|---|---|---|---|
| CYCLE-001 | `OBSERVED` | The eight-token sequence appears in the repository rules and admin questions. | `NOT IMPLEMENTED` |
| CYCLE-002 | `PROPOSED` | Store cycle tokens in an ordered, versioned configuration. | `NOT IMPLEMENTED` |
| CYCLE-003 | `PROPOSED` | Store each cycle's effective date and each person's cycle anchor date. | `NOT IMPLEMENTED` |
| CYCLE-004 | `PROPOSED` | Store batch membership with effective dates. | `NOT IMPLEMENTED` |
| CYCLE-005 | `PROPOSED` | Preserve every source token exactly when importing historical data. | `PARTIAL` |
| CYCLE-006 | `UNRESOLVED` | MWO has not confirmed the cycle order or whether it has eight days. | `NOT IMPLEMENTED` |
| CYCLE-007 | `UNRESOLVED` | MWO has not defined a batch or supplied the number and names of batches. | `NOT IMPLEMENTED` |
| CYCLE-008 | `UNRESOLVED` | MWO has not confirmed whether all designations follow the same cycle. | `NOT IMPLEMENTED` |
| CYCLE-009 | `UNRESOLVED` | MWO has not confirmed how a person receives or changes a batch. | `NOT IMPLEMENTED` |
| CYCLE-010 | `PROPOSED` | A staff member belongs to no more than one active primary roster batch on a given date, unless an authorised exception is recorded. | Batch model proposal from the provisional rules baseline. | `NOT IMPLEMENTED` |
| CYCLE-011 | `PROPOSED` | A change to batch membership must not rewrite already approved historical duties. Use effective dates for the change. | Batch history safeguard from the provisional rules baseline. | `NOT IMPLEMENTED` |

### 5.2 Safe handling of cycle tokens

| Token | Source evidence | Required system behaviour |
|---|---|---|
| `M` | Appears in the cycle and sample sheets. | Keep as a distinct code. Do not assign a clock time until MWO confirms it. |
| `E` | Appears in the cycle and sample sheets. | Keep as a distinct code. Do not assign a clock time until MWO confirms it. |
| `N` | Appears in the cycle and sample sheets. | Keep as a distinct code. Do not assign a clock time until MWO confirms it. |
| `M/N` | Appears in the written cycle. Its meaning is an open admin question. | Preserve the token. Do not convert it to `M`, `N` or two duties. |
| `-` | Appears in the written cycle. Its meaning is an open admin question. | Keep it separate from `OFF`. Do not treat it as an available day. |
| `OFF` | Appears in the written cycle. | Keep as a separate non-duty token. Do not assume it means weekly off. |
| `MJ` | Appears in Juhu sample rows. | Preserve as a separate code. Do not map it to `M`. |
| `EJ` | Appears in Juhu sample rows. | Preserve as a separate code. Do not map it to `E`. |
| `D1` | Appears in sample context and admin questions. Its meaning is unknown. | Preserve as an unknown code. Block automatic assignment. |

The repository assumptions interpret `M`, `E` and `N` as Morning, Evening and Night. They interpret `MJ` and `EJ` as Juhu duties. These expansions remain assumptions until MWO confirms them.

### 5.3 Batch model proposal

A batch may be a group of staff who share one approved cycle and one cycle offset. This is a proposed data model, not a confirmed MWO definition.

For this model, keep membership explicit and effective-dated. Store the cycle reference and the offset or anchor date for each batch. Do not assign real staff to batches from sample names or sample row order. A batch may be based on designation, team, location or another arrangement; MWO has not confirmed which model applies.

Do not generate future duties from a cycle before MWO confirms its tokens and order. Confirm batch membership and the anchor date first.

---

## 6. Duty codes, locations and shift times

| ID | Status | Rule or observation | Implementation |
|---|---|---|---|
| DUTY-001 | `OBSERVED` | The sample data uses the locations `MWO` and `Juhu`. | `IMPLEMENTED` |
| DUTY-002 | `OBSERVED` | The sample data contains `M`, `E`, `N`, `MJ`, `EJ`, `D1`, `-` and `OFF`. | `PARTIAL` |
| DUTY-003 | `OBSERVED` | The current roster UI offers `M`, `E`, `N` and `OFF` as duty choices. | `IMPLEMENTED` |
| DUTY-004 | `OBSERVED` | The API accepts a non-empty duty string. It does not validate the business meaning of that string. | `IMPLEMENTED` |
| DUTY-005 | `PROPOSED` | Store a duty code, display name, location, start time, end time and overnight flag. | `NOT IMPLEMENTED` |
| DUTY-006 | `PROPOSED` | Configure eligibility and minimum staffing for each duty and location. | `NOT IMPLEMENTED` |
| DUTY-007 | `UNRESOLVED` | MWO has not supplied the exact start and end times for `M`, `E`, `N`, `MJ`, `EJ` or `D1`. | `NOT IMPLEMENTED` |
| DUTY-008 | `UNRESOLVED` | MWO has not confirmed all valid duty codes or the display text for each code. | `NOT IMPLEMENTED` |
| DUTY-009 | `UNRESOLVED` | MWO has not confirmed whether more than one duty can be assigned to one person on one date. | `NOT IMPLEMENTED` |

### 6.1 Duty data safeguards

1. Keep the duty code separate from its display name.
2. Keep the assigned location on each roster entry.
3. Do not use a remark as a duty code.
4. Do not map an unknown duty code to a known code.
5. Use actual start and end timestamps when MWO supplies the times.
6. Do not infer an overnight duty from its label alone.

### 6.2 Current code mismatch

The team plan lists `M`, `E`, `N`, `-` and `OFF` as the Phase 1 cell choices. The current web guide lists `M`, `E`, `N` and `OFF`. The API accepts other non-empty strings.

Keep this mismatch open. Do not add `-` as an active choice until the admin defines its meaning. Do not remove sample codes from historical data.

### 6.3 Duty type and location configuration

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| DUTY-010 | `PROPOSED` | Identify whether a duty code represents a regular shift, a special duty or a non-working roster state. Do not infer this type from the code text alone. | Duty model proposal from the provisional rules baseline. | `NOT IMPLEMENTED` |
| DUTY-011 | `PROPOSED` | Configure enabled duty codes for each location. Keep each location's duty list, staffing requirements and eligibility settings separate. | Location model proposal from the provisional rules baseline. | `PARTIAL` |
| DUTY-012 | `PROPOSED` | Validate MWO and Juhu assignments as separate location duties. Do not infer that a person can work at both locations on one date. | Location validation safeguard. | `NOT IMPLEMENTED` |
| DUTY-013 | `PROPOSED` | Permit more than one assignment for a person on one date only when configured time intervals do not overlap, the configured travel and hand-over rules pass, and an authorised admin approves the combination. | Conditional multi-assignment safeguard. This proposal does not resolve DUTY-009. | `NOT IMPLEMENTED` |

A duty definition should keep the code and display name separate. It should also store its location, start and end time, overnight flag, eligible designation or group, minimum staffing value, and duty type. Do not activate a field that depends on an unresolved MWO value.

---

## 7. Duty eligibility and location rules

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| ELIG-001 | `PROPOSED` | Assign a person only to a duty and location that their approved eligibility permits. | Safe assignment safeguard. | `NOT IMPLEMENTED` |
| ELIG-002 | `PROPOSED` | Treat an unconfigured person, duty or location combination as ineligible. | Safe assignment safeguard. | `NOT IMPLEMENTED` |
| ELIG-003 | `PROPOSED` | Do not allow cross-designation cover by default. | Safe initial setting. | `PARTIAL` |
| ELIG-004 | `PROPOSED` | Record an approved exception with the reason and the approving admin. | Audit safeguard. | `NOT IMPLEMENTED` |
| ELIG-005 | `UNRESOLVED` | MWO has not supplied a designation-to-duty eligibility matrix. | Admin question B3. | `NOT IMPLEMENTED` |
| ELIG-006 | `UNRESOLVED` | MWO has not confirmed which staff can work at Juhu. | Admin question C3. | `NOT IMPLEMENTED` |

Do not assume that staff in one work group can perform every duty in that group. Do not infer cross-designation permission from one cover example.

---

## 8. Staffing requirements

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| STAFFING-001 | `PROPOSED` | Configure minimum staffing by date type, location, duty and designation or work group. | Validation safeguard. | `NOT IMPLEMENTED` |
| STAFFING-002 | `PROPOSED` | Count only staff who are eligible, active, available and assigned to the correct duty and location. | Validation safeguard. | `NOT IMPLEMENTED` |
| STAFFING-003 | `PROPOSED` | Treat approved leave as unavailable for the affected period. | Leave and staffing proposal. | `NOT IMPLEMENTED` |
| STAFFING-004 | `PROPOSED` | Show pending leave as a warning. Do not treat it as approved leave. | Leave and staffing proposal. | `NOT IMPLEMENTED` |
| STAFFING-005 | `PROPOSED` | Return `STAFFING_RULE_NOT_CONFIGURED` when a required staffing value is missing. | Safe validation behaviour. | `NOT IMPLEMENTED` |
| STAFFING-006 | `PROPOSED` | Record an admin-approved staffing exception with its reason. | Audit safeguard. | `NOT IMPLEMENTED` |
| STAFFING-007 | `UNRESOLVED` | MWO has not supplied minimum staff numbers for each shift, location and designation. | Admin question B2. | `NOT IMPLEMENTED` |
| STAFFING-008 | `UNRESOLVED` | MWO has not confirmed whether weekend or holiday staffing differs. | Admin question B6. | `NOT IMPLEMENTED` |
| STAFFING-009 | `UNRESOLVED` | MWO has not confirmed any required supervisory coverage. | No source answer. | `NOT IMPLEMENTED` |
| STAFFING-010 | `PROPOSED` | Treat an approved absence as unavailable for the affected period, in the same way as approved leave. Do not treat an unapproved absence as an approved leave record. | Availability safeguard from the provisional rules baseline. | `NOT IMPLEMENTED` |

Do not use the solver proof-of-concept value of one person per group per shift as an MWO rule. The repository marks that value as an example only.

---

## 9. Rest, consecutive duties and workload

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| REST-001 | `PROPOSED` | Check rest from the actual end time of one duty to the start time of the next duty. | Safe validation proposal. | `NOT IMPLEMENTED` |
| REST-002 | `PROPOSED` | Do not assign overlapping duty intervals. | Safe validation proposal. | `NOT IMPLEMENTED` |
| REST-003 | `PROPOSED` | Keep the minimum rest interval in configuration. | Safe validation proposal. | `NOT IMPLEMENTED` |
| REST-004 | `PROPOSED` | Return `NOT_EVALUATED` when the approved rest interval or duty times are missing. | Safe validation proposal. | `NOT IMPLEMENTED` |
| REST-005 | `PROPOSED` | Keep a night-to-morning restriction separate from the full rest rule. | Solver design proposal. | `PARTIAL` |
| REST-006 | `PROPOSED` | Keep configurable limits for consecutive duties, consecutive nights, total duties and overtime. | Workload proposal. | `NOT IMPLEMENTED` |
| REST-007 | `PROPOSED` | Use workload fairness to rank valid cover options. Do not use it to bypass a hard constraint. | Solver design proposal. | `NOT IMPLEMENTED` |
| REST-008 | `UNRESOLVED` | MWO has not confirmed minimum rest, maximum consecutive nights, weekly limits or overtime limits. | Admin questions B4 and B5. | `NOT IMPLEMENTED` |
| REST-009 | `UNRESOLVED` | MWO has not confirmed the meaning of `-` or its effect on rest and availability. | Admin question A4. | `NOT IMPLEMENTED` |
| REST-010 | `UNRESOLVED` | MWO has not confirmed how rest days or weekly offs are distributed. | Admin questions A4 and B4. | `NOT IMPLEMENTED` |
| REST-011 | `PROPOSED` | Track actual worked duties separately from planned roster duties. Use actual records when the approved workload or overtime calculation requires them. | Workload data proposal from the provisional rules baseline. | `NOT IMPLEMENTED` |

Do not insert an 11-hour rest period or another numerical value without an approved source. Do not treat `-` and `OFF` as the same value.

### 9.1 Proposed soft constraints

Use these items only to rank candidates that pass every configured hard constraint:

1. Lower recent additional-duty load.
2. Balanced `M`, `E` and `N` duties over a configured period.
3. Balanced weekend and holiday duties.
4. Lower recent overtime.
5. Fewer repeated night duties when eligible alternatives exist.
6. Fair distribution of cover assignments.
7. Fewer location changes when travel rules are configured.
8. Lower disruption to the approved roster.

Do not claim equal duty distribution when staff have different eligibility or availability.

---

## 10. Leave and absence

### 10.1 Leave types in the source material

The repository assumptions list five leave labels. The sample data contains matching labels. The admin questions also ask what `CH` means.

| Code or label | Source evidence | Required system treatment | Status |
|---|---|---|---|
| `CL` / Casual Leave | Repository assumptions and sample rows. | Preserve as a sample leave type. Do not infer entitlement. | `OBSERVED` |
| `EL` / Earned Leave | Repository assumptions and sample rows. | Preserve as a sample leave type. Do not infer balance or entitlement. | `OBSERVED` |
| `PL` / Paternity Leave | Repository assumptions and a sample row. | Keep as a separate label. Do not infer eligibility or duration. | `OBSERVED` |
| `RH` / Restricted Holiday | Repository assumptions and a sample row. | Keep as a separate label. Do not infer its calendar or approval. | `OBSERVED` |
| `C-off` / Compensatory Leave | Repository assumptions and a sample row. | Keep as a separate label. Do not infer how it is earned or used. | `OBSERVED` |
| `CH` | The admin question list asks for its meaning. | Preserve as source text. Do not map it to another leave type. | `UNRESOLVED` |

The DoPT website lists the Central Civil Services (Leave) Rules, 1972. The supplied material does not establish which service rules apply to each employee. Do not calculate leave entitlement from that listing alone.

### 10.2 Leave record and workflow

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| LEAVE-001 | `OBSERVED` | The draft leave contract has a staff ID, date, type, status and vacated duty. | `docs/contracts/leave.schema.json`. | `PARTIAL` |
| LEAVE-002 | `PROPOSED` | Keep leave records separate from roster assignments and attendance records. | Data model safeguard. | `PARTIAL` |
| LEAVE-003 | `PROPOSED` | Record the leave type, start and end, requester, approver, decision time and remarks. | Workflow proposal. | `PARTIAL` |
| LEAVE-004 | `PROPOSED` | Use the states `DRAFT`, `SUBMITTED`, `APPROVED`, `REJECTED` and `CANCELLED`. | Workflow proposal. | `PARTIAL` |
| LEAVE-005 | `PROPOSED` | Only approved leave blocks an assignment. | Safe workflow proposal. | `PARTIAL` |
| LEAVE-006 | `PROPOSED` | Show submitted leave as pending. Do not remove the assigned duty. | Safe workflow proposal. | `PARTIAL` |
| LEAVE-007 | `PROPOSED` | Record the duty that approved leave vacates. Keep the original assignment in history. | Traceability proposal. | `PARTIAL` |
| LEAVE-008 | `PROPOSED` | Set the vacated duty to null when leave does not remove an assigned duty. | Draft contract assumption. | `PARTIAL` |
| LEAVE-009 | `PROPOSED` | Create a cover requirement when approved leave creates a staffing gap. Do not assign cover automatically. | Cover safety proposal. | `NOT IMPLEMENTED` |
| LEAVE-010 | `PROPOSED` | Recheck staffing after a leave cancellation. Do not restore an old duty without review. | Safe workflow proposal. | `NOT IMPLEMENTED` |
| LEAVE-011 | `UNRESOLVED` | MWO has not confirmed who can request or approve each leave type. | Admin question D2. | `NOT IMPLEMENTED` |
| LEAVE-012 | `UNRESOLVED` | MWO has not confirmed whether another IMD system holds approved leave or leave balances. | Admin questions D3 and D4. | `NOT IMPLEMENTED` |
| LEAVE-013 | `UNRESOLVED` | MWO has not confirmed half-day rules, cancellation rules or whether every leave gap needs cover. | Admin questions D5 and D2. | `NOT IMPLEMENTED` |
| LEAVE-014 | `UNRESOLVED` | The earlier draft schema assumes no more than one leave record for a staff member on a date. MWO has not confirmed this limit or how overlapping and partial-day leave must work. | Earlier schema draft assumption. | `NOT IMPLEMENTED` |
| LEAVE-015 | `PROPOSED` | Keep leave balances read-only or omit them until the applicable entitlement source, employee coverage and balance rules are known. | Leave data safeguard from the provisional rules baseline. | `PARTIAL` |

Do not treat roster submission as approval of a leave request. The confirmed admin-submit decision applies to roster changes only.

---

## 11. Attendance

| ID | Status | Rule or observation | Authority / evidence | Implementation |
|---|---|---|---|---|
| ATT-001 | `OBSERVED` | The team plan includes an attendance page. It describes a Present state or a leave type selected from a list. | Team plan, Phase 2. | `PARTIAL` (integrated into the roster, not a separate page) |
| ATT-002 | `OBSERVED` | The draft attendance contract uses `present`, `leave` and `absent`. | `docs/contracts/v1/attendance.schema.json`. | `IMPLEMENTED` (configurable status catalog) |
| ATT-003 | `PROPOSED` | Keep attendance separate from roster assignment. | Data model safeguard. | `IMPLEMENTED` |
| ATT-004 | `PROPOSED` | Record attendance against a staff member, date and assigned duty. | Data model proposal. | `IMPLEMENTED` |
| ATT-005 | `PROPOSED` | Include a `NOT_RECORDED` state in the application model. | Data completeness proposal. | `IMPLEMENTED` (virtual state) |
| ATT-006 | `PROPOSED` | Record who enters or corrects attendance and when. | Audit proposal. | `IMPLEMENTED` |
| ATT-007 | `PROPOSED` | Do not convert an absence into leave without an approved leave record. | Data integrity safeguard. | `IMPLEMENTED` |
| ATT-008 | `PROPOSED` | Send an absence that affects staffing to admin review. | Safe workflow proposal. | `NOT IMPLEMENTED` |
| ATT-009 | `UNRESOLVED` | MWO has not confirmed who records attendance or when it is recorded. | Admin question D6. | `PARTIAL` (admin-only write is an assumption, decision 0005) |
| ATT-010 | `UNRESOLVED` | MWO has not confirmed partial attendance, late arrival or the meaning of `CH`. | Admin questions D1 and D6. | `NOT IMPLEMENTED` |
| ATT-011 | `PROPOSED` | Use `ON_APPROVED_LEAVE` as a distinct attendance state if the attendance feature is implemented. Do not treat it as proof of attendance or as a substitute for a leave approval record. | Attendance model proposal from the provisional rules baseline. | `PARTIAL` (approved leave shown separately; no attendance state) |

---

## 12. Juhu and special duties

| ID | Status | Rule or observation | Authority / evidence | Implementation |
|---|---|---|---|---|
| JUHU-001 | `OBSERVED` | Sample rows use `Juhu` as a location. | Sample duty-arrangement data. | `IMPLEMENTED` |
| JUHU-002 | `OBSERVED` | Sample rows use the codes `MJ` and `EJ`. | Sample duty-arrangement data. | `PARTIAL` |
| JUHU-003 | `OBSERVED` | Sample remarks include `Cancelled`, `In place of D1` and `In place of Forecast`. | Sample duty-arrangement data. | `PARTIAL` |
| JUHU-004 | `PROPOSED` | Keep Juhu as a distinct location. | Data model proposal. | `IMPLEMENTED` |
| JUHU-005 | `PROPOSED` | Keep `MJ` and `EJ` as distinct duty codes until MWO confirms their meaning and timing. | Safe data handling. | `PARTIAL` |
| JUHU-006 | `PROPOSED` | Keep `D1` as an unresolved code. Do not map it to another duty. | Safe data handling. | `PARTIAL` |
| JUHU-007 | `PROPOSED` | Store `In place of Forecast` as a remark or reason. Do not use it as a duty code. | Data interpretation proposal. | `NOT IMPLEMENTED` |
| JUHU-008 | `PROPOSED` | Store a cancellation as an event or status. Do not create a new duty code for it. | Data interpretation proposal. | `IMPLEMENTED` — ledger cancellation kind and cancelled roster source |
| JUHU-009 | `PROPOSED` | Link each replacement duty to the assignment or gap that it replaces. | Traceability proposal. | `IMPLEMENTED` — ledger leg links vacated and cover entry IDs |
| JUHU-010 | `UNRESOLVED` | MWO has not confirmed whether Juhu has separate staff or shares staff with MWO. | Admin question C1. | `NOT IMPLEMENTED` |
| JUHU-011 | `UNRESOLVED` | MWO has not defined `D1` or `In place of Forecast`. | Admin questions C1 and C2. | `NOT IMPLEMENTED` |
| JUHU-012 | `UNRESOLVED` | MWO has not confirmed whether one person can work at MWO and Juhu on one date. | Admin question C3. | `NOT IMPLEMENTED` |

Do not assume that a person can move between locations on the same date. Require duty times and approved travel or hand-over rules first.

---

## 13. Cover, swaps and repayment ledger

### 13.1 Cover proposals

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| COVER-001 | `OBSERVED` | Sample rows include remarks such as `In place of M of 29-10-2026` and `In place of N of 31-10-2026`. | Sample duty-arrangement data. | `IMPLEMENTED` — generated from approved cover links |
| COVER-002 | `OBSERVED` | The team plan requires ranked cover proposals, reasons and admin approval. | Team plan, Phase 3. | `PARTIAL` — manual proposals with reasons and admin approval; solver ranking not built |
| COVER-003 | `PROPOSED` | Each proposal must identify the vacancy, absent person, date, duty, location and candidate. | Proposal data rule. | `IMPLEMENTED` — ledger legs store both staff, date, location and duty |
| COVER-004 | `PROPOSED` | Check eligibility, availability, overlap and configured rest before ranking a candidate. | Solver safeguard. | `PARTIAL` — approval checks active status, leave, existing assignment and configured validation |
| COVER-005 | `PROPOSED` | Return the reason and the result of each hard check with each proposal. | Explainability safeguard. | `PARTIAL` — proposals carry a reason; full check results are not returned |
| COVER-006 | `PROPOSED` | Mark a proposal `NEEDS_ADMIN_REVIEW` when a required check is unknown. | Safe validation behaviour. | `PARTIAL` — every proposal requires explicit admin approval; no automatic assignment |
| COVER-007 | `PROPOSED` | Let an authorised admin accept, reject or edit a proposal before submission. | Approval workflow. | `PARTIAL` — accept, reject and cancel are implemented; editing a proposal is not |
| COVER-008 | `CONFIRMED` | An authorised admin's successful submission approves a selected roster change. No second approver is required in the MVP. | Project decision, 11 December 2026. | `IMPLEMENTED` — ledger approval applies the change |
| COVER-009 | `PROPOSED` | Do not send a notification before the approved roster change is committed. | Notification safeguard. | `PARTIAL` — no notifications exist; approval commits before any follow-up |
| COVER-010 | `UNRESOLVED` | MWO has not defined the full cover-selection policy or its priority order. | Admin question E2. | `NOT IMPLEMENTED` — admin selects the covering staff member manually |

### 13.2 Swaps

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| SWAP-001 | `OBSERVED` | The admin question list refers to a sample swap between two staff members for night duties. | Admin question E1. | `NOT IMPLEMENTED` — sample swap remains evidence only |
| SWAP-002 | `PROPOSED` | Store a swap as linked assignment changes. Do not store it only as a remark. | Data model proposal. | `IMPLEMENTED` — two reciprocal legs on one ledger record |
| SWAP-003 | `PROPOSED` | Record who requested, agreed to and approved each swap. | Audit proposal. | `PARTIAL` — requester and approver are recorded; separate agreement per staff member is not |
| SWAP-004 | `PROPOSED` | Validate every person, date, duty and location affected by a swap. | Validation proposal. | `IMPLEMENTED` — both legs are re-checked and validated on approval |
| SWAP-005 | `PROPOSED` | Detect a reciprocal swap only when the linked changes meet the configured swap definition. | Solver proposal. | `IMPLEMENTED` — configurable reciprocal-cover detection; informational only |
| SWAP-006 | `PROPOSED` | Do not create a repayment debt for every cover event. | Ledger safeguard. | `IMPLEMENTED` — no debt is created |
| SWAP-007 | `PROPOSED` | If MWO approves a repayment process, record the amount or duty owed and its settlement. | Conditional ledger proposal. | `NOT IMPLEMENTED` — blocked by SWAP-010 |
| SWAP-008 | `PROPOSED` | Keep corrections as reversal or adjustment events. Do not erase a ledger entry. | Audit proposal. | `IMPLEMENTED` — decisions are appended; cancellation reverts live entries and keeps history |
| SWAP-009 | `UNRESOLVED` | MWO has not confirmed who can request or approve swaps. | Admin question E5. | `PARTIAL` — admin-only `cover:*` permissions are an engineering default |
| SWAP-010 | `UNRESOLVED` | MWO has not confirmed whether cover is repaid, the repayment period or the unit owed. | Admin questions E3 and E4. | `NOT IMPLEMENTED` — no repayment fields or calculation |
| SWAP-011 | `UNRESOLVED` | MWO has not confirmed how compensatory leave is earned and granted. | Admin question E4. | `NOT IMPLEMENTED` |

---

## 14. Holidays, weekly offs and special dates

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| CAL-001 | `PROPOSED` | Keep a versioned calendar of public holidays and local special dates. | Calendar proposal. | `NOT IMPLEMENTED` |
| CAL-002 | `PROPOSED` | Apply the configured staffing rule for each date. Do not assume that a holiday has no duty. | Staffing proposal. | `NOT IMPLEMENTED` |
| CAL-003 | `PROPOSED` | Keep weekend rules separate from ordinary weekday rules. | Staffing proposal. | `NOT IMPLEMENTED` |
| CAL-004 | `UNRESOLVED` | MWO has not confirmed the holiday calendar or weekend staffing rules. | Admin question B6. | `NOT IMPLEMENTED` |
| CAL-005 | `UNRESOLVED` | MWO has not confirmed special duty rates or compensatory leave for holidays. | Admin questions B5 and E4. | `NOT IMPLEMENTED` |
| CAL-006 | `UNRESOLVED` | MWO has not defined whether `OFF` means weekly off or another roster state. | Admin question A4. | `NOT IMPLEMENTED` |
| CAL-007 | `PROPOSED` | Record the source and effective year for each configured holiday calendar. | Calendar traceability proposal from the provisional rules baseline. | `NOT IMPLEMENTED` |

---

## 15. Duty-arrangement sheet output

| ID | Status | Rule or observation | Authority / evidence | Implementation |
|---|---|---|---|---|
| SHEET-001 | `OBSERVED` | The system replaces daily manual Excel duty-arrangement sheets. | Team plan, section 1. | `PARTIAL` |
| SHEET-002 | `OBSERVED` | Sample data has both a sheet date and a duty date. | `duty-arrangement-sheet.schema.json` and sample data. | `IMPLEMENTED` in contract |
| SHEET-003 | `OBSERVED` | The draft sheet contract has `roster`, `leave`, `cover` and `cancelled` event kinds. | Draft v0 contract. | `IMPLEMENTED` — all four kinds are emitted |
| SHEET-004 | `PROPOSED` | Generate each sheet from the approved live roster and approved change records. | Data integrity proposal. | `IMPLEMENTED` — approved cover links and cancellations are included |
| SHEET-005 | `PROPOSED` | Keep the sheet issue date separate from the duty date. | Contract rule. | `PARTIAL` |
| SHEET-006 | `PROPOSED` | Group entries by duty date and location. | Output design proposal. | `PARTIAL` |
| SHEET-007 | `PROPOSED` | Keep roster, leave, cover and cancellation events distinct. | Output design proposal. | `IMPLEMENTED` |
| SHEET-008 | `PROPOSED` | Show the original assignment and its replacement link for cover. | Traceability proposal. | `IMPLEMENTED` — `In place of <duty> of <date>` from the approved cover link |
| SHEET-009 | `PROPOSED` | Preserve unexplained source remarks. Do not rewrite their meaning. | Import and output safeguard. | `PARTIAL` |
| SHEET-010 | `OBSERVED` | The team plan calls for English output, with Hindi as an option. | Team plan, Phase 2. | `NOT IMPLEMENTED` |
| SHEET-011 | `PROPOSED` | Store the roster version and rules version used to create each sheet. | Traceability proposal. | `PARTIAL` |
| SHEET-012 | `PROPOSED` | Compare generated output with the supplied sample sheets. Log every unexplained difference. | Team plan, pilot phase. | `PARTIAL` |
| SHEET-013 | `UNRESOLVED` | MWO has not confirmed the final layout, signing authority or issue process. | Admin questions F2 and G3. | `NOT IMPLEMENTED` |
| SHEET-014 | `OBSERVED` | The team plan calls for printable output and PDF export. | Team plan, Phase 2. | `IMPLEMENTED` — printable HTML plus roster Excel export (decision 0004); no server-side PDF |
| SHEET-015 | `UNRESOLVED` | MWO has not confirmed the formal issue and distribution process for the sheet. | Admin questions F2 and F3. | `NOT IMPLEMENTED` |
| SHEET-016 | `OBSERVED` | The source material distinguishes the sheet issue date from the duty date. One duty date can therefore appear in more than one issued sheet. | Sample duty-arrangement data and the provisional rules baseline. | `PARTIAL` |
| SHEET-017 | `PROPOSED` | Prepare English output first. Add Hindi only after the required wording and translation have been reviewed. | Output language proposal from the provisional rules baseline. | `NOT IMPLEMENTED` |
| SHEET-018 | `UNRESOLVED` | An earlier assumption reads red rows as approved leave and other rows as cover or swaps. The source legend and this interpretation have not been confirmed. Do not classify a row by colour alone. | Earlier project assumptions; source-sheet interpretation requires review. | `NOT IMPLEMENTED` |
| SHEET-019 | `PROPOSED` | Treat an issued duty-arrangement sheet as a dated amendment to the base roster. Preserve the source sheet and row reference. Do not remove an earlier entry only because a later sheet has the same duty date. | Source-sheet workflow proposal; multiple issue dates are recorded in SHEET-016. | `PARTIAL` |

Do not call a generated sheet an official issued order until MWO confirms its issue and sign-off process.

---

## 16. Notifications

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| NOTIFY-001 | `OBSERVED` | The team plan lists email, SMS and WhatsApp as possible notification channels. It says MWO must confirm the channel. | Team plan, Phase 4. | `NOT IMPLEMENTED` |
| NOTIFY-002 | `PROPOSED` | Send a notification only after the approved roster change has been committed. | Safety proposal. | `NOT IMPLEMENTED` |
| NOTIFY-003 | `PROPOSED` | Notify only staff affected by the change. | Privacy proposal. | `NOT IMPLEMENTED` |
| NOTIFY-004 | `PROPOSED` | Record the recipient, channel, event, roster version, delivery status and time. | Delivery audit proposal. | `NOT IMPLEMENTED` |
| NOTIFY-005 | `PROPOSED` | Retry temporary delivery failures a limited number of times. Keep each attempt in the delivery log. | Reliability proposal. | `NOT IMPLEMENTED` |
| NOTIFY-006 | `PROPOSED` | Do not send private leave remarks or personal data unless MWO approves the channel and content. | Privacy proposal. | `NOT IMPLEMENTED` |
| NOTIFY-007 | `PROPOSED` | Do not roll back an approved roster change when message delivery fails. | Transaction boundary proposal. | `NOT IMPLEMENTED` |
| NOTIFY-008 | `UNRESOLVED` | MWO has not approved a channel, sender identity or message template. | Admin question G1. | `NOT IMPLEMENTED` |
| NOTIFY-009 | `UNRESOLVED` | MWO has not confirmed hosting or data retention requirements. | Admin question G2. | `NOT IMPLEMENTED` |

Keep external notifications disabled until MWO approves the channel and message content.

---

## 17. AI-assisted functions

The team plan proposes AI support in Phase 4. It includes message drafting and the conversion of free-text leave remarks into structured data. The repository does not implement these functions.

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| AI-001 | `OBSERVED` | The team plan includes AI drafting for notification messages. | Team plan, Phase 4. | `NOT IMPLEMENTED` |
| AI-002 | `OBSERVED` | The team plan includes extraction of structured data from free-text leave remarks. | Team plan, Phase 4. | `NOT IMPLEMENTED` |
| AI-003 | `PROPOSED` | Treat AI output as a draft. Require admin review before use. | Human review safeguard. | `NOT IMPLEMENTED` |
| AI-004 | `PROPOSED` | Preserve the original text with the extracted fields. | Traceability safeguard. | `NOT IMPLEMENTED` |
| AI-005 | `PROPOSED` | Show uncertain or missing fields. Do not fill them with invented values. | Data quality safeguard. | `NOT IMPLEMENTED` |
| AI-006 | `PROPOSED` | Do not let an AI function approve leave, approve a roster change or publish a live assignment. | Approval safeguard. | `NOT IMPLEMENTED` |
| AI-007 | `PROPOSED` | Do not send a message drafted by AI before an authorised admin approves the message and roster event. | Human review safeguard. | `NOT IMPLEMENTED` |
| AI-008 | `UNRESOLVED` | MWO has not approved an AI provider, data-sharing method or retention policy. | No admin decision supplied. | `NOT IMPLEMENTED` |

---

## 18. Solver and validation rules

### 18.1 Hard constraints

Treat these as hard checks when the required source data and approved configuration exist.

| ID | Status | Check | If data or configuration is missing |
|---|---|---|---|
| SOLVER-001 | `PROPOSED` | Staff member is active on the duty date. | Return `NOT_EVALUATED`. |
| SOLVER-002 | `PROPOSED` | Staff member is eligible for the duty and location. | Return `NEEDS_ADMIN_REVIEW`. |
| SOLVER-003 | `PROPOSED` | Duty intervals do not overlap. | Return `NOT_EVALUATED` if duty times are missing. |
| SOLVER-004 | `PROPOSED` | Approved leave blocks assignment for the affected period. | Do not infer leave approval. |
| SOLVER-005 | `PROPOSED` | Configured minimum staffing is met. | Return `STAFFING_RULE_NOT_CONFIGURED`. |
| SOLVER-006 | `PROPOSED` | Configured rest and consecutive-duty limits are met. | Return `NOT_EVALUATED`. |
| SOLVER-007 | `PROPOSED` | The person is not assigned to incompatible duties or locations. | Return `NEEDS_ADMIN_REVIEW`. |
| SOLVER-008 | `PROPOSED` | A solver proposal does not change the live roster before admin submission. | Reject the write path. |

Do not treat missing configuration as a passing check. Do not mark a proposal as fully valid when a required check has no result.

### 18.2 Soft constraints

Use soft constraints only to rank valid options. See section 9.1. A soft constraint must never override a hard constraint.

### 18.3 Solver output

Each cover proposal should include:

- candidate staff ID;
- vacancy or assignment ID;
- date, duty and location;
- rank or score;
- each hard-check result;
- reasons for its soft score;
- unresolved checks;
- rules configuration version;
- source roster version.

The current solver output contract contains staff ID, date, shift, optional covered staff ID, reason and score. It does not yet contain all fields above.

### 18.4 Current solver proof of concept

Decision `docs/decisions/0002-solver-package.md` records a conditional go for the community Node CP-SAT package on Linux. It is not a production approval.

The current proof of concept:

- models `M`, `E` and `N` over two days;
- uses example staffing values;
- has an optional night-to-morning check;
- does not model `MJ`, `EJ` or `D1`;
- does not include a fairness objective;
- does not include swaps or a repayment ledger;
- does not include full multi-day rest rules;
- does not write to the live roster.

Keep production generation and automatic cover disabled until MWO confirms the required operational rules. Validate the solver against approved examples before you enable these features.

---

## 19. Data, audit and history

| ID | Status | Rule | Authority / evidence | Implementation |
|---|---|---|---|---|
| DATA-001 | `OBSERVED` | The current database has staff, roster entries, roles, permissions, users and auth sessions. | `services/api/prisma/schema.prisma`. | `IMPLEMENTED` |
| DATA-002 | `OBSERVED` | The current roster entry stores staff, date, location, duty and source. | Prisma schema. | `IMPLEMENTED` |
| DATA-003 | `OBSERVED` | The current database does not include batch, cycle or full roster history models. It now includes leave, attendance and the cover/swap ledger. | Prisma schema. | `PARTIAL` |
| DATA-004 | `PROPOSED` | Record the actor, time, action, target, before value, after value and reason for each approved change. | Audit proposal. | `PARTIAL` |
| DATA-005 | `PROPOSED` | Keep historical roster versions. Do not overwrite the only copy of an approved roster. | History proposal. | `NOT IMPLEMENTED` |
| DATA-006 | `PROPOSED` | Keep rules configuration versions and their effective dates. | Versioning proposal. | `NOT IMPLEMENTED` |
| DATA-007 | `PROPOSED` | Link each generated sheet and solver run to its source roster and rules versions. | Traceability proposal. | `PARTIAL` |
| DATA-008 | `PROPOSED` | Protect leave remarks, contact details and account data from users without a need to view them. | Privacy safeguard. | `PARTIAL` |
| DATA-009 | `UNRESOLVED` | MWO has not specified data retention, backup, restore or deletion rules. | Admin question G2. | `NOT IMPLEMENTED` |

### 19.1 Audit events

The audit model should record at least these events:

- roster entry created, changed or removed;
- roster changes submitted and approved;
- cover proposal accepted, rejected or edited;
- leave submitted, approved, rejected or cancelled;
- attendance entered or corrected;
- staff or eligibility data changed;
- rules configuration changed;
- sheet created or issued;
- notification sent or failed;
- account or permission changed.

Do not claim that the current undo feature is a complete audit log. The current schema has no audit event model.

---

## 20. Rules configuration and contracts

### 20.1 Configuration

Keep MWO-specific values in versioned configuration. Do not hide them in application code.

| Configuration key | Required value | Initial status |
|---|---|---|
| `cycle_definitions` | Ordered tokens and effective dates. | `UNRESOLVED` |
| `batch_membership` | Staff-to-batch links and effective dates. | `UNRESOLVED` |
| `duty_definitions` | Code, location, start, end and overnight flag. | `OBSERVED` codes; timings `UNRESOLVED` |
| `eligibility_matrix` | Allowed designation, group, duty and location combinations. | `UNRESOLVED` |
| `minimum_staffing` | Counts by date type, location, duty and group or designation. | `UNRESOLVED` |
| `minimum_rest_hours` | Approved minimum rest interval. | `UNRESOLVED` |
| `night_to_morning_rule` | Whether `N` blocks next-day `M`. | `PROPOSED`; not an MWO rule |
| `consecutive_duty_limits` | Approved limits and time windows. | `UNRESOLVED` |
| `leave_types` | Valid codes, labels and approval behaviour. | `OBSERVED` sample labels; policy `UNRESOLVED` |
| `holiday_calendar` | Dates and date categories. | `UNRESOLVED` |
| `cover_fairness_weights` | Ranking weights. | `PROPOSED` |
| `approval_roles` | Permissions for edit and submission. | Current admin permission `OBSERVED`; final MWO roles `UNRESOLVED` |
| `notification_channels` | Approved channels and templates. | `UNRESOLVED` |
| `location_transition_rules` | Travel and hand-over limits. | `UNRESOLVED` |

Each rules configuration version should record `version`, `effectiveFrom`, `createdAt`, `createdBy`, `reason` and approval metadata.

### 20.2 Contract rules

The repository contracts are draft version `v0`. Tracks A, B and C must review them before they become stable.

1. Keep compatible, additive changes in `v0`.
2. Copy the contract to `v1` for a breaking change.
3. Keep the old version until all three tracks have moved.
4. Do not reuse a version number.
5. Validate each example against its JSON Schema.
6. Keep the solver Zod schemas and JSON Schema examples in sync.
7. Include contract changes in a pull request.
8. State the affected version in the pull request.

Run the contract and seed checks with:

```bash
npm run test:solver
```

### 20.3 Current contract limits

| Contract | Current draft content | Important limit |
|---|---|---|
| Roster | Monthly roster entries and source. | Does not store full approval history or roster version. |
| Leave | Staff, date, type, status and vacated duty. | Does not define request history, date ranges or partial-day leave. |
| Attendance | Date, staff, configured status, label, remark and record/update actor and time. | `NOT_RECORDED` is virtual. Partial attendance, late arrival and `CH` are `UNRESOLVED` (`ATT-010`). |
| Solver input | Staffing configuration, staff, roster, leave and optional ledger. | Does not define a full eligibility matrix, duty times or rules version. |
| Solver output | Proposals and unfilled slots. | Does not include all hard-check results, unresolved checks or source versions. |
| Duty-arrangement sheet | Sheet date, duty date, location, staff, designation, duty, leave, remark and event kind. | Uses fixed sample designation and duty enums. It does not prove MWO policy. |
| Authentication | User and session response. | Does not define an MWO password policy or admin approval hierarchy. |

Do not expand a contract to encode an unresolved MWO rule as a fixed value.

---

## 21. Current implementation boundary

This section separates the current repository from the planned product.

| Area | Current repository state | Rule status |
|---|---|---|
| Login | Email and password login; seeded accounts. | `OBSERVED` |
| Roles | `ADMIN` and `EMPLOYEE`; permission checks in the API. | `OBSERVED` |
| Sessions | Refresh token rotation and PostgreSQL session storage. | `OBSERVED` |
| Monthly roster | Authenticated monthly roster view. | `OBSERVED` |
| Admin edits | Local staged create, update and delete actions. | `OBSERVED` |
| Submit | Submit sends individual API calls and refreshes the roster. | `OBSERVED` |
| Duty validation | API checks basic shape, date and staff. It does not check duty meaning or MWO rules. | `OBSERVED` |
| Leave | Leave data model, balances and approval API exist. The leave form and calendar are not built. | `PARTIAL` |
| Attendance | Attendance model, configurable status catalog, monthly read and admin-only write API, roster badges. | `PARTIAL` |
| Batch and cycle | No batch or cycle model in the current database. | `NOT IMPLEMENTED` |
| Solver | Technical proof of concept only. | `PARTIAL` |
| Cover workflow | Ledger API and admin screen for cover, swap and cancellation proposals with approval, rejection and cancellation history. | `PARTIAL` |
| Swap ledger | Ledger records cover, swap and cancellation legs with history; no repayment or compensation ledger. | `PARTIAL` |
| Audit | Append-only audit events for roster entries, roster submission, sheet generation, leave decisions and ledger decisions. | `PARTIAL` |
| Sheet export | Generated sheet document, stored sheet, printable HTML and Excel export of the roster grid, one worksheet per location. Formal issue and signing are not built. | `PARTIAL` |
| Notifications | No approved channel or send workflow. | `NOT IMPLEMENTED` |
| AI | Proposed in the team plan only. | `NOT IMPLEMENTED` |
| Public roster page | The team plan mentions a public display. Current roster routes require a signed-in user. | `UNRESOLVED` |

Do not describe a planned feature as implemented. Do not describe a draft contract as an active workflow.

---

## 22. Safe MVP and release gates

### 22.1 Safe work for the current phase

The team may continue work on these items without inventing MWO policy:

- staff records with source and status fields;
- authentication and API permission checks;
- monthly roster view;
- admin-staged roster edits;
- admin submission as the approval event;
- preservation of source duty codes;
- basic data validation;
- draft contracts and tests;
- audit and rules-version design;
- duty-arrangement sheet design using approved records.

### 22.2 Features to keep disabled or manual

Keep these features disabled until the required MWO values are confirmed:

- automatic roster generation from the eight-token cycle;
- automatic interpretation of `M/N`, `-`, `D1`, `MJ` or `EJ`;
- cross-designation substitution;
- numerical staffing checks without configured values;
- rest checks without duty times and an approved interval;
- consecutive-duty and overtime limits without approved values;
- automatic leave balance calculation;
- automatic compensatory leave or repayment calculation;
- automatic cross-location cover;
- automatic cover selection that writes to the live roster;
- external notification;
- anonymous public display of staff data.

### 22.3 Pilot gate

Run the system beside the existing Excel process. Use an admin-approved source roster for comparison.

1. Compare each generated sheet with the approved source sheet.
2. Record each difference.
3. Explain each difference before acceptance.
4. Obtain admin acceptance for the pilot output.
5. Keep the existing Excel process as the operational reference during the pilot.

Do not make the application the operational source until MWO accepts the pilot process.

---

## 23. Open decision register

Keep each question open until the named authority supplies an answer. The default action must not invent a value.

| ID | Question | Blocks | Safe action until resolved |
|---|---|---|---|
| A1 | What is a batch? How many batches exist? | Cycle generation | Do not generate by batch. Phase 2 does not model a batch (decision 0004). |
| A2 | Is the cycle exactly `E, M, E, M/N, -, N, -, OFF`? Is it eight days? | Cycle generation | Preserve the source sequence only. |
| A3 | What does `M/N` mean? | Cycle generation | Do not expand the token. |
| A4 | What is the difference between `-` and `OFF`? | Availability and rest | Keep the values distinct. |
| A5 | Do all designations use the same cycle? | Cycle generation | Do not infer a shared cycle. |
| A6 | Who assigns a batch and its start date? When can it change? | Staff and cycle model | Require a recorded admin decision. |
| B1 | What are the exact times of `M`, `E`, `N`, `MJ`, `EJ` and `D1`? | Rest and overlap checks | Do not guess times. |
| B2 | What is the minimum staffing for each duty, location and designation? | Staffing and solver | Return `STAFFING_RULE_NOT_CONFIGURED`. |
| B3 | Can one designation cover another? | Eligibility and solver | Do not allow cross-designation cover. |
| B4 | What rest and consecutive-duty limits apply? | Validation and solver | Mark rest compliance `NOT_EVALUATED`. |
| B5 | What does “O.T arrangement” cover? Is there an overtime cap? | Workload and fairness | Do not calculate overtime policy. |
| B6 | Does staffing change on weekends or holidays? | Staffing | Use no inferred variation. |
| C1 | What are `MJ`, `EJ` and `D1`? Does Juhu have separate staff? | Juhu duties | Preserve codes; do not auto-schedule. |
| C2 | What does “In place of Forecast” mean? | Sheet and cover logic | Preserve the remark. |
| C3 | Can staff work at MWO and Juhu on one date? | Location validation | Require admin review. |
| C4 | Are there other duty codes? | Duty definitions | Accept only configured codes in future validation. |
| D1 | Which leave types are valid? What does `CH` mean? | Leave and attendance | Do not map `CH`. |
| D2 | Who approves each leave type? How is leave requested? | Leave workflow | Do not auto-approve leave. |
| D3 | Is leave tracked in another IMD system? | Integration | Do not assume this app is the master. |
| D4 | Where are leave balances held? | Leave balance | Do not calculate balances. |
| D5 | Does each approved leave require cover? | Cover workflow | Create a review item; do not assign cover. |
| D6 | Who records attendance and when? | Attendance | Do not infer attendance process. |
| E1 | Who requested and approved the sample swap? | Swap workflow | Keep the sample as evidence only. |
| E2 | How does MWO select cover? | Solver ranking | Show reasons and require admin review. |
| E3 | Are swaps repaid? For how long? | Repayment ledger | Do not create a debt. |
| E4 | How is compensatory leave granted? | Leave and ledger | Do not calculate entitlement. |
| E5 | Can staff agree swaps, or must an admin arrange them? | Swap workflow | Require admin review. |
| F1 | How far ahead is the duty arrangement prepared? | Workflow and sheet | Do not assume a publication lead time. |
| F2 | Who signs “For Head”? Who approves a formal sheet? | Formal issue process | Treat admin submission as app approval only. |
| F3 | How do staff receive the sheet today? | Notifications | Do not send external messages. |
| F4 | What are the main problems in the current process? | Priorities | Collect admin feedback. |
| F5 | How long does sheet preparation take? | Success measure | Record a baseline during the pilot. |
| G1 | Which notification channels are allowed? | Notifications | Keep external delivery disabled. |
| G2 | Which hosting, security and data policies apply? | Deployment and privacy | Do not deploy with real staff data before review. |
| G3 | Must the app and sheet use English, Hindi or both? | Content and output | Use English for the first draft only. |
| G4 | Who are the admin users? How many are there? | Account setup | Use controlled seed accounts only. |
| H1 | Which batch or month can be used for the pilot? | Pilot | Do not select a live pilot without admin agreement. |

---

## 24. Change control

1. Keep this document provisional until MWO confirms the related operational rules.
2. Record the authority and date for each confirmation.
3. Move a rule to `CONFIRMED` only when its authority is clear.
4. Keep source observations as `OBSERVED` until an authority confirms their meaning.
5. Keep proposed safeguards as `PROPOSED` until the project adopts them.
6. Keep unanswered items as `UNRESOLVED`.
7. Update `docs/assumptions.md` when a guess changes or becomes confirmed.
8. Update contracts and tests when a rule changes the data model or behaviour.
9. Use a pull request for each rule or contract change.
10. Require review from Tracks A, B and C for a shared contract change.
11. Keep old rules configuration versions for historical review.
12. Add a test for each new rule that the application enforces.

Do not hard-code a local MWO duty value until MWO confirms it. Project security safeguards may be implemented as engineering requirements. Do not present them as MWO service policy.

---

## 25. Glossary

| Term | Meaning in this document |
|---|---|
| Admin | A user with the required admin permission. |
| Authorised admin | An authenticated user who has `roster:write`. |
| Attendance | A record of a person's presence or absence for an assigned duty. |
| Batch | A proposed group of staff who share a roster cycle. MWO has not confirmed this definition. |
| Cover | A replacement assignment for a duty gap. |
| Duty code | A short label such as `M`, `E`, `N`, `MJ` or `EJ`. |
| Duty date | The date when the duty takes place. |
| Live roster | The roster data stored by the API and shown after a successful submission. |
| MWO | The project unit name used in the supplied material. The exact local roster policy remains subject to MWO confirmation. |
| Roster entry | One person's duty or non-duty record for a date and location. |
| Rules configuration | Versioned values used by roster generation, validation or cover selection. |
| Solver | The software component that checks constraints and suggests cover options. |
| Submitted changes | Staged roster actions sent by an authorised admin to the API. |
| Unresolved check | A check that cannot produce a valid result because a required rule or source value is missing. |

Keep code identifiers, API names and official source labels unchanged. Define each project term before its first use in user-facing instructions.

---

## 26. References

### Supplied project files

- `MWO Duty Roster System Team Plan for 3.docx`
- `mwo-provisional-rules.md`

### Repository files

- [Current rules file](https://github.com/KrishCodesw/imd-mwo/blob/main/docs/rules.md)
- [Assumptions](https://github.com/KrishCodesw/imd-mwo/blob/main/docs/assumptions.md)
- [Admin questions](https://github.com/KrishCodesw/imd-mwo/blob/main/docs/admin-questions.md)
- [Phase 0 plan](https://github.com/KrishCodesw/imd-mwo/blob/main/docs/phase-0.md)
- [Contract overview](https://github.com/KrishCodesw/imd-mwo/blob/main/docs/contracts/README.md)
- [Authentication decision 0003](https://github.com/KrishCodesw/imd-mwo/blob/main/docs/decisions/0003-authentication-and-sessions.md)
- [Solver decision 0002](https://github.com/KrishCodesw/imd-mwo/blob/main/docs/decisions/0002-solver-package.md)
- [API README](https://github.com/KrishCodesw/imd-mwo/blob/main/services/api/README.md)
- [Web app README](https://github.com/KrishCodesw/imd-mwo/blob/main/apps/web/README.md)
- [Seed README](https://github.com/KrishCodesw/imd-mwo/blob/main/seed/README.md)

### Writing standard

- [ASD-STE100, Issue 9, January 2025](https://www.asd-ste100.org/assets/files/ASD-STE100_ISSUE9.pdf)

### External context only

These links may help the team understand the wider IMD environment. They do not establish local MWO roster, leave or staffing rules.

- [IMD Regional Meteorological Centre Mumbai](https://mausam.imd.gov.in/mumbai/?lang=en)
- [IMD SOP for Weather Forecasting and Warning](https://mausam.imd.gov.in/imd_latest/contents/pdf/forecasting_sop.pdf)
- [IMD meteorological services for civil aviation](https://mausam.imd.gov.in/imd_latest/contents/meteorological-services-civil-aviation.php)
- [DoPT Personnel Policy Division](https://dopt.gov.in/documents/acts-and-policies/personnel-policy-division-YzM0EjMtQWa)

---

**Final rule:** When evidence is missing, preserve the source value and stop the affected automatic decision. Show `NEEDS_ADMIN_REVIEW` instead of inventing a rule.