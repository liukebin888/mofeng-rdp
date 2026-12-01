# MOFENG-RDP runtime initializer (ASCII-only for Windows PowerShell 5.1 codepage safety)
# Generates per-machine credentials, optionally imports demo seed, protects .env with ACL.
# Idempotent: existing .env is NEVER regenerated (upgrade keeps old token so data stays readable).
param(
  [Parameter(Mandatory=$true)][string]$CfgDir,
  [Parameter(Mandatory=$true)][string]$PayloadDir,
  [switch]$ImportSeed
)
$ErrorActionPreference = 'Stop'

$DataDir = Join-Path $CfgDir 'data'
New-Item -ItemType Directory -Force -Path $CfgDir, $DataDir, (Join-Path $CfgDir 'log') | Out-Null

$envFile = Join-Path $CfgDir '.env'
if (-not (Test-Path $envFile)) {
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  function New-HexKey([int]$bytes) {
    $buf = New-Object byte[] $bytes
    $rng.GetBytes($buf)
    return (-join ($buf | ForEach-Object { $_.ToString('x2') }))
  }
  $token   = New-HexKey 32   # 64 hex chars, satisfies >=32 gate
  $presign = New-HexKey 32
  $lines = @(
    'NODE_ENV=production',
    "MOFENG_API_TOKEN=$token",
    "PRESIGN_SECRET=$presign",
    "MOFENG_DATA_DIR=$DataDir",
    'HOST=127.0.0.1',
    'PORT=8787',
    'WEB_PORT=8080',
    'CORS_ORIGIN='
  )
  # UTF-8 WITHOUT BOM: cmd "for /f" must not see a BOM in the first KEY
  [IO.File]::WriteAllLines($envFile, [string[]]$lines, (New-Object System.Text.UTF8Encoding($false)))

  # ACL: Administrators + SYSTEM only. Non-admin (portable) run degrades to a warning.
  try {
    $acl = Get-Acl $envFile
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sid in 'S-1-5-32-544', 'S-1-5-18') {
      $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
        (New-Object System.Security.Principal.SecurityIdentifier($sid)), 'FullControl', 'Allow')
      $acl.SetAccessRule($rule)
    }
    Set-Acl -Path $envFile -AclObject $acl
  } catch {
    Write-Warning ("ACL hardening skipped (portable/non-admin): " + $_.Exception.Message)
  }
  Write-Output ("[MOFENG-RDP] credentials generated at " + $envFile)
} else {
  Write-Output ("[MOFENG-RDP] existing .env kept (no token rotation): " + $envFile)
}

# Demo seed: read-only copies of the development demo data, NEVER overwrite existing data.
if ($ImportSeed) {
  $seed = Join-Path $PayloadDir 'seed'
  foreach ($f in 'state-T-1001.json', 'audit-T-1001.json') {
    $src = Join-Path $seed $f
    $dst = Join-Path $DataDir $f
    if ((Test-Path $src) -and -not (Test-Path $dst)) {
      Copy-Item -Path $src -Destination $dst -Force
      Write-Output ("[MOFENG-RDP] demo seed imported: " + $f)
    }
  }
}
