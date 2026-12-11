# **QuotetoTax**

## **Master Software Blueprint & Product Specification**

**Document Type:** Product / Architecture / Functional Blueprint  
**Product:** QuotetoTax  
**Market:** United Kingdom  
**Primary Users:** UK tradespeople, contractors, sole traders and small service businesses  
**Document Purpose:** Master source of truth for product development, AI agents, testing, refactoring, compliance and future feature development.

---

# **1\. Product Definition**

QuotetoTax is a UK-focused business management platform designed to help tradespeople, contractors and small businesses manage the financial and administrative side of running a business.

The core philosophy is simple:

> **You started a business. Not a paperwork business.**

QuotetoTax should reduce the amount of time users spend dealing with quotations, invoices, payments, expenses, tax administration, job costing and financial record keeping.

The product should bring the business lifecycle into one connected system rather than forcing the user to maintain disconnected spreadsheets, documents and applications.

The software should feel like a practical business tool rather than traditional accounting software.

It should be:

* Simple  
* Practical  
* UK-focused  
* Easy to understand  
* Mobile-friendly  
* Professional  
* Accurate  
* Transparent  
* Secure  
* Evidence-based  
* Designed around how tradespeople actually work

QuotetoTax is not intended to replace professional accountants or tax advisers.

Where tax, accounting or legal interpretation is required, the system should provide calculations, records, prompts and explanations based on configured rules while clearly distinguishing software calculations from professional advice.

---

# **2\. The Core Problem**

Many small businesses have a similar problem.

The actual work is usually not the difficult part.

The administrative workload is.

A typical business may have to:

1. Find a customer  
2. Record customer details  
3. Prepare a quotation  
4. Send the quotation  
5. Wait for acceptance  
6. Schedule the work  
7. Purchase materials  
8. Record expenses  
9. Track labour  
10. Complete the job  
11. Create an invoice  
12. Send the invoice  
13. Chase payment  
14. Record payment  
15. Calculate profit  
16. Track tax  
17. Keep records  
18. Prepare information for an accountant or HMRC  
19. Manage subcontractors  
20. Deal with CIS  
21. Deal with VAT  
22. Keep everything secure

For a small business owner, these activities can become fragmented across:

* Paper  
* Email  
* Spreadsheets  
* Word processors  
* Banking applications  
* Accounting software  
* Payment providers  
* Messaging applications  
* Calendar applications

QuotetoTax should bring as much of this workflow together as reasonably possible.

---

# **3\. Product Promise**

The product promise is:

> **Manage the work. Manage the money. Keep the paperwork under control.**

QuotetoTax should help the user understand:

* What work they have quoted  
* What work has been accepted  
* What work is underway  
* What they have invoiced  
* What customers owe them  
* What they have been paid  
* What they have spent  
* What jobs are profitable  
* What tax-related amounts may need attention  
* What records exist  
* What still needs action

---

# **4\. Primary Target User**

The primary customer is a UK small business owner, particularly:

* Sole traders  
* Tradespeople  
* Contractors  
* Builders  
* Electricians  
* Plumbers  
* Plasterers  
* Joiners  
* Roofers  
* Landscapers  
* Decorators  
* Heating engineers  
* General contractors  
* Other field-service businesses

The product may eventually support other UK businesses, but the initial product experience should remain strongly aligned with trades and contractors.

---

# **5\. User Mindset**

The product should assume the user:

* Is busy  
* May not understand accounting terminology  
* Does not want complicated accounting software  
* Often works from a phone  
* May work on multiple jobs simultaneously  
* Wants to get paid quickly  
* Wants to know whether a job is profitable  
* Does not want to spend hours entering data  
* May use an accountant  
* Wants confidence that records are organised  
* Wants professional-looking customer documents  
* Needs UK-specific functionality  
* Does not want to become an accountant just to run their business

Therefore:

## **Do not design the application around accounting terminology.**

Design it around business actions.

For example:

Instead of:

> Accounts Receivable

Prefer:

> Customers Who Owe You

Instead of:

> General Ledger

Prefer:

> Financial Records

Instead of:

> Accounts Payable

Prefer:

> Bills & Money You Owe

Where technical terminology is legally or operationally necessary, explain it in plain English.

---

# **6\. Core Business Lifecycle**

The fundamental QuotetoTax workflow is:

LEAD  
  ↓  
CUSTOMER  
  ↓  
QUOTE  
  ↓  
QUOTE ACCEPTED  
  ↓  
JOB  
  ↓  
JOB COSTING  
  ↓  
WORK COMPLETED  
  ↓  
INVOICE  
  ↓  
PAYMENT  
  ↓  
FINANCIAL RECORD  
  ↓  
TAX / REPORTING

Additional workflows connect to this lifecycle:

CUSTOMER  
   ↕  
COMMUNICATION

JOB  
   ↕  
EXPENSES

JOB  
   ↕  
MATERIALS

JOB  
   ↕  
LABOUR

JOB  
   ↕  
SUBCONTRACTORS

SUBCONTRACTOR  
   ↕  
CIS

INCOME / EXPENSES  
   ↕  
TAX ENGINE

FINANCIAL DATA  
   ↕  
REPORTING

---

# **7\. Core Modules**

The product architecture should be modular.

Core modules include:

1. Dashboard  
2. Customers  
3. Quotes  
4. Jobs  
5. Job Costing  
6. Invoices  
7. Payments  
8. Expenses  
9. Suppliers  
10. Subcontractors  
11. CIS  
12. VAT  
13. Tax / Self Assessment  
14. Cash Flow  
15. Financial Reports  
16. Documents  
17. Notifications  
18. AI Assistance  
19. User Account  
20. Business Settings  
21. Subscription / Billing  
22. Administration  
23. Audit / Security  
24. Integrations

Not every module needs to be exposed to every user.

The interface should progressively reveal complexity.

---

# **8\. Dashboard**

The dashboard is the user's business control centre.

It should answer:

> "What is happening with my business right now?"

Potential dashboard information:

### **Money**

* Money received  
* Outstanding invoices  
* Overdue invoices  
* Expenses  
* Estimated profit  
* Cash position  
* Tax-related amounts

### **Work**

* Draft quotes  
* Quotes awaiting acceptance  
* Accepted quotes  
* Active jobs  
* Upcoming jobs  
* Completed jobs

