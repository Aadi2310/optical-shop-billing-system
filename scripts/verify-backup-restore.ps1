param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile,

    [Parameter(Mandatory = $true)]
    [string]$IdentityFile
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$backupPath = (Resolve-Path -LiteralPath $BackupFile).Path
$identityPath = (Resolve-Path -LiteralPath $IdentityFile).Path
if (-not $backupPath.EndsWith('.sql.age', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The backup must be an encrypted .sql.age file.'
}
$age = Get-Command age -ErrorAction Stop
$docker = Get-Command docker -ErrorAction Stop
$icacls = Get-Command icacls.exe -ErrorAction Stop
$tempDirectory = Join-Path $env:TEMP ('parigh-restore-check-' + [guid]::NewGuid().ToString('N'))
$tempSql = Join-Path $tempDirectory 'restore.sql'
$containerName = 'parigh-restore-check-' + [guid]::NewGuid().ToString('N').Substring(0, 12)
$containerStarted = $false

try {
    New-Item -ItemType Directory -Path $tempDirectory | Out-Null
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    & $icacls.Source $tempDirectory '/inheritance:r' '/grant:r' "${identity}:(OI)(CI)F" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not restrict the temporary restore folder to the current Windows user.' }

    & $age.Source --decrypt --identity $identityPath --output $tempSql $backupPath
    if ($LASTEXITCODE -ne 0 -or (Get-Item -LiteralPath $tempSql).Length -eq 0) {
        throw 'Backup decryption failed or the dump is empty.'
    }

    $null = & $docker.Source run --detach --name $containerName --env 'POSTGRES_DB=restore_check' --env 'POSTGRES_USER=restore' --env 'POSTGRES_PASSWORD=Restore_check_only_42' 'postgres:16-bookworm'
    if ($LASTEXITCODE -ne 0) { throw 'Could not start the isolated restore-check database.' }
    $containerStarted = $true

    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        & $docker.Source exec $containerName pg_isready --username=restore --dbname=restore_check *> $null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        Start-Sleep -Seconds 2
    }
    if (-not $ready) { throw 'The isolated PostgreSQL restore-check database did not become ready.' }

    & $docker.Source exec $containerName psql --username=restore --dbname=restore_check --set=ON_ERROR_STOP=1 --command 'CREATE ROLE optical;' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the isolated database for the shop database dump.' }
    & $docker.Source cp $tempSql "$($containerName):/tmp/restore-check.sql"
    if ($LASTEXITCODE -ne 0) { throw 'Could not copy the temporary dump into the isolated database container.' }
    & $docker.Source exec $containerName psql --username=restore --dbname=restore_check --set=ON_ERROR_STOP=1 --file=/tmp/restore-check.sql | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL rejected the restored backup.' }

    $verification = "SELECT 'customers=' || count(*) FROM customers UNION ALL SELECT 'bills=' || count(*) FROM bills UNION ALL SELECT 'payments=' || count(*) FROM payments UNION ALL SELECT 'prescriptions=' || count(*) FROM customer_prescriptions UNION ALL SELECT 'audit_logs=' || count(*) FROM audit_logs;"
    $counts = & $docker.Source exec $containerName psql --username=restore --dbname=restore_check --tuples-only --no-align --command $verification
    if ($LASTEXITCODE -ne 0 -or @($counts).Count -ne 5) { throw 'Restored database verification did not find the expected application tables.' }
    Write-Output 'Backup restore verification passed in a disposable PostgreSQL container:'
    $counts | ForEach-Object { Write-Output "  $($_.Trim())" }
}
finally {
    if ($containerStarted) {
        & $docker.Source rm --force --volumes $containerName *> $null
    }
    Remove-Item -LiteralPath $tempDirectory -Recurse -Force -ErrorAction SilentlyContinue
}
