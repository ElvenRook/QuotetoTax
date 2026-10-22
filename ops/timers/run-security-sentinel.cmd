@echo off
rem QTT-Ops-SecuritySentinel launcher (referenced by the scheduled task of the same name)
cd /d "D:\Quotation-Master\quotation-master"
"C:\Program Files\Git\bin\bash.exe" -lc "cd /d/Quotation-Master/quotation-master && bash ops/bin/run-agent.sh ops-security-sentinel 'Run one daily security sweep now: audit events, guard escalations, dependabot PRs, npm audit. Per your procedure.'"