### **Actions**

* Unpaid invoices  
* Quotes requiring follow-up  
* Expenses awaiting categorisation  
* Missing customer information  
* Tax deadlines  
* CIS tasks  
* VAT tasks  
* Other important alerts

The dashboard must not overwhelm the user.

Prioritise:

1. Money  
2. Work  
3. Actions requiring attention

---

# **9\. Customer Management**

Every customer should have a central record.

Customer information can include:

* Name  
* Business name  
* Address  
* Email  
* Telephone  
* Mobile  
* Customer type  
* VAT information where applicable  
* CIS-related information where applicable  
* Notes  
* Communication history  
* Quotes  
* Jobs  
* Invoices  
* Payments  
* Documents

The customer should become the central relationship record.

A user should be able to open a customer and immediately understand:

> What work have I done for this customer and what money is involved?

---

# **10\. Quotation System**

Quotations are a central feature of QuotetoTax.

A quotation should support:

* Customer  
* Quote number  
* Quote date  
* Expiry date  
* Job description  
* Line items  
* Quantity  
* Unit price  
* Labour  
* Materials  
* Optional items  
* Discounts  
* VAT  
* Total  
* Terms  
* Payment requirements  
* Deposit requirements  
* Notes  
* Attachments

The system should calculate totals deterministically.

AI must not be responsible for final financial arithmetic.

---

# **11\. Quotation Calculation Engine**

The quotation engine must be deterministic.

The system should never ask an LLM to calculate:

* VAT  
* Subtotals  
* Discounts  
* CIS deductions  
* Totals  
* Tax amounts  
* Payment balances  
* Invoice balances  
* Profit  
* Margin

AI can assist with generating text.

The calculation engine must perform the mathematics.

General calculation principle:

Line Quantity × Unit Price  
\=  
Line Net Amount

Then:

Sum of Line Net Amounts  
\=  
Net Subtotal

Then applicable discounts:

Net Subtotal \- Discounts  
\=  
Taxable Net Amount

Then applicable VAT:

Taxable Net Amount × Applicable VAT Rate  
\=  
VAT Amount

Then:

Taxable Net Amount \+ VAT Amount  
\=  
Gross Total

All monetary calculations should use decimal-safe currency arithmetic.

Never use floating-point arithmetic for financial values where avoidable.

Store monetary values as integer minor units where practical:

£10.50  
\=  
1050 pence

This avoids many floating-point precision problems.

---

# **12\. Quote Status Lifecycle**

Quotes should have explicit states.

Example:

DRAFT  
↓  
SENT  
↓  
VIEWED  
↓  
ACCEPTED

Alternative paths:

SENT  
↓  
DECLINED

or:

SENT  
↓  
EXPIRED

or:

SENT  
↓  
CANCELLED

Status changes should be recorded.

Important events should create audit records.

---

# **13\. Quote Acceptance**

Where technically supported, customers should be able to accept quotations electronically.

Acceptance should record:

* Date/time  
* Quote version  
* Customer identity information available at acceptance  
* Acceptance event  
* Relevant IP/device information where legally appropriate  
* Terms presented  
* Version of the quotation accepted

The accepted quote should become immutable as a historical version.

If changes are required after acceptance, the system should create a new version rather than silently changing the historical accepted quote.

---

# **14\. Job Management**

An accepted quote may become a job.

A job should contain:

* Job number  
* Customer  
* Site address  
* Description  
* Start date  
* Expected completion date  
* Status  
* Assigned people  
* Quote  
* Invoice(s)  
* Expenses  
* Materials  
* Labour  
* Subcontractors  
* Notes  
* Documents  
* Profitability information

Possible statuses:

PLANNED  
SCHEDULED  
IN\_PROGRESS  
ON\_HOLD  
COMPLETED  
CANCELLED

---

# **15\. Job Costing**

Job costing is a major differentiating capability.

The system should help the user understand:

> "What did this job actually cost me?"

Possible costs:

* Labour  
* Materials  
* Supplier purchases  
* Subcontractors  
* Equipment  
* Travel  
* Other allowable business expenses  
* Overheads where the user chooses to allocate them

Basic calculation:

Job Revenue  
\-  
Job Costs  
\=  
Gross Job Profit

And:

Gross Job Profit ÷ Job Revenue × 100  
\=  
Gross Job Margin %

The system should clearly distinguish:

* Estimated costs  
* Actual costs

and:

* Estimated profit  
* Actual profit

---

# **16\. Invoicing**

Invoices should be generated from verified business data.

An invoice should contain all required information applicable to the user's circumstances.

The system should support:

* Invoice number  
* Invoice date  
* Due date  
* Customer  
* Business details  
* Line items  
* Net amount  
* VAT where applicable  
* Total  
* Payment instructions  
* Payment status  
* Terms  
* Relevant tax wording  
* CIS information where applicable

Invoices should have a permanent historical record.

---

# **17\. Invoice Status**

Example lifecycle:

DRAFT  
↓  
ISSUED  
↓  
VIEWED  
↓  
PARTIALLY\_PAID  
↓  
PAID

Alternative:

ISSUED  
↓  
OVERDUE  
↓  
REMINDER  
↓  
FINAL\_NOTICE

A paid invoice should never simply disappear or be rewritten.

Historical financial records need traceability.

---

# **18\. Payments**

Payment records should be separate financial events.

A payment should contain:

* Amount  
* Date  
* Payment method  
* Customer  
* Invoice  
* Reference  
* Status  
* External payment reference where applicable

Support for partial payments should be considered fundamental.

Example:

Invoice: £2,000

Payment 1: £500  
Payment 2: £1,000

Outstanding: £500

The balance should be calculated by the financial engine.

---

# **19\. Payment Integrations**

Where payment providers are integrated:

Invoice  
↓  
Payment Link  
↓  
Customer Payment  
↓  
Payment Provider  
↓  
Webhook  
↓  
Verified Payment Event  
↓  
QuotetoTax  
↓  
Invoice Balance Updated

Do not trust a browser redirect as proof that payment has occurred.

Payment confirmation should come from a verified provider event/webhook.

Webhook processing must be:

* Authenticated  
* Idempotent  
* Logged  
* Retry-safe  
* Resistant to replay  
* Independently verifiable

---

# **20\. Expenses**

Expenses should support:

