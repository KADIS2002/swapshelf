#requires -Version 5.1
<#
.SYNOPSIS
  Pushes backend/*.gs to the existing Apps Script project and updates the
  existing Web App deployment (keeping the same /exec URL).

.DESCRIPTION
  The Connect via WhatsApp button and the retained transaction tools call the
  deployed Apps Script Web App. If the deployment is older than this
  repository, the WhatsApp actions answer "Unknown action: ..." and no
  connection can be recorded. This script uploads the current backend code and
  redeploys the Web App in place, so the URL in src/api/client.js keeps working.

.PARAMETER ScriptId
  Apps Script project ID. Only needed the first time; it is stored in
  .clasp.json (git-ignored). Find it in the Apps Script editor under
  Project Settings -> IDs, or in the editor URL:
  https://script.google.com/home/projects/<ScriptId>/edit

.PARAMETER DeploymentId
  Existing Web App deployment to update. If omitted, the script tries to match
  the deployment whose URL equals the one used by the frontend.

.PARAMETER Description
  Deployment description.

.EXAMPLE
  npm run deploy:backend -- -ScriptId 1AbCdEf... -DeploymentId AKfycbz...

.EXAMPLE
  # already configured once via .clasp.json
  npm run deploy:backend
#>
[CmdletBinding()]
param(
  [string]$ScriptId,
  [string]$DeploymentId,
  [string]$Description = "SwapShelf WhatsApp backend",
  [switch]$SkipCheck
)

$ErrorActionPreference = 'Stop'
$clasp = 'npx'
$claspArgs = @('--yes', '@google/clasp@3.4.1')

$repoRoot = Split-Path -Parent $PSScriptRoot
$claspJsonPath = Join-Path $repoRoot '.clasp.json'
$clientPath = Join-Path $repoRoot 'src\api\client.js'

function Write-Step($message) { Write-Host "==> $message" -ForegroundColor Cyan }
function Write-Warn($message) { Write-Host "!!  $message" -ForegroundColor Yellow }
function Write-Ok($message) { Write-Host "OK  $message" -ForegroundColor Green }
function Stop-WithMessage($message) {
  Write-Host ""
  Write-Host $message -ForegroundColor Red
  Write-Host ""
  exit 1
}

function Invoke-Clasp {
  param([string[]]$Arguments, [switch]$AllowFailure)
  # clasp writes progress to stderr. With $ErrorActionPreference = 'Stop',
  # PowerShell 5.1 can turn those native stderr lines into terminating errors,
  # so relax it for the duration of the call.
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & $clasp @claspArgs @Arguments 2>&1 | ForEach-Object { "$_" }
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previous
  }
  $text = ($output | Out-String)
  if ($code -ne 0 -and -not $AllowFailure) {
    Write-Host $text -ForegroundColor Red
    Stop-WithMessage "clasp $($Arguments[0]) failed (exit $code)."
  }
  return @{ ExitCode = $code; Output = $text }
}

# --------------------------------------------------------------------------
# 1. Project binding
# --------------------------------------------------------------------------
Write-Step "Checking project binding (.clasp.json)"

$configuredId = $null
if (Test-Path $claspJsonPath) {
  try {
    $configuredId = (Get-Content $claspJsonPath -Raw | ConvertFrom-Json).scriptId
  } catch {
    $configuredId = $null
  }
}

if ($ScriptId -and $ScriptId -ne $configuredId) {
  $config = [ordered]@{ scriptId = $ScriptId; rootDir = 'backend'; scriptExtensions = @('gs') }
  $config | ConvertTo-Json | Set-Content -Path $claspJsonPath -Encoding UTF8
  $configuredId = $ScriptId
  Write-Ok "Saved .clasp.json for script $ScriptId (git-ignored)."
} elseif ($configuredId) {
  Write-Ok "Using existing .clasp.json (script $configuredId)."
}

if (-not $configuredId) {
  Stop-WithMessage @"
No Apps Script project is configured yet.

Run this once with the script ID of the project behind the Web App URL:

  npm run deploy:backend -- -ScriptId <SCRIPT_ID>

Find <SCRIPT_ID> in the Apps Script editor:
  Project Settings (gear icon) -> IDs -> Script ID
or from the editor URL: https://script.google.com/home/projects/<SCRIPT_ID>/edit

Note: the /macros/s/<DEPLOYMENT_ID>/exec part of the Web App URL is the
deployment, not the script ID. Open the editor first to read the script ID.
"@
}

# --------------------------------------------------------------------------
# 2. Login state
# --------------------------------------------------------------------------
Write-Step "Checking clasp login state"
$auth = Invoke-Clasp -Arguments @('show-authorized-user') -AllowFailure
if ($auth.ExitCode -ne 0 -or $auth.Output -match 'Not logged in') {
  Write-Warn "clasp is not logged in."
  Write-Host @"
Log in once (a browser window opens, choose the Google account that owns the
Apps Script project):

  npx --yes @google/clasp@3.4.1 login

If login fails with an API error, enable the Apps Script API first:
  https://script.google.com/home/usersettings
"@
  Stop-WithMessage "Not logged in to clasp."
}
Write-Ok "clasp is authenticated."

# --------------------------------------------------------------------------
# 3. Upload the code
# --------------------------------------------------------------------------
Write-Step "Checking files that will be pushed (clasp show-file-status)"
$status = Invoke-Clasp -Arguments @('show-file-status') -AllowFailure
if ($status.ExitCode -ne 0) {
  Write-Host $status.Output -ForegroundColor Red
  Stop-WithMessage @"
clasp reports conflicting or unpushable files, so nothing was pushed.

The usual cause is a leftover copy pulled as .js next to the canonical .gs
file (for example backend/Code.js beside backend/Code.gs). clasp refuses to
guess which copy is current. Delete the stray .js copies - backend/*.gs is
the source of truth - then run again.
"@
}
Write-Host ($status.Output.Trim()) -ForegroundColor DarkGray

Write-Step "Pushing backend/*.gs to Apps Script"
$push = Invoke-Clasp -Arguments @('push') -AllowFailure
# clasp 3.x in a non-interactive shell does NOT fail when the manifest
# changed: it prints "Skipping push." and exits 0 without uploading anything.
# Treat that like a manifest refusal and retry with --force (explained
# below) instead of reporting success for code that was never pushed.
if ($push.ExitCode -ne 0 -or $push.Output -match 'Skipping push') {
  if ($push.Output -match 'manifest|Skipping push') {
    Write-Warn "The remote appsscript.json differs from backend/appsscript.json."
    Write-Warn "Retrying with --force overwrites the ENTIRE remote manifest with the local"
    Write-Warn "file: time zone, runtime, Web App access/executeAs and oauthScopes all come"
    Write-Warn "from backend/appsscript.json. Review that file before continuing. The Web App"
    Write-Warn "URL and deployment ID do not change; only the manifest content is replaced."
    $push = Invoke-Clasp -Arguments @('push', '--force')
  }
}
if ($push.ExitCode -ne 0) {
  Write-Host $push.Output -ForegroundColor Red
  Stop-WithMessage "clasp push failed."
}
if ($push.Output -match 'already up to date') {
  Write-Warn "clasp pushed nothing: it considers the remote project already up to date."
  Write-Warn "If you expected changes, verify backend/*.gs matches what you intend to deploy."
}
Write-Ok "Backend code uploaded."
Write-Host ($push.Output.Trim())

# --------------------------------------------------------------------------
# 4. Create an immutable version
# --------------------------------------------------------------------------
Write-Step "Creating version"
$versionNumber = $null
$version = Invoke-Clasp -Arguments @('version', $Description) -AllowFailure
if ($version.ExitCode -eq 0) {
  $match = [regex]::Match($version.Output, '(?i)version\s+(\d+)')
  if ($match.Success) { $versionNumber = $match.Groups[1].Value }
  Write-Ok "Created version $versionNumber"
} else {
  Write-Warn "Could not create a version automatically. Deploying latest pushed code instead."
  Write-Host ($version.Output.Trim()) -ForegroundColor DarkGray
}

# --------------------------------------------------------------------------
# 5. Resolve the deployment to update
# --------------------------------------------------------------------------
Write-Step "Resolving Web App deployment"
$deployments = Invoke-Clasp -Arguments @('deployments') -AllowFailure
if ($deployments.ExitCode -ne 0) {
  Write-Host $deployments.Output -ForegroundColor Red
  Stop-WithMessage "Could not list deployments."
}

$frontendUrl = $null
if (Test-Path $clientPath) {
  $clientSource = Get-Content $clientPath -Raw
  $urlMatch = [regex]::Match($clientSource, 'https://script\.google\.com/macros/s/([A-Za-z0-9_-]+)/exec')
  if ($urlMatch.Success) { $frontendUrl = $urlMatch.Groups[1].Value }
}

$availableIds = @()
foreach ($line in ($deployments.Output -split "`r?`n")) {
  $idMatch = [regex]::Match($line, 'AKfyc[A-Za-z0-9_-]{20,}')
  if ($idMatch.Success) { $availableIds += $idMatch.Value }
}

# The /macros/s/<DEPLOYMENT_ID>/exec part of the Web App URL is the deployment
# ID, so the frontend URL tells us exactly which deployment has to be updated.
if (-not $DeploymentId -and $frontendUrl) { $DeploymentId = $frontendUrl }

if (-not $DeploymentId) {
  Write-Host $deployments.Output
  Stop-WithMessage @"
Could not work out which deployment to update automatically.

List the deployments above, then run:

  npm run deploy:backend -- -DeploymentId <DEPLOYMENT_ID>

Pick the deployment that is used by the Web App URL in src/api/client.js.
Do NOT create a brand new deployment: it gets a new URL and the published
frontend would keep calling the old one.
"@
}

if ($availableIds -notcontains $DeploymentId) {
  Write-Host $deployments.Output
  Stop-WithMessage @"
Deployment $DeploymentId is not a deployment of the configured script.

Either the Script ID is wrong for the project that owns the Web App URL, or
the deployment has not been created yet. Open the Apps Script editor for the
project and confirm the Script ID under Project Settings -> IDs, then run:

  npm run deploy:backend -- -ScriptId <SCRIPT_ID> -DeploymentId $DeploymentId
"@
}

Write-Ok "Updating deployment $DeploymentId (URL stays the same)."

# --------------------------------------------------------------------------
# 6. Redeploy in place
# --------------------------------------------------------------------------
Write-Step "Redeploying"
if ($versionNumber) {
  $redeploy = Invoke-Clasp -Arguments @('redeploy', $DeploymentId, '-V', $versionNumber, '-d', $Description)
} else {
  $redeploy = Invoke-Clasp -Arguments @('deploy', '-i', $DeploymentId, '-d', $Description)
}
Write-Ok "Deployed."
Write-Host ($redeploy.Output.Trim())

if (-not $SkipCheck) {
  Write-Step "Verifying the live backend"
  Push-Location $repoRoot
  try {
    node (Join-Path $repoRoot 'scripts\check-backend.mjs')
    $checkExit = $LASTEXITCODE
  } finally {
    Pop-Location
  }
  if ($checkExit -ne 0) {
    Stop-WithMessage "Deployment finished but the live API still does not expose the WhatsApp connection actions. Check that the deployment above is the one used by src/api/client.js."
  }
}

Write-Host ""
Write-Ok "Backend deployed. Reload a book page and click Connect via WhatsApp."
