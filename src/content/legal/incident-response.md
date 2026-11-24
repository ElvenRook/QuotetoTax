This procedure sets out how QuotetoTax detects, triages, contains, investigates and closes security incidents. It applies to the application, its API, the client portal, the database, stored attachments, supporting infrastructure and third-party services used by the Service. Incidents involving personal data are also handled under the [Data Breach Procedure](/legal/breach); the controls this procedure relies on are described in the [Security Policy](/legal/security).

## 1. Principles

1. **Contain harm, then preserve evidence.** Stop active damage, but snapshot logs and data before cleanup wherever doing so does not allow the harm to continue.
2. **One incident log, one timeline.** Record what was observed, when, and what was done, in order. Do not rely on memory during a high-pressure hour.
3. **Classify early, revisit often.** Severity can change as evidence grows; reclassify and say why.
4. **Communicate facts, not guesses.** State what is known, what is unknown and when the next update will be provided.
5. **Fix the cause, not the symptom.** Every incident ends with root cause, corrective actions and owners.

## 2. Roles

The Service currently operates on a **single-operator model**: the owner is the first responder, investigator and decision-maker. There is no on-call rotation and no second engineer. That is a documented property of the operation, not an oversight. Automation and third-party alerting exist because a person cannot watch every signal continuously.

| Role | Responsibility |
| --- | --- |
| Primary responder | Acknowledge alerts, assign severity, contain, investigate, recover, notify and close the incident log. |
| Vendor escalation | Engage the hosting, email, payment, DNS or error-tracking provider when the cause is external. |
| Professional advice | Seek legal or accounting advice for breach, contract or regulatory questions. |
| Customers | Report suspected compromise of their account or data promptly to the support address below. |

If a second responder joins the operation, the incident log must name who led each decision and who reviewed it.

## 3. Detection

Incidents are detected through:

- **External alerts.** Uptime monitors check the public health endpoints from outside our network; an error-monitoring service alerts on error bursts. Because these alerts originate from third-party servers, they still arrive if our own email transport is broken.
- **Operational bots.** Backup verification and service watchdog checks report to an out-of-band messaging channel.
- **Application signals.** The audit trail and aggregate security statistics show failed sign-ins, blocked challenges, guard escalations, rate-limit events and unusual mutations. Request identifiers correlate logs, error reports and audit rows.
- **Reports from people.** Customer reports, vendor abuse notices, payment disputes and suspicious support requests.
- **Routine work.** Code review, dependency audits, penetration testing and tabletop exercises often surface issues before they become incidents.

A report is an incident until triage proves otherwise. Do not dismiss an alert because "nothing looks wrong" without checking the underlying evidence.

## 4. Severity

| Severity | Examples | Acknowledge | Contain by |
| --- | --- | --- | --- |
| **SEV-1** | Stolen session or API credential, unexpected password change, unauthorised export or alteration of client data, confirmed personal-data breach | Immediately | 1 hour — revoke access, rotate the affected secret, take the service offline if needed |
| **SEV-2** | Rate-limit storm, spam sent from the account, AI quota exhaustion, partial outage, suspected abuse without confirmed data loss | 1 hour | 4 hours — throttle or block, then investigate the audit trail |
| **SEV-3** | Isolated 4xx/5xx spike, repeated failed logins with no success, low-risk anomaly | Next working session | Next maintenance window — log and monitor |

If personal data may be involved, escalate at least one level and start the [Data Breach Procedure](/legal/breach) assessment immediately.

## 5. Response lifecycle

### Step 1 — Open the incident log

Record the detection time (ISO timestamp), the source of the alert, the initial severity and a one-line justification. Give the incident a short reference so later notes, commits and communications can point to it.

### Step 2 — Triage

Correlate request identifiers with audit events and structured logs. Establish: what is affected, when it started, whether access is still active, whether personal data is involved, and which systems or tenants are in scope. Assign the severity from §4 and name the escalation rung from §7.

### Step 3 — Preserve evidence

Capture a snapshot of the affected database volume and relevant logs, export the relevant audit rows, and note the request identifiers and time window. Do not delete, overwrite or "clean up" affected records until the snapshot exists. If active harm makes waiting unsafe, contain first and document exactly what could not be preserved and why.

### Step 4 — Contain

Apply the narrowest control that stops the harm:

