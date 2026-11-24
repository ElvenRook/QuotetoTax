This procedure explains how QuotetoTax responds to a personal data breach. It applies the [Incident Response Procedure](/legal/incident-response) to incidents involving personal data and sits alongside the [Security Policy](/legal/security), [Privacy Policy](/privacy) and [Data Processing Agreement](/legal/dpa). It reflects the UK GDPR notification duties in Articles 33 and 34. Publication of a procedure does not by itself establish compliance: the steps must be followed and the decisions recorded.

## 1. What counts as a breach

A **personal data breach** is a breach of security leading to the accidental or unlawful destruction, loss, alteration, unauthorised disclosure of, or access to, personal data. It is not limited to a malicious attack. Examples include:

- an account is taken over and client records are viewed or exported;
- a file containing personal data is sent to the wrong recipient or exposed by a misconfigured link;
- data is lost through an unrecoverable failure or a failed backup restore;
- personal data is altered without authorisation, so records are no longer accurate; or
- a credential, API key or backup containing personal data is exposed.

A suspicious event is treated as a potential breach until assessment shows otherwise. A **near miss** — an attempt that did not expose data — is logged under the incident procedure but is not normally notifiable.

## 2. Roles and legal position

| Situation | Our role | Who is primarily affected |
| --- | --- | --- |
| Data a customer puts into the Service (clients, quotes, invoices, jobs) | Processor | The customer is the controller and decides what to notify |
| Account, website, support and billing data | Controller | We assess and notify directly where required |
| Optional integrations and payment providers | Depends on the data flow | Determined case by case against the [DPA](/legal/dpa) |

Where we are a processor, we notify the affected customer **without undue delay** after becoming aware of a breach affecting their data, and give them the information they reasonably need to meet their own obligations. Where we are a controller, we assess the risk to individuals and notify the ICO and, where the risk is high, the affected individuals.

## 3. Immediate actions

1. **Start the incident log.** Use the [Incident Response Procedure](/legal/incident-response): record the time, source, severity and a one-line description.
2. **Preserve evidence.** Snapshot relevant logs and data, and record request identifiers and the affected time window. Do not erase or overwrite material before the snapshot unless active harm makes waiting unsafe; note any exception.
3. **Contain.** Revoke access, rotate exposed credentials, disable the affected path and stop further exposure. Prefer the narrowest effective control.
4. **Scope the data.** Identify which records, categories of data, customers and individuals may be involved, and whether the data was actually accessed, altered, lost or merely exposed.
5. **Start the assessment in §4.** Do this in parallel with containment. The 72-hour clock runs from awareness, not from the end of the investigation.
6. **Escalate.** Involve the external escalation route for vendor-caused incidents, and seek professional legal advice where the classification is uncertain.

"Awareness" means reaching a reasonable degree of certainty that a security incident has occurred and personal data is involved. A prolonged investigation does not postpone the assessment or an initial notification.

## 4. Risk assessment

Ask three questions and write down the reasoning for each:

1. **Has personal data been compromised?** Confirm that the affected information identifies or could identify a person. Not every security incident is a personal data breach.
2. **What is the scale?** Record the categories of data, the approximate number of affected individuals and records, and the customers concerned. Special category data, children's data, financial data and credentials raise the risk.
3. **What is the risk to rights and freedoms?** Consider likelihood and severity together: how easily the data could be misused, whether it was encrypted or otherwise protected, how quickly exposure was contained, whether the data was merely accessed or also exfiltrated, and what harm could follow (identity theft, fraud, loss of confidentiality, embarrassment or discrimination).

The outcome is one of four decisions:

| Outcome | Action |
| --- | --- |
| No personal data involved | Log under the incident procedure; no breach register entry needed |
| Breach, unlikely to result in a risk to individuals | No regulator notification, **but record it** in the internal breach register with the reasoning |
| Breach likely to result in a risk to individuals | Notify the ICO without undue delay and where feasible within **72 hours** of awareness |
| Breach likely to result in a **high** risk to individuals | Notify the ICO **and** the affected individuals without undue delay |

If the information available at 72 hours is incomplete, send an initial notification with what is known and a staged follow-up when more is known. If notification is delayed beyond 72 hours, record the specific reasons for the delay.

## 5. Notifying customers

Where we act as processor, we notify the affected customer without undue delay after becoming aware, with information reasonably available at the time:

- what happened and when it was detected;
- the categories and approximate number of affected individuals and records;
- the likely consequences;
- the measures taken to contain and remediate the breach;
- an incident contact point; and
- any advice the customer should consider, including their own regulator obligations.

Further information is provided as the investigation progresses. We preserve evidence where reasonably necessary to investigate or prevent further harm, and we do not disclose one customer's incident to another.

## 6. Notifying the ICO

The UK supervisory authority is the **Information Commissioner's Office**:

- Website: [ico.org.uk](https://ico.org.uk/)
- Helpline: 0303 123 1113

Where notification is required, it is made without undue delay and, where feasible, within 72 hours of awareness. The notification includes:

- a description of the breach, including when it occurred and when it was detected;
- the categories and approximate number of individuals and records affected;
- the likely consequences for individuals;
- the measures taken or proposed to address the breach, including mitigation; and
- the name and contact details of the incident contact point.

Missing details may be provided in stages. The notification and its supporting reasoning are retained as evidence.

## 7. Notifying affected individuals

Where a breach is likely to result in a **high** risk to individuals, those individuals are informed without undue delay in clear and plain language. The message describes what happened, the likely consequences, the contact point and what the individual can do to protect themselves. It does not include unnecessary personal data or internal security detail.

Notification to individuals is not required where one of the statutory exceptions applies — for example, where appropriate protection such as encryption made the data unintelligible, where subsequent measures have removed the high risk, or where individual notification would involve disproportionate effort (in which case a public communication may be appropriate). Each exception is recorded with the evidence supporting it; it is never assumed.

## 8. Internal record

Every breach is recorded internally, whether or not it is notifiable. This is a legal requirement in its own right and the evidence trail for a later regulator review. The record contains:

| Field | Content |
| --- | --- |
| Detection | When and how the breach became known |
| Facts | Cause, time window, systems, data categories, individuals and records affected |
| Consequences | Actual and likely harm |
| Measures | Containment, remediation and mitigation, with timestamps |
| Decisions | Risk rating, notification decision, exceptions relied on, and reasons |
| Notifications | Who was notified, when, through which channel, and what was said |
| Owner and closure | Lead responder, root cause, corrective actions and completion dates |

## 9. After the breach

Containment is not the end. A post-incident review identifies the root cause, checks whether the containment and recovery were effective, and assigns corrective actions with owners and due dates. Where a third party caused the breach, the vendor risk record is updated. Where a control failed, the [Security Policy](/legal/security) and the relevant runbook are updated. Lessons are validated by a test or a tabletop exercise rather than a promise.

## 10. Contact and review

Suspected breaches should be reported immediately to **{{SUPPORT_EMAIL}}**. Do not include passwords, API keys or unnecessary personal data in a report. Customers can exercise their data protection rights as described in the [Privacy Policy](/privacy).

This procedure is reviewed at least annually, and after any breach, a material service change or a change in applicable law. It is maintained with the [Incident Response Procedure](/legal/incident-response) and the [Privacy and Data Governance Controls](/legal/governance).

## 11. Related documents

[Security Policy](/legal/security) · [Incident Response Procedure](/legal/incident-response) · [Privacy Policy](/privacy) · [Data Processing Agreement](/legal/dpa) · [Privacy and Data Governance Controls](/legal/governance)
