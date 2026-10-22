@echo off
rem QTT-Ops-MaintenanceSteward launcher (referenced by the scheduled task of the same name)
cd /d "D:\Quotation-Master\quotation-master"
"C:\Program Files\Git\bin\bash.exe" -lc "cd /d/Quotation-Master/quotation-master && bash ops/bin/run-agent.sh ops-maintenance-steward 'Run the weekly maintenance sweep now per your procedure.'"
