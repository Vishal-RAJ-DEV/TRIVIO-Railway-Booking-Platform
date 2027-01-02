[CmdletBinding()]
param(
    [string[]]$Service,
    [string]$RequestId,
    [switch]$ErrorsOnly,
    [ValidateRange(1, 3600000)][int]$SlowMs = 1000,
    [ValidateRange(0, 500)][int]$Tail = 5,
    [switch]$Once,
    [switch]$NoColor
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local-process.ps1')
$selected = if ($Service) {
    foreach ($name in ($Service -split ',')) {
        $name = $name.Trim().ToLowerInvariant()
        $match = @($localServices | Where-Object { $_ -eq $name -or $_ -eq "$name-service" -or ($name -eq 'gateway' -and $_ -eq 'api-gateway') })
        if (!$match) { throw "Unknown service '$name'. Choose from $localServices" }
        $match
    }
} else { $localServices }
if ($RequestId -and !$PSBoundParameters.ContainsKey('Tail')) { $Tail = 500 }
$options = @{
    services = @($selected | Select-Object -Unique)
    requestId = $RequestId
    errorsOnly = [bool]$ErrorsOnly
    slowMs = $SlowMs
    tail = $Tail
    once = [bool]$Once
    noColor = [bool]$NoColor
}
$options | ConvertTo-Json -Compress | & node (Join-Path $PSScriptRoot 'monitor-local.js')
if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 130) { throw 'Local monitor stopped unexpectedly.' }
