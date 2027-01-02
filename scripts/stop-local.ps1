$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local-process.ps1')
$logs = Join-Path (Split-Path $PSScriptRoot -Parent) 'logs'
[array]::Reverse($localServices)
foreach ($service in $localServices) {
    $record = Join-Path $logs "$service.process.json"
    $server = Get-TrivioProcess $record
    if ($server) {
        $server.Kill()
        if (!$server.WaitForExit(10000)) { throw "Timed out stopping $service" }
        Write-Output "$service stopped"
    }
    if (Test-Path -LiteralPath $record) { Remove-Item -LiteralPath $record }
}
Write-Output 'TRIVIO local shutdown complete. Docker infrastructure is unchanged.'
