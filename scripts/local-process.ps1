$localServices = 'admin-service','inventory-service','search-service','user-service',
                 'payment-service','booking-service','notification-service','api-gateway','frontend'

function Get-TrivioProcess([string]$Record) {
    if (!(Test-Path -LiteralPath $Record)) { return }
    $identity = Get-Content -LiteralPath $Record -Raw | ConvertFrom-Json
    $candidate = Get-Process -Id ([int]$identity.id) -ErrorAction SilentlyContinue
    if (!$candidate) { return }
    # A PID can be reused after a server exits. Never stop a different process.
    if ($candidate.ProcessName -eq 'node' -and
        $candidate.StartTime.ToUniversalTime().Ticks.ToString() -eq $identity.started) {
        return $candidate
    }
    Write-Warning "Ignoring stale TRIVIO process record $Record"
}
