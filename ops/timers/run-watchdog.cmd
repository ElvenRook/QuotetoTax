@echo off
rem QTT-Ops-Watchdog launcher (referenced by the scheduled task of the same name)
cd /d "D:\Quotation-Master\quotation-master"
"C:\Program Files\Git\bin\bash.exe" -lc "cd /d/Quotation-Master/quotation-master && bash ops/bin/run-agent.sh ops-watchdog 'Run one watchdog cycle now: health-check, report ALERT only on failure per your procedure.'"