* Date  
* Supplier  
* Amount  
* VAT  
* Category  
* Description  
* Receipt  
* Payment method  
* Job allocation  
* Business/private allocation where appropriate  
* Notes

Receipts should be treated as supporting records.

Users should be encouraged to retain original supporting documentation where required.

HMRC's current MTD guidance explicitly states that users still need to retain original records or supporting documents such as bank statements and invoices.

---

# **21\. Expense Categorisation**

Expense categories should be configurable and version-controlled.

Do not hard-code tax treatment into the user interface.

Instead:

Expense Category  
        ↓  
Tax Treatment Rule  
        ↓  
Tax Year  
        ↓  
User Circumstances  
        ↓  
Applicable Treatment

This prevents a future tax-rule change from requiring a fundamental application rewrite.

---

# **22\. Suppliers**

Supplier records should include:

* Name  
* Address  
* Contact information  
* VAT number where applicable  
* Supplier reference  
* Purchase history  
* Bills  
* Payments  
* Documents  
* Notes

Suppliers may also be associated with jobs.

---

# **23\. Subcontractors**

QuotetoTax should treat subcontractors differently from ordinary suppliers where CIS applies.

A subcontractor profile may include:

* Name  
* Business name  
* UTR  
* National Insurance information where appropriate  
* Verification status  
* CIS tax status  
* Materials  
* Labour  
* Payment history  
* CIS deductions  
* Statements

The application must not assume every subcontractor is subject to the same deduction.

CIS treatment must be driven by verified status and current HMRC rules.

HMRC's current CIS guidance confirms that contractor payments may require deductions according to the subcontractor's HMRC tax status.

---

# **24\. CIS Engine**

CIS calculations must be deterministic.

The CIS engine should never rely on AI.

The engine should consider:

* Subcontractor status  
* Applicable deduction rate  
* Labour  
* Materials  
* Qualifying deductions  
* VAT  
* Other permitted deductions  
* Payment amount  
* CIS deduction  
* Net payment

The engine must maintain a clear calculation breakdown.

Example:

Gross payment  
\- allowable materials  
\- qualifying deductions  
\= CIS taxable amount

CIS taxable amount  
× applicable CIS rate  
\= CIS deduction

Gross payment  
\- CIS deduction  
\= amount payable

The exact tax treatment must come from the current rules engine.

HMRC guidance specifies, for example, that certain material and other qualifying costs are removed before the CIS percentage is applied.

---

# **25\. CIS Statements**

Where applicable, the system should produce payment and deduction statements.

The system should track:

* Statement period  
* Payment  
* Materials  
* CIS deduction  
* Net amount  
* Subcontractor  
* Date issued

HMRC currently states that where deductions are made, contractors normally need to provide a payment and deduction statement within 14 days of the end of the relevant tax month.

This deadline should therefore be represented as a configurable compliance rule rather than buried in application code.

---

# **26\. VAT**

VAT functionality should support applicable UK VAT scenarios.

Potential states include:

* Not VAT registered  
* VAT registered  
* VAT registration pending  
* VAT scheme configuration  
* VAT rates  
* Zero-rated  
* Exempt  
* Standard-rated  
* Reduced-rated  
* Reverse charge where applicable

VAT treatment must be determined by rules and configuration.

Never let AI decide VAT treatment without deterministic validation.

---

# **27\. Construction Industry VAT Reverse Charge**

Because QuotetoTax is designed for trades and contractors, construction reverse charge capability is important.

The software must not apply the reverse charge simply because a business is involved in construction.

The relevant conditions need to be checked.

HMRC states that the domestic reverse charge can apply where specified construction services are supplied between relevant VAT-registered businesses and the payment falls within CIS, subject to the relevant conditions and exclusions.

The software should therefore have a rules-based decision process.

Example:

Is supplier VAT registered?  
        ↓  
Is customer VAT registered?  
        ↓  
Is service within scope?  
        ↓  
Is payment within CIS?  
        ↓  
Is customer an end user/intermediary exclusion?  
        ↓  
Apply appropriate VAT treatment

The system should explain why a treatment has been selected.

---

# **28\. Tax Engine**

Tax functionality must be separated from ordinary application logic.

Architecture:

APPLICATION  
     ↓  
FINANCIAL DATA  
     ↓  
TAX RULE ENGINE  
     ↓  
TAX YEAR  
     ↓  
CALCULATION  
     ↓  
RESULT  
     ↓  
EXPLANATION

Never embed tax rates throughout React components, API routes or random utility functions.

---

# **29\. Tax-Year Versioning**

Every tax-sensitive calculation should have a tax-year context.

Example:

2025/26  
2026/27  
2027/28

Rules should be versioned.

A historical transaction must continue to use the rules appropriate to its relevant period where required.

Changing a current tax rule must not rewrite historical transactions.

---

# **30\. Historical Financial Integrity**

This is a fundamental QuotetoTax principle.

## **Never rewrite history.**

If HMRC changes a tax rule:

OLD TRANSACTION  
        ↓  
RETAINS ORIGINAL HISTORICAL RECORD

The system should not:

* Delete historical transactions  
* Recalculate old invoices using new rates without reason  
* Revoke old quotes  
* Destroy old tax records  
* Delete user financial history  
* Make previous documents disappear

If a correction is required, create a correction or adjustment record.

Historical records should remain auditable.

---

# **31\. Making Tax Digital**

QuotetoTax should be architected with Making Tax Digital compatibility in mind.

Current HMRC guidance states that MTD for Income Tax is being introduced in stages, with qualifying income thresholds determining when users are brought into the service.

HMRC currently requires compatible software to create and store digital records and, for applicable users, send quarterly updates and support the relevant tax return process.

Therefore the architecture should support:

* Digital records  
* Tax-year data  
* Accounting periods  
* Quarterly update preparation  
* HMRC authorisation  
* HMRC API integration  
* Error handling  
* Corrections  
* Submission records  
* Submission timestamps  
* HMRC response references  
* Audit history

Do not claim QuotetoTax is MTD-compatible or HMRC-recognised unless the required technical and HMRC recognition requirements have actually been completed.

---

# **32\. HMRC Integration Architecture**

Potential architecture:

QuotetoTax  
     ↓  
HMRC Integration Service  
     ↓  
Authentication  
     ↓  
HMRC API  
     ↓  
