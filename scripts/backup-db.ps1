$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$envFile = Join-Path $projectRoot '.env'
if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
    throw 'Missing .env. Copy .env.example to .env and configure the app first.'
}

function Read-DotEnvValue([string]$Name) {
    $match = Select-String -LiteralPath $envFile -Pattern "^\s*$([regex]::Escape($Name))=(.*)$" | Select-Object -Last 1
    if (-not $match) { return $null }
    return $match.Matches[0].Groups[1].Value.Trim().Trim('"').Trim("'")
}

$backupSetting = if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { Read-DotEnvValue 'BACKUP_DIR' }
$recipient = if ($env:BACKUP_AGE_RECIPIENT) { $env:BACKUP_AGE_RECIPIENT } else { Read-DotEnvValue 'BACKUP_AGE_RECIPIENT' }
if (-not $backupSetting -or -not $recipient -or $recipient -notmatch '^age1[0-9a-z]+$') {
    throw 'Configure BACKUP_DIR and a valid BACKUP_AGE_RECIPIENT in .env.'
}
$backupDir = if ([IO.Path]::IsPathRooted($backupSetting)) { $backupSetting } else { Join-Path $projectRoot $backupSetting }
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

$age = Get-Command age -ErrorAction Stop
$docker = Get-Command docker -ErrorAction Stop
$plainFile = Join-Path $backupDir ('.optical-billing-' + [guid]::NewGuid().ToString('N') + '.sql')
$encryptedTemp = Join-Path $backupDir ('.optical-billing-' + [guid]::NewGuid().ToString('N') + '.age.tmp')
$finalFile = Join-Path $backupDir ('optical-billing-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.sql.age')

try {
    $acl = Get-Acl -LiteralPath $backupDir
    $acl.SetAccessRuleProtection($true, $false)
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $acl.SetAccessRule($rule)
    Set-Acl -LiteralPath $backupDir -AclObject $acl

    $dumpProcess = Start-Process -FilePath $docker.Source -ArgumentList @('compose', 'exec', '-T', 'db', 'pg_dump', '--username=optical', '--format=plain', '--encoding=UTF8', 'optical_billing') -NoNewWindow -Wait -PassThru -RedirectStandardOutput $plainFile
    if ($dumpProcess.ExitCode -ne 0 -or (Get-Item -LiteralPath $plainFile).Length -eq 0) {
        throw "pg_dump failed with exit code $($dumpProcess.ExitCode)."
    }
    & $age.Source --encrypt --recipient $recipient --output $encryptedTemp $plainFile
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $encryptedTemp -PathType Leaf)) {
        throw "age encryption failed with exit code $LASTEXITCODE."
    }
    Move-Item -LiteralPath $encryptedTemp -Destination $finalFile
    Get-ChildItem -LiteralPath $backupDir -Filter 'optical-billing-*.sql.age' -File |
        Where-Object LastWriteTimeUtc -lt ([DateTime]::UtcNow.AddDays(-29)) |
        Remove-Item -Force
    Write-Output "Encrypted backup written: $finalFile"
}
finally {
    Remove-Item -LiteralPath $plainFile, $encryptedTemp -Force -ErrorAction SilentlyContinue
}
