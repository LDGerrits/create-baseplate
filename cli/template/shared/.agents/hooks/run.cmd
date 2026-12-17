@rem The Windows twin of run: in PowerShell, a hook command such as `.agents/hooks/run guard.ts cursor`
@rem runs this file. It starts run-windows.ps1 past the execution policy, which by default lets
@rem PowerShell run no script file.
@powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0run-windows.ps1" %*
