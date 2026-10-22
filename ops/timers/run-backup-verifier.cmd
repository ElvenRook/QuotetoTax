@echo off
rem QTT-Ops-BackupVerifier launcher (referenced by the scheduled task of the same name)
cd /d "D:\Quotation-Master\quotation-master"
"C:\Program Files\Git\bin\bash.exe" -lc "cd /d/Quotation-Master/quotation-master && bash ops/bin/run-agent.sh ops-backup-verifier 'Run one backup verification now per your procedure.'"