Response  
     ↓  
Integration Log  
     ↓  
User-visible Status

Never put HMRC integration logic directly inside UI components.

Use a dedicated service layer.

---

# **33\. HMRC Authentication**

HMRC authorisation must be handled securely.

The system should:

* Never store unnecessary credentials  
* Encrypt sensitive tokens  
* Rotate credentials where applicable  
* Support token expiry  
* Support re-authorisation  
* Log authorisation events  
* Provide clear connection status  
* Handle revoked authorisation

Current HMRC guidance requires compatible software to be authorised before it is used for MTD digital records and updates.

---

# **34\. Self Assessment**

Where supported, QuotetoTax may assist users with Self Assessment preparation/submission.

The application should distinguish:

Financial Records

from:

Tax Return

The software should not imply that producing a calculation automatically constitutes professional tax advice.

HMRC currently provides mechanisms for submitting Self Assessment through compatible commercial software, including separate processes depending on the service being used.

---

# **35\. Cash Flow**

Cash flow should be practical rather than overly accounting-oriented.

Users should be able to see:

### **Money coming in**

* Paid invoices  
* Expected payments  
* Other recorded income

### **Money going out**

* Expenses  
* Supplier payments  
* Subcontractor payments  
* Other business costs

### **Expected position**

Where sufficient information exists:

Expected Money In  
\-  
Expected Money Out  
\=  
Projected Cash Position

The interface must clearly label forecasts as forecasts.

Never present estimates as actual bank balances.

---

# **36\. Profitability**

The application should distinguish between:

* Revenue  
* Expenses  
* Gross profit  
* Net profit  
* Estimated profit  
* Actual profit  
* Tax estimates

Do not confuse:

Cash received

with:

Profit

A business can receive cash without that amount representing profit.

---

# **37\. AI Features**

AI should be an assistant, not the financial authority.

Good uses for AI:

* Writing quote descriptions  
* Improving customer-facing wording  
* Explaining financial terminology  
* Creating professional email drafts  
* Summarising jobs  
* Summarising financial activity  
* Finding anomalies for review  
* Suggesting expense categories  
* Extracting information from receipts  
* Helping users understand reports  
* Answering product questions

Bad uses:

* Final VAT calculation  
* Final CIS calculation  
* Final tax calculation  
* Final invoice arithmetic  
* Deciding legal compliance  
* Inventing financial records  
* Altering historical transactions  
* Making unsupported HMRC claims

---

# **38\. AI Safety Rule**

The fundamental AI principle:

> **AI may suggest. Deterministic software must decide.**

For example:

AI:  
"This expense appears to be vehicle fuel."

System:  
"Confirm category."

Rules engine:  
"Apply configured tax treatment."

Financial engine:  
"Calculate the amount."

Audit system:  
"Record what happened."

---

# **39\. AI Generated Content**

Whenever AI creates customer-facing content:

* User should be able to review it  
* User should be able to edit it  
* AI should not automatically send legally significant documents without appropriate user control  
* AI-generated facts should not be presented as verified facts unless verified  
* Financial figures should come from the application's database

---

# **40\. Documents**

QuotetoTax should generate professional documents including:

* Quotations  
* Invoices  
* Payment receipts  
* Statements  
* CIS statements  
* Reports  
* Tax summaries  
* Job summaries  
* Customer communications

Generated documents should have:

* Version  
* Date/time  
* Document number  
* Business information  
* Relevant customer information  
* Financial values  
* Appropriate terms  
* Audit linkage

---

# **41\. Email Workflows**

Core email workflows include:

### **Quote**

"Here is your quotation"

### **Quote acceptance**

"Quotation accepted"

### **Work commencement**

"Works will start on the agreed date"

### **Invoice**

"Here is your invoice"

### **Reminder**

"Unpaid invoice reminder"

### **Final notice**

"Final notice regarding unpaid invoice"

Emails should be:

* Professional  
* Human  
* Clear  
* Concise  
* UK English  
* Non-threatening  
* Configurable

The user should control sending where appropriate.

---

# **42\. Customer Communication**

Communication should be attached to the relevant business record wherever possible.

For example:

Customer  
  ↓  
Quote  
  ↓  
Email  
  ↓  
Acceptance  
  ↓  
Job  
  ↓  
Invoice  
  ↓  
Payment

This creates a useful historical timeline.

---

# **43\. Notifications**

Notifications may include:

* Quote accepted  
* Quote expiring  
* Invoice due  
* Invoice overdue  
* Payment received  
* Job starting  
* Job approaching completion  
* Expense requiring review  
* CIS deadline  
* VAT deadline  
* Tax deadline  
* Integration failure

Notifications should be meaningful.

Avoid notification overload.

---

# **44\. User Roles**

The architecture should support role-based access.

Potential roles:

* Business Owner  
* Administrator  
* Employee  
* Accountant  
* Read-only user

Permissions should be explicit.

Never rely solely on hiding a UI button for security.

The backend must enforce permissions.

---

# **45\. Multi-Tenant Architecture**

Each business should operate within an isolated tenant/business account.

Conceptually:

USER  
 ↓  
BUSINESS  
 ↓  
BUSINESS DATA

Every sensitive database query must enforce tenant ownership.

Never rely solely on frontend filtering.

---

# **46\. Database Security**

Database security must enforce:

* Tenant isolation  
* User ownership  
* Role permissions  
* Row-level security where appropriate  
* Secure API access  
* Least privilege  
* Audit logging

A malicious user must never be able to change an ID in a request and retrieve another business's data.

---

# **47\. Authentication**

Authentication should support:

* Secure registration  
* Email verification - required for hosted deployments: sign-up stays blocked until an SMTP or Resend transport is configured. Installer-managed desktop installs (`QTT_INSTALLER=1`) have no mail server, so their first account is created already verified and signed in, then mandatory MFA enrolment follows; local recovery is `launcher/main.mjs reset-password`  
* Secure login  
* Password reset  
* Session management  
* Logout  
* Account recovery  
* **Mandatory MFA** — TOTP enrolment is required for every account (Google/email sign-in both land on the second-factor challenge); FIDO2/passkeys (platform + roaming hardware keys) are an additional primary credential whose user-verified assertion satisfies MFA; single-use backup codes and an operator-run reset (`npm run auth:reset-mfa`, audited) cover recovery. There is no self-service disable and no production bypass path for any client. Local development only: `DEV_MFA_BYPASS=1` on `next dev` skips the factor (hard-off unless `NODE_ENV=development`; never set in production, and the E2E server blanks it to keep tests on the real flow)  
* OAuth where supported