- revoke sessions and API keys tied to the affected account;
- rotate the credential that is exposed, in the documented rotation order;
- block or throttle the offending address or feature, using the rate limiter and abuse guard;
- disable the affected integration or sign-in path if necessary; or
- take the service offline if continuing to run would cause further loss.

Rotating the application's main signing secret ends every session and can make encrypted integration tokens unreadable, requiring integrations to be reconnected. That consequence is documented internally and must be weighed before the rotation is performed.

### Step 5 — Investigate

Build a timeline from the audit trail, application logs, error reports and infrastructure logs. Identify the entry point, the privileges used, the data touched, and whether the actor is still present. Distinguish confirmed facts from hypotheses in the log. Keep the tenant scope explicit: one customer's incident must not become an excuse to read another customer's data.

### Step 6 — Eradicate

Remove the cause: revoke persistent access, patch the vulnerability, remove malicious artefacts, invalidate stale tokens and correct misconfiguration. Verify the fix with targeted tests before restoring normal traffic.

### Step 7 — Recover

Return to service using the most recent **known-good** backup, checking its checksum before any destructive restore step. Follow the internal disaster-recovery runbook, verify data integrity and key workflows after recovery, and monitor closely for recurrence. Note the recovery point actually achieved, not the theoretical target.

### Step 8 — Notify

If personal data is involved, run the [Data Breach Procedure](/legal/breach) in parallel: assess the risk, notify customers where we are their processor, and notify the regulator and affected individuals where required. Vendor incidents follow the external escalation route. Customers are told what happened, what was affected and what to do — never speculation.

### Step 9 — Close and learn

Record the closure time, root cause, data at risk (yes/no plus the tables or records involved), secrets rotated and every follow-up action with an owner and due date. Add the incident's lessons to the relevant runbook or code guard. An incident without a corrective action is not closed.

## 6. What to record

| Field | Notes |
| --- | --- |
| Detected at | ISO timestamp and the alert or report that fired |
| Severity and rationale | SEV-1/2/3 with the reason for the classification |
| Request identifiers | Correlates logs, error reports and audit rows |
| Actions taken | In order, with timestamps — contain, eradicate, recover |
| Secrets rotated | What was rotated, and the side effects recorded |
| Data at risk | Yes/no, and which categories or records; drives the breach decision |
| Notifications | Who was told, when, and with what information |
| Closed at and root cause | Final state and evidence for it |
| Follow-ups | Each item with an owner and due date |

## 7. Escalation

Escalate one rung at a time, recording why each jump was made:

```
Rung 0  Observe      read the alert; correlate request IDs with audit events
Rung 1  Self-fix     contained; root cause identified; fix applied and verified
Rung 2  Vendor       cause is external: hosting, email, DNS, payment or source control
Rung 3  Data breach  personal data involved or suspected → Data Breach Procedure
Rung 4  Business     service down beyond the recovery objective, or unrecoverable loss
                     → disaster-recovery runbook and status communication
```

Never skip evidence preservation to move faster. A snapshot taken before cleanup is what makes the post-incident review possible.

## 8. Communication

The primary responder is the single point of contact. Internal notes stay in the incident log; customer-facing updates go through the support address or an in-app notice. Updates must say what is known, what is still being investigated, and when the next update is expected. Do not publish personal data, credentials or internal security configuration in a status message. Reports of a suspected incident can be sent to **{{SUPPORT_EMAIL}}**.

## 9. Exercises and review

A runbook nobody has rehearsed is a wish. A tabletop scenario is walked through on paper **quarterly**, with no production changes. Suggested scenarios rotate through credential compromise, host loss and restore from backup, an abuse or denial-of-service flood, and a vendor outage.

A pass requires the right severity, the correct escalation rungs in order, the correct contacts identified, evidence preservation before cleanup, and accurate recovery objectives. Gaps become follow-up actions in the incident log. This procedure is reviewed after any SEV-1 or SEV-2 incident, when the responder model changes, and annually with the [Security Policy](/legal/security) and [Data Breach Procedure](/legal/breach).

## 10. Related documents

[Security Policy](/legal/security) · [Data Breach Procedure](/legal/breach) · [Privacy Policy](/privacy) · [Data Processing Agreement](/legal/dpa) · [Privacy and Data Governance Controls](/legal/governance)
