$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$envFile = Join-Path $projectRoot '.env'
if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
    throw 'Missing .env. Copy .env.example to .env and configure the app first.'
}
if (-not (Get-Command age -ErrorAction SilentlyContinue)) {
    throw 'Install the official age Windows command-line tools and make sure age and age-keygen are on PATH.'
}
if (-not (Get-Command age-keygen -ErrorAction SilentlyContinue)) {
    throw 'Install the official age Windows command-line tools and make sure age and age-keygen are on PATH.'
}

$keyDirectory = Join-Path $env:LOCALAPPDATA 'ParighOpticals'
New-Item -ItemType Directory -Force -Path $keyDirectory | Out-Null
$keyAcl = Get-Acl -LiteralPath $keyDirectory
$keyAcl.SetAccessRuleProtection($true, $false)
$identityName = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$keyRule = [Security.AccessControl.FileSystemAccessRule]::new($identityName, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
$keyAcl.SetAccessRule($keyRule)
Set-Acl -LiteralPath $keyDirectory -AclObject $keyAcl
$identityFile = Join-Path $keyDirectory 'age-identity.txt'
if (-not (Test-Path -LiteralPath $identityFile -PathType Leaf)) {
    & age-keygen -o $identityFile
    if ($LASTEXITCODE -ne 0) { throw 'age-keygen could not create the local private key.' }
}
$identityAcl = Get-Acl -LiteralPath $identityFile
$identityAcl.SetAccessRuleProtection($true, $false)
$identityFileRule = [Security.AccessControl.FileSystemAccessRule]::new($identityName, 'FullControl', 'Allow')
$identityAcl.SetAccessRule($identityFileRule)
Set-Acl -LiteralPath $identityFile -AclObject $identityAcl
$recipient = (& age-keygen -y $identityFile | Select-Object -Last 1).Trim()
if ($LASTEXITCODE -ne 0 -or $recipient -notmatch '^age1[0-9a-z]+$') { throw 'Could not read a valid public recipient from the local age key.' }

$backupDir = Join-Path $projectRoot 'backups'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$envContent = @(Get-Content -LiteralPath $envFile)
foreach ($entry in @(@('BACKUP_DIR', './backups'), @('BACKUP_AGE_RECIPIENT', $recipient))) {
    $name = $entry[0]
    $value = $entry[1]
    $pattern = "^\s*$([regex]::Escape($name))=.*$"
    $found = $false
    for ($index = 0; $index -lt $envContent.Count; $index++) {
        if ($envContent[$index] -match $pattern) {
            $envContent[$index] = "$name=$value"
            $found = $true
        }
    }
    if (-not $found) { $envContent += "$name=$value" }
}
[IO.File]::WriteAllLines($envFile, $envContent, [Text.UTF8Encoding]::new($false))

$taskName = 'ParighOpticalsEncryptedDatabaseBackup'
$powershell = (Get-Command powershell.exe -ErrorAction Stop).Source
$action = New-ScheduledTaskAction -Execute $powershell -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'backup-db.ps1')`"" -WorkingDirectory $projectRoot
$trigger = New-ScheduledTaskTrigger -Daily -At '2:15AM'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description 'Create a locally stored encrypted Parigh Opticals PostgreSQL backup.' -Force | Out-Null

Write-Output "Daily encrypted backups are configured for $backupDir."
Write-Output "Private key: $identityFile"
Write-Output 'Copy the private key to protected offline storage before relying on these backups for recovery.'
Write-Output 'The scheduled task runs when this Windows user is signed in and Docker Desktop is available.'
