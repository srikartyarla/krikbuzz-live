param(
  [string]$OutputZip = "dist\Krikbuzz-submission.zip"
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$Root = Split-Path -Parent $PSScriptRoot
$TempStage = Join-Path ([System.IO.Path]::GetTempPath()) ("krickbuzz-stage-" + [guid]::NewGuid().ToString("N"))

New-Item -ItemType Directory -Path $TempStage | Out-Null

try {
  $ExcludeDirs = @("node_modules", "data", "dist", ".git")
  $ExcludeFiles = @(".env", "*.log", "*.zip")

  Get-ChildItem -Path $Root -Force | ForEach-Object {
    if ($_.PSIsContainer) {
      if ($ExcludeDirs -notcontains $_.Name) {
        $DestDir = Join-Path $TempStage $_.Name
        if ($_.Name -eq "client") {
          New-Item -ItemType Directory -Path $DestDir | Out-Null
          Get-ChildItem -Path $_.FullName -Force | Where-Object {
            @("node_modules", "dist") -notcontains $_.Name
          } | ForEach-Object {
            Copy-Item -Path $_.FullName -Destination $DestDir -Recurse -Force
          }
        } else {
          Copy-Item -Path $_.FullName -Destination $TempStage -Recurse -Force
        }
      }
    } else {
      $skip = $false
      foreach ($pat in $ExcludeFiles) {
        if ($_.Name -like $pat) { $skip = $true }
      }
      if (-not $skip) {
        Copy-Item -Path $_.FullName -Destination $TempStage -Force
      }
    }
  }

  $ResolvedOut = [System.IO.Path]::GetFullPath((Join-Path $Root $OutputZip))
  $OutParent = Split-Path -Parent $ResolvedOut
  if (-not (Test-Path $OutParent)) { New-Item -ItemType Directory -Path $OutParent | Out-Null }
  if (Test-Path $ResolvedOut) { Remove-Item $ResolvedOut -Force }
  [System.IO.Compression.ZipFile]::CreateFromDirectory($TempStage, $ResolvedOut, [System.IO.Compression.CompressionLevel]::Optimal, $false)
  Write-Host "Created clean submission archive at: $ResolvedOut"
} finally {
  if (Test-Path $TempStage) {
    Remove-Item -Path $TempStage -Recurse -Force
  }
}
