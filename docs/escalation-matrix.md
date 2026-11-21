# Escalation Matrix

Who does what, how fast, and when to call someone else (SOC 2 **CC7.2**).

- **Status:** drafted 2026-11-21
- **Companions:** `SECURITY.md` incident runbook (severity definitions + triage),
  `docs/emergency-contacts.md` (the actual numbers/addresses),
  `docs/playbook/alerting.md` (what pages you and when), `docs/disaster-recovery.md` §7

---

## 1. Responder model

**Single operator.** The owner is the only first responder — there is no
on-call rotation and no second engineer. This is a documented property of the
system, not an oversight: every automation below exists because a human cannot
be awake and watching.

| Role | Who | Status |
|---|---|---|
| Primary responder | Owner | ✅ current |
| Backup responder | — | **N/A while solo** — re-evaluate the moment a second contributor exists |
| Vendor escalation | see `docs/emergency-contacts.md` | ⏳ contacts not yet collected |

---

## 2. Severity → response

Severity definitions are authoritative in `SECURITY.md`; this table adds the
**timing and escalation** half.

| Severity | Definition (see `SECURITY.md`) | Acknowledge | Contain by | Escalates to |
|---|---|---|---|---|
| **SEV-1** — credential compromise / data exfiltration | Stolen session tokens, unexpected password change, client data exported | **Immediately** (paged) | **1 hour** — rotate exposed secret, revoke sessions, take the app down if needed | ICO within **72 h** if personal data is at risk (UK GDPR Art. 33); affected customers without undue delay |
| **SEV-2** — abuse or partial outage | Rate-limit storm, spam sent from the account, AI quota exhaustion | **1 hour** | **4 hours** — contain (rate limits / suspend sign-in), then investigate `AuditEvent` | Hosting / email vendor if the cause is external |
| **SEV-3** — low-risk anomaly | 4xx/5xx spikes, repeated failed logins | Next working session | Next maintenance window | None — logged and reviewed |

**Out-of-band alerting is what makes these times achievable** (live since
2026-09-23): HetrixTools pages on downtime, GlitchTip pages on error bursts.
Both originate from *third-party* servers, so they still arrive when our own
email transport is broken.

---

## 3. Escalation ladder

Escalate **one rung at a time**, and record the reason for each jump.

```
Rung 0  Observe      — read the alert, correlate x-request-id with AuditEvent
Rung 1  Self-fix     — contained, root cause identified, fix + verify
Rung 2  Vendor       — cause is external: hosting, email, DNS, Stripe, GitHub
                       → contacts + expected response times: docs/emergency-contacts.md
Rung 3  Data breach  — personal data involved or suspected
                       → UK GDPR: notify the ICO within 72 h of becoming aware,
                         and affected data subjects without undue delay
                       → preserve evidence FIRST (runbook §4 step 3)
Rung 4  Business     — service down > RTO (4 h) or unrecoverable data loss
                       → follow docs/disaster-recovery.md; consider status comms
```

**Never skip evidence preservation to move faster** — a snapshot of the DB
volume and logs before cleanup is what makes the post-incident review possible
(`docs/production-runbook.md` §4).

---

## 4. What to record, every time

Append to the incident log (a local file when the app itself is the problem,
otherwise `AuditEvent`):

| Field | Notes |
|---|---|
| Detected at | ISO timestamp + which alert fired |
| Severity | SEV-1/2/3 + one-line justification |
| x-request-id(s) | Correlates logs, GlitchTip and `AuditEvent` |
| Actions taken | In order, with timestamps — contain, eradicate, recover |
| Secrets rotated | Which ones; note if `BETTER_AUTH_SECRET` was rotated (ends all sessions **and** breaks OAuth ciphertext — AGENTS.md "Auth Gotcha") |
| Data at risk | Yes/no + which tables/rows; drives the Rung 3 decision |
| Closed at + root cause | |
| Follow-ups | Anything that becomes a backlog item |

---

## 5. Tabletop test

A runbook nobody has rehearsed is a wish. Quarterly, walk the scenario on
paper — **no production changes**.

**Suggested scenario rotation:** (1) SEV-1 credential compromise,
(2) host loss + restore from an off-host backup, (3) DDoS / abuse flood
(`docs/playbook/ddos.md`), (4) vendor outage (email or DNS).

**Pass criteria:** severity assigned correctly; the correct rungs were named in
order; the right contacts were identified from `docs/emergency-contacts.md`
*without opening anything else*; evidence-preservation step was not skipped;
RTO/RPO numbers were quoted from `docs/disaster-recovery.md`.

### Test record

| Date | Scenario | Duration | Outcome | Gaps found | Follow-up |
|---|---|---|---|---|---|
| _(none yet)_ | | | | | First tabletop not yet scheduled |

---

## 6. Review

Re-read this document when: a second contributor joins (§1 changes), after any
SEV-1/SEV-2 incident (§4 follow-ups), and annually with
`docs/vendor-risk-register.md` and `docs/change-management.md`.