Account creation must not be considered complete until required business/account records have been correctly created.

---

# **48\. Account Setup**

Onboarding should establish:

User  
↓  
Business  
↓  
Business Details  
↓  
Tax Configuration  
↓  
VAT Configuration  
↓  
Invoice Configuration  
↓  
Payment Configuration  
↓  
Ready to Use

The application should validate the setup.

Do not allow incomplete configuration to silently produce invalid financial documents.

---

# **49\. Business Settings**

Business configuration may include:

* Business name  
* Trading name  
* Address  
* Contact details  
* Logo  
* Company number  
* UTR  
* VAT number  
* VAT status  
* CIS status  
* Payment details  
* Invoice numbering  
* Quote numbering  
* Default terms  
* Bank details  
* Email settings

Sensitive information should be appropriately protected.

---

# **50\. Audit Trail**

Financial systems need an audit trail.

Important events should include:

* Record created  
* Record edited  
* Record deleted where deletion is permitted  
* Status changed  
* Quote accepted  
* Invoice issued  
* Invoice amended  
* Payment recorded  
* Payment reversed  
* Tax calculation performed  
* HMRC submission attempted  
* HMRC submission accepted/rejected  
* User permission changed  
* Account configuration changed

Audit entries should include:

* Who  
* What  
* When  
* Record  
* Previous value where appropriate  
* New value where appropriate  
* Source  
* Request/event reference where useful

---

# **51\. Deletion Philosophy**

Financial records should not be casually hard-deleted.

Where a record must be corrected:

Prefer:

Correction  
Adjustment  
Credit Note  
Reversal  
Replacement Version

rather than destroying the historical record.

Deletion policies should distinguish between:

* Draft content  
* Personal information  
* Financial records  
* Legal records  
* Audit records  
* System logs

---

# **52\. Data Retention**

Retention must be configurable based on:

* Legal requirements  
* Accounting requirements  
* Tax requirements  
* Privacy requirements  
* Contractual requirements  
* User account lifecycle

Do not invent a universal retention period.

Retention requirements must be reviewed periodically.

---

# **53\. Privacy**

QuotetoTax handles potentially sensitive business and financial information.

The product should follow UK data protection requirements.

Principles should include:

* Lawfulness  
* Fairness  
* Transparency  
* Purpose limitation  
* Data minimisation  
* Accuracy  
* Storage limitation  
* Integrity  
* Confidentiality  
* Accountability

The privacy policy must accurately describe actual system behaviour.

Never claim security or privacy functionality that the application does not actually implement.

---

# **54\. Security Principles**

Security should follow:

Secure by Design

and:

Least Privilege

and:

Defence in Depth

Security areas include:

* Authentication  
* Authorisation  
* Database isolation  
* Encryption  
* Secrets management  
* API security  
* Input validation  
* Output encoding  
* CSRF protection where relevant  
* Rate limiting  
* Abuse prevention  
* Secure headers  
* Dependency security  
* Logging  
* Monitoring  
* Backups  
* Recovery  
* Incident response

---

# **55\. OWASP**

Security testing should use recognised application security principles, including the OWASP Top 10 and relevant OWASP guidance.

AI agents should not merely search for obvious vulnerabilities.

Testing should include:

* Broken access control  
* Authentication failures  
* Injection  
* Security misconfiguration  
* Sensitive data exposure  
* Vulnerable dependencies  
* Business logic abuse  
* File upload abuse  
* API abuse  
* Session attacks  
* Privilege escalation  
* Multi-tenant data leakage

---

# **56\. Testing Philosophy**

QuotetoTax should be tested as a real business application rather than simply as a collection of components.

Testing layers:

Unit Tests  
↓  
Integration Tests  
↓  
API Tests  
↓  
Database Tests  
↓  
Security Tests  
↓  
E2E Tests  
↓  
Business Workflow Tests  
↓  
Production Smoke Tests

---

# **57\. Financial Testing**

Financial calculations require dedicated test suites.

Test:

* £0  
* £0.01  
* £0.99  
* £1.00  
* £10.50  
* £999.99  
* £1,000  
* Large values  
* Discounts  
* VAT  
* Reverse charge  
* CIS  
* Partial payments  
* Refunds  
* Credit notes  
* Rounding  
* Multiple line items  
* Negative adjustments where legitimately supported

Every known financial bug should become a permanent regression test.

---

# **58\. Contrarian Testing**

The application should deliberately be tested as though the user is trying to break it.

Examples:

* Change customer ID  
* Change invoice ID  
* Submit an old form twice  
* Replay a webhook  
* Pay the same invoice twice  
* Submit a negative quantity  
* Enter enormous values  
* Enter malformed VAT numbers  
* Manipulate browser requests  
* Access another tenant's record  
* Skip onboarding  
* Expire a session halfway through a transaction  
* Submit duplicate forms  
* Change prices after acceptance  
* Alter an accepted quote  
* Attempt to delete a paid invoice

The system should fail safely.

---

# **59\. Idempotency**

Financial events must be idempotent where appropriate.

For example:

Payment webhook received  
↓  
Payment recorded

If the same webhook arrives again:

Existing event recognised  
↓  
Do not create second payment

This is particularly important for:

* Payments  
* Webhooks  
* HMRC submissions  
* Email events  
* Background jobs

---

# **60\. Error Handling**

Errors should be:

* Clear  
* Human-readable  
* Actionable  
* Logged  
* Safe

Never show:

* Database credentials  
* Stack traces  
* API secrets  
* Internal architecture  
* Sensitive identifiers unnecessarily

Example:

Bad:

> Error 500: Prisma transaction failed at /api/invoice/route.ts

Better:

> We couldn't issue the invoice just yet. Nothing has been charged. Please try again.

The technical error should still be logged internally.

---

# **61\. Background Jobs**

Potential background processes include:

* Email sending  
* Payment reconciliation  
* Reminder processing  
* Document generation  
* Tax calculations  
* HMRC communication  
* Notifications  
* Scheduled reports  
* Data processing

Background jobs must be:

