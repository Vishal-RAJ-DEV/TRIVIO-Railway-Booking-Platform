param([string]$FrontendPath = 'frontend')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
& node (Join-Path $PSScriptRoot 'check-env.js') $FrontendPath
if ($LASTEXITCODE -ne 0) { throw 'Correct the local service configuration before starting.' }
$logs = Join-Path $root 'logs'
New-Item -Path $logs -ItemType Directory -Force | Out-Null

# Local overrides only. Preserve Elasticsearch documents across service restarts.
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
    $services = 'admin-service','inventory-service','search-service','user-service',
                'payment-service','booking-service','notification-service','api-gateway','frontend'
    foreach ($service in $services) {
        $folder = if ($service -eq 'frontend') { Join-Path $root $FrontendPath } else { Join-Path $root $service }
        if ($service -eq 'frontend' -and !(Test-Path (Join-Path $folder 'node_modules/vite/bin/vite.js'))) {
            throw "Run npm ci in $folder before starting Vite."
        }
        $entry = if ($service -eq 'frontend') { 'node_modules/vite/bin/vite.js --strictPort' } else { 'src/index.js' }
        $pidFile = Join-Path $logs "$service.pid.log"
        if (Test-Path $pidFile) {
            $running = Get-Process -Id ([int](Get-Content $pidFile)) -ErrorAction SilentlyContinue
            if ($running -and $running.ProcessName -eq 'node') {
                Write-Output "$service already started ($($running.Id))"
                continue
            }
        }
        $process = Start-Process -FilePath 'node.exe' -ArgumentList $entry -WorkingDirectory $folder `
            -WindowStyle Hidden -PassThru -RedirectStandardOutput "$logs/$service.log" `
            -RedirectStandardError "$logs/$service.error.log"
        Set-Content $pidFile $process.Id
        Write-Output "$service launched ($($process.Id))"
    }
} finally {
    $env:KAFKA_BROKER = $previousBroker
    $env:ES_RECREATE_INDICES = $previousRecreate
    $env:BOOKING_SERVICE_URL = $previousBooking
    $env:PAYMENT_SERVICE_URL = $previousPayment
}
