$ErrorActionPreference = 'Stop'

$port = 3002
$projectRoot = $PSScriptRoot
$serverPath = Join-Path $projectRoot 'server.js'
$url = "http://127.0.0.1:$port/"

if (-not (Test-Path -LiteralPath $serverPath -PathType Leaf)) {
    throw "TravelX server.js was not found in $projectRoot"
}

$listenerIds = @(
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique
)

foreach ($listenerId in $listenerIds) {
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $listenerId"
    if (-not $processInfo -or
        $processInfo.Name -ine 'node.exe' -or
        $processInfo.CommandLine -notmatch '(?i)\bserver\.js\b') {
        throw "Port $port is occupied by a process that does not look like the TravelX Node server (PID $listenerId). It was left running."
    }

    Stop-Process -Id $listenerId
}

$stopDeadline = (Get-Date).AddSeconds(10)
while ((Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) -and (Get-Date) -lt $stopDeadline) {
    Start-Sleep -Milliseconds 250
}

if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    throw "Port $port is still occupied; TravelX was not started."
}

$serverProcess = Start-Process -FilePath 'node' -ArgumentList 'server.js' -WorkingDirectory $projectRoot -PassThru
$ready = $false
for ($attempt = 0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Milliseconds 500
    if ($serverProcess.HasExited) {
        throw "TravelX server exited before becoming ready. Check the server window for the error."
    }

    $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($listener) {
        if ($listener.OwningProcess -ne $serverProcess.Id) {
            throw "Port $port was claimed by a different process (PID $($listener.OwningProcess))."
        }
        $ready = $true
        break
    }
}

if (-not $ready) {
    Stop-Process -Id $serverProcess.Id -ErrorAction SilentlyContinue
    throw "TravelX did not start listening on port $port within 15 seconds."
}

Write-Host "TravelX is running. Open: $url" -ForegroundColor Green
Start-Process $url