* Retry-safe  
* Idempotent  
* Observable  
* Logged  
* Failure-aware

---

# **62\. File Uploads**

Uploads may include:

* Receipts  
* Invoices  
* Documents  
* Images  
* PDFs

Security requirements:

* Validate MIME type  
* Validate file extension  
* Limit file size  
* Scan where appropriate  
* Store securely  
* Prevent executable uploads  
* Prevent path traversal  
* Enforce ownership  
* Use signed URLs where appropriate  
* Never expose private files publicly

---

# **63\. Search**

Search should work across:

* Customers  
* Quotes  
* Jobs  
* Invoices  
* Payments  
* Expenses  
* Suppliers  
* Subcontractors

Search results must remain tenant-isolated.

---

# **64\. Reporting**

Reports should include, where supported:

* Revenue  
* Expenses  
* Profit  
* Cash flow  
* Outstanding invoices  
* Customer balances  
* Job profitability  
* VAT  
* CIS  
* Tax summaries

Reports must clearly distinguish:

Actual  
Estimated  
Forecast  
Outstanding  
Paid

---

# **65\. Accounting Accuracy Principle**

The application should never hide uncertainty.

If the system does not have enough information to determine a financial result:

> Ask for the missing information.

Do not guess.

This is particularly important for:

* VAT  
* CIS  
* Tax  
* Expense treatment  
* Reverse charge  
* Customer status  
* Subcontractor status

---

# **66\. Rules Engine**

Tax-sensitive business rules should use a dedicated rules engine.

Concept:

RULE  
├── Jurisdiction  
├── Tax Year  
├── Effective From  
├── Effective To  
├── Conditions  
├── Calculation  
├── Explanation  
└── Source Reference

Example:

Rule:  
Construction VAT Reverse Charge

Jurisdiction:  
United Kingdom

Effective:  
Configured date range

Conditions:  
Configured HMRC conditions

Calculation:  
Configured VAT treatment

Source:  
HMRC guidance reference

The rule should be replaceable without rewriting the application.

---

# **67\. Rule Change Philosophy**

When government rules change:

Do not:

Rewrite application  
↓  
Hope nothing breaks

Instead:

Research change  
↓  
Create new rule version  
↓  
Write tests  
↓  
Test old transactions  
↓  
Test new transactions  
↓  
Deploy  
↓  
Monitor

Historical transactions must remain protected.

---

# **68\. Version Everything Important**

Version:

* Quotes  
* Financial documents  
* Tax rules  
* VAT rules  
* CIS rules  
* Business configuration where relevant  
* Customer-facing terms  
* AI prompts where appropriate  
* API integrations  
* Database migrations

Versioning creates traceability.

---

# **69\. AI Agent Development Rules**

Any AI coding agent working on QuotetoTax must follow these rules.

### **Rule 1**

Do not assume existing functionality.

Inspect the codebase first.

### **Rule 2**

Do not rewrite large sections unnecessarily.

### **Rule 3**

Do not remove functionality without explicit instruction.

### **Rule 4**

Do not alter financial calculations without tests.

### **Rule 5**

Do not modify tax logic without checking current authoritative sources.

### **Rule 6**

Do not introduce duplicated business logic.

### **Rule 7**

Do not place financial calculations in UI components.

### **Rule 8**

Do not expose secrets.

### **Rule 9**

Do not bypass authentication to make tests pass.

### **Rule 10**

Do not weaken security controls.

---

# **70\. AI Agent Workflow**

Before changing code:

1\. Inspect repository  
2\. Understand architecture  
3\. Identify dependencies  
4\. Identify existing tests  
5\. Identify affected modules  
6\. Identify database impact  
7\. Identify security impact  
8\. Identify financial impact  
9\. Identify compliance impact  
10\. Create implementation plan

Then:

Implement  
↓  
Run tests  
↓  
Run affected workflow tests  
↓  
Run security checks  
↓  
Inspect errors  
↓  
Fix  
↓  
Retest

---

# **71\. Never Fix Symptoms Only**

If a bug appears:

UI problem

do not automatically patch the UI.

Trace:

UI  
↓  
API  
↓  
Business Logic  
↓  
Database  
↓  
Rules Engine

Find the source.

---

# **72\. Single Source of Truth**

Each piece of information should have one authoritative source.

Examples:

Customer:

Customer Record

Invoice balance:

Financial / Payment Engine

VAT calculation:

Tax Rules Engine

CIS calculation:

CIS Rules Engine

User permissions:

Authorisation System

Never maintain competing copies of the same business truth.

---

# **73\. UX Philosophy**

The interface should feel:

> "I know what to do next."

Not:

> "Where am I supposed to click?"

Important actions should be obvious.

Use plain English.

Avoid unnecessary accounting jargon.

Avoid excessive configuration.

---

# **74\. Mobile-First Thinking**

Tradespeople may be:

* On site  
* In a van  
* Outside  
* Wearing gloves  
* Using one hand  
* Working from a phone

Therefore:

* Large touch targets  
* Clear buttons  
* Minimal typing  
* Fast loading  
* Simple navigation  
* Camera-friendly receipt capture  
* Mobile document viewing  
* Mobile payment actions

should be considered core product requirements.

---

# **75\. Professional Output**

Although the application should be simple to use, its output must look professional.

Customers should receive documents that communicate:

> "This is a properly run business."

Documents should be:

* Clean  
* Consistent  
* Easy to read  
* Branded  
* Professional  
* Accurate

---

# **76\. Subscription and Billing**

If QuotetoTax uses subscription billing, subscription state should be managed independently from financial records.

Possible states:

TRIAL  
ACTIVE  
PAST\_DUE  
CANCELLED  
EXPIRED

Subscription failure should not automatically destroy financial records.

The user should have appropriate access to historical records subject to the product's contractual and retention policies.

---

# **77\. Stripe / Payment Architecture**

If Stripe is used:

QuotetoTax  
↓  
Stripe Checkout / Billing  
↓  
Stripe  
↓  
Webhook  
↓  
Webhook Verification  
↓  
Subscription State

Never trust:

"success=true"

from the browser alone.

Stripe webhook events should be verified and recorded.

## **77.1 Enabler payment model (invoice payments)**

QuotetoTax does **not** process invoice money and does not take a cut. The
business chooses how it gets paid:

