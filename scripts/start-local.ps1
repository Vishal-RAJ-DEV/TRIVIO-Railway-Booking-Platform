param([string]$FrontendPath = 'frontend')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
& node (Join-Path $PSScriptRoot 'check-env.js') $FrontendPath
if ($LASTEXITCODE -ne 0) { throw 'Correct the local service configuration before starting.' }
$logs = Join-Path $root 'logs'
New-Item -Path $logs -ItemType Directory -Force | Out-Null

# Local overrides only. Preserve Elasticsearch documents across service restarts.
$previousService = $env:TRIVIO_LOCAL_SERVICE
$previousBroker = $env:KAFKA_BROKER
$previousRecreate = $env:ES_RECREATE_INDICES
$previousBooking = $env:BOOKING_SERVICE_URL
$previousPayment = $env:PAYMENT_SERVICE_URL
try {
    $env:KAFKA_BROKER = 'localhost:9093'
    $env:ES_RECREATE_INDICES = 'false'
    $env:BOOKING_SERVICE_URL = 'http://localhost:4005'
    $env:PAYMENT_SERVICE_URL = 'http://localhost:4006'
    & node (Join-Path $PSScriptRoot 'prepare-local.js')
    if ($LASTEXITCODE -ne 0) { throw 'Infrastructure is not ready. Check Docker Compose.' }
    . (Join-Path $PSScriptRoot 'local-process.ps1')
    foreach ($service in $localServices) {
        $folder = if ($service -eq 'frontend') { Join-Path $root $FrontendPath } else { Join-Path $root $service }
        if ($service -eq 'frontend' -and !(Test-Path (Join-Path $folder 'node_modules/vite/bin/vite.js'))) {
            throw "Run npm ci in $folder before starting Vite."
        }
        $entry = if ($service -eq 'frontend') { 'node_modules/vite/bin/vite.js --strictPort' } else { 'src/index.js' }
        $record = Join-Path $logs "$service.process.json"
        $running = Get-TrivioProcess $record
        if ($running) {
            Write-Output "$service already started ($($running.Id))"
            continue
        }
        $env:TRIVIO_LOCAL_SERVICE = $service
        $preload = Join-Path $PSScriptRoot 'local-output.js'
        $arguments = '--require "' + $preload + '" ' + $entry
        $process = Start-Process -FilePath 'node.exe' -ArgumentList $arguments -WorkingDirectory $folder `
            -WindowStyle Hidden -PassThru
        @{ id = $process.Id; started = $process.StartTime.ToUniversalTime().Ticks.ToString() } |
            ConvertTo-Json -Compress | Set-Content -LiteralPath $record
        Write-Output "$service launched ($($process.Id))"
    }
} finally {
    $env:TRIVIO_LOCAL_SERVICE = $previousService
    $env:KAFKA_BROKER = $previousBroker
    $env:ES_RECREATE_INDICES = $previousRecreate
    $env:BOOKING_SERVICE_URL = $previousBooking
    $env:PAYMENT_SERVICE_URL = $previousPayment
}
