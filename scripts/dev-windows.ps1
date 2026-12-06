$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path.TrimEnd("\")
$ports = @(5173, 3001)
$blocked = @()

Write-Host "`n1click development startup" -ForegroundColor Cyan
Write-Host "Project: $projectRoot"

foreach ($port in $ports) {
    $processIds = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique)

    foreach ($processId in $processIds) {
        $process = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
        if (-not $process) { continue }

        $commandLine = [string]$process.CommandLine
        $isNode = $process.Name -match "^node(\.exe)?$"
        $belongsToProject = $commandLine.IndexOf($projectRoot, [StringComparison]::OrdinalIgnoreCase) -ge 0

        if ($isNode -and $belongsToProject) {
            Write-Host "Stopping stale 1click process on port $port (PID $processId)." -ForegroundColor Yellow
            Stop-Process -Id $processId -Force
        }
        else {
            $blocked += [pscustomobject]@{
                Port = $port
                PID = $processId
                Process = $process.Name
                CommandLine = $commandLine
            }
        }
    }
}

if ($blocked.Count -gt 0) {
    Write-Host "`nA port is occupied by a process that cannot safely be identified as this project:" -ForegroundColor Red
    $blocked | Format-List
    throw "No unrelated process was stopped. Inspect the process above, then retry."
}

Start-Sleep -Seconds 1
Write-Host "`nStarting frontend and backend with pnpm..." -ForegroundColor Green
& pnpm run dev
exit $LASTEXITCODE