1. **Bank transfer** — the default. Bank details plus a reference
   (`<prefix>/<invoice number>`) appear on the invoice PDF, the public page and
   the email, and drive automatic import matching.
2. **Card (optional)** — a connected, charges-enabled Stripe account can take
   the outstanding balance through Stripe Checkout from the public invoice page.
3. **Bring-your-own payment link** — any payment-page URL the business already
   uses (Stripe Payment Link, PayPal, Square, …) is shown as a button.

Every invoice email and reminder carries a QR code pointing at the stable
public page `/s/<token>#pay` — never at a short-lived Checkout URL. The amount
is always derived server-side from the invoice; a redirect with `?paid=1` is
cosmetic and the verified webhook remains the proof of payment. The public page
offers card only (no Direct Debit mandates to unauthenticated payers); open
banking and live bank feeds are deliberately out of scope for this version.

---

# **78\. Data Backup**

The system should have:

* Automated backups  
* Backup monitoring  
* Recovery procedures  
* Restore testing  
* Appropriate retention  
* Disaster recovery procedures

A backup that has never been restored successfully should not be considered fully proven.

---

# **79\. Observability**

Production monitoring should cover:

* Application errors  
* API failures  
* Database failures  
* Authentication failures  
* Payment failures  
* Webhook failures  
* HMRC integration failures  
* Background job failures  
* Performance  
* Availability  
* Security events

Critical failures should generate appropriate alerts.

---

# **80\. Production Deployment**

Before production:

### **Application**

* Production environment configured  
* Environment variables verified  
* Secrets secured  
* Error handling verified  
* Logging enabled

### **Database**

* Migrations tested  
* Backups active  
* RLS/security verified  
* Indexes reviewed

### **Authentication**

* Signup tested  
* Login tested  
* Logout tested  
* Password reset tested  
* Email verification tested  
* Account creation tested

### **Payments**

* Test webhooks  
* Production webhook  
* Idempotency  
* Subscription state

### **Financials**

* Quote calculations  
* Invoice calculations  
* VAT  
* CIS  
* Payments  
* Credit notes  
* Refunds  
* Rounding

### **Security**

* Dependency scan  
* Authentication tests  
* Authorisation tests  
* Tenant isolation  
* Injection tests  
* File upload tests  
* Rate limiting

---

# **81\. Production Readiness Rule**

The application is not production-ready simply because:

npm build

passes.

Production readiness means:

Build  
\+  
Tests  
\+  
Security  
\+  
Financial accuracy  
\+  
Data integrity  
\+  
Authentication  
\+  
Authorisation  
\+  
Monitoring  
\+  
Backup  
\+  
Recovery  
\+  
Operational procedures

---

# **82\. Legal / Compliance Position**

QuotetoTax should be positioned as business-management and financial-record software.

Avoid claims such as:

> "QuotetoTax guarantees your tax return is correct."

Prefer:

> "QuotetoTax helps you organise your business records and calculate financial information using configured rules."

The application should clearly explain where users may need professional advice.

---

# **83\. Compliance Documentation**

The product documentation should maintain:

* Privacy Policy  
* Terms & Conditions  
* DPA  
* Cookie / Storage & Access Technology Policy  
* Data retention policy  
* Security policy  
* Incident response procedure  
* Subprocessor register  
* AI usage policy where appropriate  
* Data breach procedure  
* Business continuity plan

Documents must reflect actual product behaviour.

---

# **84\. Customer Support**

Support should be built around practical questions.

Examples:

> How do I send a quote?

> How do I mark an invoice as paid?

> How do I add a subcontractor?

> Why has CIS been deducted?

> Why is VAT showing on this invoice?

> How do I correct an invoice?

> How do I add an expense?

> How do I connect HMRC?

> What happens if I change my tax details?

The support system should explain rather than overwhelm.

---

# **85\. Product Language**

Preferred language:

* Quote  
* Customer  
* Job  
* Invoice  
* Payment  
* Expense  
* Supplier  
* Subcontractor  
* Tax  
* Cash flow  
* Profit  
* Money owed  
* Money received  
* Money spent

Avoid unnecessarily technical accounting terminology.

---

# **86\. Brand Personality**

QuotetoTax should sound:

* Human  
* Straight-talking  
* Helpful  
* Professional  
* UK-focused  
* Practical  
* Reassuring

It should not sound:

* Corporate  
* Overly technical  
* Like an accountant's textbook  
* Like generic AI marketing  
* Over-hyped  
* Patronising

Avoid phrases such as:

* "Revolutionise your business"  
* "Game-changing"  
* "Transform your workflow"  
* "Unlock unprecedented growth"  
* "Dive into"  
* "Harness the power of..."

Prefer:

> "Get the paperwork under control."

> "Know what you've quoted, invoiced and been paid."

> "Spend less time chasing paperwork."

---

# **87\. Core Product Message**

The simplest explanation of QuotetoTax is:

> **QuotetoTax helps UK trades and small businesses manage the journey from quote to payment, while keeping the financial records organised along the way.**

---

# **88\. The Product Story**

The user should be able to understand the product in one sentence:

> **You do the work. QuotetoTax helps manage everything that comes with it.**

The product story:

You quote the job.  
        ↓  
The customer accepts.  
        ↓  
You do the work.  
        ↓  
You track the costs.  
        ↓  
You invoice the customer.  
        ↓  
You get paid.  
        ↓  
QuotetoTax keeps the financial trail organised.

---

# **89\. The "Why" Behind QuotetoTax**

The deeper product idea is not:

> "Another accounting application."

It is:

> "A business operating system designed around how small trades businesses actually work."

The software should connect:

WORK  
\+  
CUSTOMERS  
\+  
MONEY  
\+  
RECORDS  
\+  
TAX

into one continuous business record.

---

# **90\. Competitive Differentiation**

Potential differentiation should come from:

### **1\. Trades-first design**

The product understands jobs, materials, labour and subcontractors.

### **2\. Quote-to-cash workflow**

The product follows the entire customer journey.

### **3\. Job profitability**

The user can understand whether work actually makes money.

### **4\. UK-centric functionality**

The product is designed around UK business requirements.

### **5\. Tax-aware architecture**

Tax-sensitive functionality is designed around versioned rules.

### **6\. Simplicity**

The user should not need accounting expertise to operate the application.

### **7\. AI assistance**

AI helps with administration without being trusted with the financial authority.

---

# **91\. Things QuotetoTax Must Never Do**

The application must never:

* Invent financial figures  
* Invent HMRC rules  
* Invent tax rates  
* Guess tax treatment  
* Silently change historical financial records  
* Allow cross-tenant data access  
* Trust unverified payment redirects  
* Trust unverified webhooks  
* Store secrets in frontend code  
* Put financial calculations exclusively inside AI prompts  
* Delete historical records simply because a rule changed  
* Claim HMRC approval without actual approval  
* Claim MTD compatibility without meeting the relevant requirements  
* Present AI-generated advice as professional tax advice  
* Hide important calculation assumptions  
* Make irreversible financial changes without appropriate controls

---

# **92\. Golden Architecture Principle**

The entire application should follow this hierarchy:

USER  
 ↓  
UI  
 ↓  
APPLICATION SERVICES  
 ↓  
BUSINESS LOGIC  
 ↓  
DETERMINISTIC RULES  
 ↓  
DATABASE

AI sits alongside this architecture:

                   ┌─────────────┐  
                    │     AI      │  
                    │  Assistant  │  
                    └──────┬──────┘  
                           │  
                           ↓  
USER → UI → APPLICATION → RULES → DATABASE  
                           ↑  
                           │  
                    Financial Truth

AI does not become the financial source of truth.

---

# **93\. The Golden Rule**

The most important development rule for QuotetoTax is:

> **Never sacrifice financial accuracy, data integrity or security for convenience.**

The second rule:

> **Never sacrifice user simplicity just because the underlying system is complicated.**

The complexity belongs inside the software.

Not inside the user's head.

---

# **94\. Development Priority**

When deciding what to build or fix, prioritise:

### **Priority 1 — Financial correctness**

Can the system calculate and store financial information correctly?

### **Priority 2 — Data integrity**

Can records be trusted and traced?

### **Priority 3 — Security**

Can one user access another user's data?

### **Priority 4 — Core workflow**

Can the user successfully go:

Customer  
→ Quote  
→ Job  
→ Invoice  
→ Payment

### **Priority 5 — UK compliance**

Are applicable UK rules represented correctly?

### **Priority 6 — Usability**

Can a normal tradesperson understand it?

### **Priority 7 — Automation**

Can repetitive tasks be automated safely?

### **Priority 8 — AI**

Can AI make the product easier to use without becoming a source of financial risk?

---

# **95\. Future Development Decision Framework**

Before adding a feature, ask:

### **Does it solve a real user problem?**

If no:

Do not build it.

### **Does it affect financial data?**

If yes:

Require deterministic logic and tests.

### **Does it affect tax?**

If yes:

Require authoritative rule verification and versioning.

### **Does it affect personal data?**

If yes:

Review privacy/security implications.

### **Does it affect payments?**

If yes:

Review webhook, idempotency and financial integrity.

### **Does it affect permissions?**

If yes:

Test backend authorisation and tenant isolation.

### **Does it use AI?**

If yes:

Define exactly what AI is allowed and not allowed to decide.

---

# **96\. Master Testing Workflow**

Every significant release should follow:

CODE CHANGE  
     ↓  
STATIC ANALYSIS  
     ↓  
UNIT TESTS  
     ↓  
INTEGRATION TESTS  
     ↓  
DATABASE TESTS  
     ↓  
SECURITY TESTS  
     ↓  
FINANCIAL TESTS  
     ↓  
E2E TESTS  
     ↓  
REALISTIC USER WORKFLOW  
     ↓  
REGRESSION TESTS  
     ↓  
PRODUCTION BUILD  
     ↓  
DEPLOY  
     ↓  
SMOKE TEST  
     ↓  
MONITOR

---

# **97\. Example Complete User Journey**

A representative happy path:

User creates account  
        ↓  
Creates business  
        ↓  
Adds customer  
        ↓  
Creates quote  
        ↓  
Quote calculates correctly  
        ↓  
Quote sent  
        ↓  
Customer accepts  
        ↓  
Job created  
        ↓  
Materials added  
        ↓  
Expenses recorded  
        ↓  
Job completed  
        ↓  
Invoice generated  
        ↓  
Invoice sent  
        ↓  
Customer pays  
        ↓  
Payment verified  
        ↓  
Invoice marked paid  
        ↓  
Revenue updated  
        ↓  
Job profitability updated  
        ↓  
Financial records updated  
        ↓  
Relevant tax records updated  
        ↓  
Dashboard reflects new position

This journey should always remain a primary E2E regression test.

---

# **98\. Master Product Definition**

If an AI agent asks:

> "What is QuotetoTax?"

The answer should be:

> QuotetoTax is a UK-focused business management platform for tradespeople, contractors and small businesses. It connects customers, quotations, jobs, job costing, invoicing, payments, expenses, subcontractors, CIS, VAT, cash flow and tax-related record keeping into one connected workflow. Its purpose is to reduce administrative work while giving business owners a clearer view of their work and money. Financial calculations and tax-sensitive decisions must be handled by deterministic, versioned rules rather than AI.

---

# **99\. Master Development Instruction**

Any developer or AI coding agent working on QuotetoTax should treat this document as the product's architectural and behavioural baseline.

Before implementing a feature:

1. Understand the existing architecture.  
2. Read this blueprint.  
3. Identify affected modules.  
4. Identify financial implications.  
5. Identify security implications.  
6. Identify privacy implications.  
7. Identify tax/compliance implications.  
8. Identify database implications.  
9. Check existing functionality before creating duplicate logic.  
10. Implement the smallest safe change.  
11. Write or update tests.  
12. Run regression tests.  
13. Verify the user workflow.  
14. Never claim success without evidence.

If the requested change conflicts with this blueprint, flag the conflict before implementing it.

---

# **100\. Final Product Principle**

QuotetoTax should ultimately make a business owner feel:

> "I know what's going on."

They should be able to open the application and understand:

* What work is coming in  
* What work is underway  
* What they have quoted  
* What customers owe  
* What they've been paid  
* What they've spent  
* Which jobs are making money  
* What financial tasks need attention  
* What records they have  
* What they need to do next

The technology should be complicated behind the scenes.

The experience should not be.

## **QuotetoTax**

**You do the work.**  
**QuotetoTax helps manage everything that comes with it.**

