# Exercise install, the installed app, upgrade and uninstall on disposable CI only.
$ErrorActionPreference = 'Stop'
if ($env:CI -ne 'true' -or $env:GITHUB_ACTIONS -ne 'true') {
  throw 'Installer smoke check runs only on a disposable GitHub Actions runner.'
}
$repoRoot = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -Raw -LiteralPath (Join-Path $repoRoot 'package.json') | ConvertFrom-Json).version
$installer = Join-Path $repoRoot "release/FoldToQuiz-$version-x64-setup.exe"
$sandboxRoot = [IO.Path]::GetFullPath((Join-Path $repoRoot 'work/installer check'))
$installTarget = [IO.Path]::GetFullPath((Join-Path $sandboxRoot 'Note2Quiz'))
if (-not $installTarget.StartsWith($repoRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Installer target escaped the checkout.'
}
function Get-FoldToQuizRegistration {
  @(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -match '^(Note2Quiz|FoldToQuiz)( |$)' })
}
if ((Get-FoldToQuizRegistration).Count -ne 0 -or (Test-Path -LiteralPath $installTarget)) {
  throw 'Refusing to replace an existing installation.'
}
New-Item -ItemType Directory -Force -Path $sandboxRoot | Out-Null
$desktopLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'FoldToQuiz.lnk'
$menuLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'FoldToQuiz.lnk'
$oldDesktopLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Note2Quiz.lnk'
$oldMenuLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'Note2Quiz.lnk'
if (@($desktopLink, $menuLink, $oldDesktopLink, $oldMenuLink | Where-Object { Test-Path -LiteralPath $_ }).Count) {
  throw 'Refusing to modify pre-existing shortcuts.'
}
$dataFolder = Join-Path $env:APPDATA 'Note2Quiz'
New-Item -ItemType Directory -Force -Path $dataFolder | Out-Null
$sentinel = Join-Path $dataFolder 'installer-preserve-check.txt'
'Keep local quiz data' | Set-Content -LiteralPath $sentinel
function Invoke-TestInstaller([string]$file, [switch]$Update) {
  $arguments = if ($Update) { @('--updated', '/S', '--force-run') } else { @('/S', '/currentuser', '--no-desktop-shortcut', "/D=$installTarget") }
  # Wait for NSIS itself, not for the application it launches.
  $process = Start-Process -FilePath $file -ArgumentList $arguments -WindowStyle Hidden -PassThru
  $sawStatus = $false
  $deadline = [DateTime]::UtcNow.AddMinutes(8)
  while (!$process.WaitForExit(150)) {
    if ([DateTime]::UtcNow -gt $deadline) { throw 'Timed out waiting for the installer.' }
    if ($Update) {
      $process.Refresh()
      if ($process.MainWindowTitle -like '*Updating*') { $sawStatus = $true }
    }
  }
  if ($process.ExitCode -ne 0) { throw "Installer exited with $($process.ExitCode)." }
  if ($Update -and !$sawStatus) { throw 'Update status window was not visible.' }
}
function Install-FoldToQuiz([switch]$Update) {
  Invoke-TestInstaller $installer -Update:$Update
  $registered = Get-FoldToQuizRegistration
  if ($registered.Count -ne 1 -or $registered[0].DisplayName -ne 'FoldToQuiz' -or $registered[0].Publisher -ne 'minh-kendo25' -or $registered[0].DisplayVersion -ne $version) {
    throw 'Windows installation metadata mismatch.'
  }
  if (-not (Test-Path -LiteralPath (Join-Path $installTarget 'Note2Quiz.exe')) -or
      -not (Test-Path -LiteralPath (Join-Path $installTarget 'resources/app.asar')) -or
      -not (Test-Path -LiteralPath (Join-Path $installTarget 'LICENSE.FoldToQuiz.txt'))) {
    throw 'Installed application/version missing.'
  }
  # Electron's Windows ProductVersion includes the zero build revision (x.y.z.0).
  # FileVersion and the NSIS registration use the package version (x.y.z).
  $executableInfo = (Get-Item -LiteralPath (Join-Path $installTarget 'Note2Quiz.exe')).VersionInfo
  if ([version]$executableInfo.ProductVersion -ne [version]"$version.0" -or $executableInfo.FileVersion -ne $version) {
    throw "Installed executable version mismatch: $($executableInfo.ProductVersion) / $($executableInfo.FileVersion)"
  }
  if ((Test-Path -LiteralPath $desktopLink) -or -not (Test-Path -LiteralPath $menuLink) -or
      (Test-Path -LiteralPath $oldDesktopLink) -or (Test-Path -LiteralPath $oldMenuLink)) {
    throw 'Silent install did not respect shortcut options.'
  }
  if ((Get-Content -Raw -LiteralPath $sentinel).Trim() -ne 'Keep local quiz data') {
    throw 'Local app data was changed.'
  }
}
$installedExe = Join-Path $installTarget 'Note2Quiz.exe'
if ($version -eq '0.7.4') {
  # Exercise a real in-place upgrade from the final Note2Quiz-branded release.
  $oldName = 'Note2Quiz-0.7.3-x64-setup.exe'
  & gh release download v0.7.3 --repo $env:GITHUB_REPOSITORY --dir $sandboxRoot --pattern $oldName --clobber
  if ($LASTEXITCODE -ne 0) { throw 'Could not get the previous release for upgrade validation.' }
  $env:GH_TOKEN = $null
  Invoke-TestInstaller (Join-Path $sandboxRoot $oldName)
  $oldRegistration = Get-FoldToQuizRegistration
  if ($oldRegistration.Count -ne 1 -or $oldRegistration[0].DisplayName -ne 'Note2Quiz' -or
      -not (Test-Path -LiteralPath $oldMenuLink)) { throw 'Old installer did not register as expected.' }
  & npx tsx scripts/rename-smoke.ts seed $installedExe
  if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the previous app profile.' }
}
Install-FoldToQuiz
'PASS: installed to a path with spaces, registered publisher/version, respected desktop flag.'
$installedFiles = @(Get-ChildItem -LiteralPath $installTarget -Recurse -File).Count
"Windows installation contains $installedFiles files."
if ($installedFiles -gt 1500) { throw 'Too many loose files in installation.' }
$feed = Get-Content -Raw -LiteralPath (Join-Path $installTarget 'resources/app-update.yml')
if (!$feed.Contains('https://github.com/minh-kendo25/FoldToQuiz/releases/latest/download/') -or
    !$feed.Contains('useMultipleRangeRequest: false') -or
    $feed -notmatch 'updaterCacheDirName: ([\w.-]+)') { throw 'Installed update feed missing.' }
$cached = Join-Path $env:LOCALAPPDATA "$($Matches[1])/installer.exe"
if ((Get-FileHash -LiteralPath $cached).Hash -ne (Get-FileHash -LiteralPath $installer).Hash) { throw 'Differential update cache mismatch.' }
if ($version -eq '0.7.4') {
  & npx tsx scripts/rename-smoke.ts verify $installedExe
  if ($LASTEXITCODE -ne 0) { throw 'Legacy app profile failed to reopen.' }
}
$previousExecutable = $env:NOTE2QUIZ_EXECUTABLE
try {
  $env:NOTE2QUIZ_EXECUTABLE = $installedExe
  & npx tsx scripts/smoke.ts
  if ($LASTEXITCODE -ne 0) { throw 'Installed application smoke check failed.' }
} finally {
  $env:NOTE2QUIZ_EXECUTABLE = $previousExecutable
}
Install-FoldToQuiz -Update
$deadline = [DateTime]::UtcNow.AddSeconds(60)
do {
  Start-Sleep -Milliseconds 500
  $reopened = Get-Process -Name Note2Quiz -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -eq $installedExe -and $_.MainWindowTitle -eq 'FoldToQuiz' } |
    Select-Object -First 1
} until ($reopened -or [DateTime]::UtcNow -gt $deadline)
if (!$reopened) { throw 'No FoldToQuiz window after the update.' }
if (!$reopened.CloseMainWindow() -or !$reopened.WaitForExit(30000)) { throw 'Could not close the relaunched test app.' }
'PASS: update status was visible and FoldToQuiz reopened automatically.'
'PASS: silent update retains install directory, shortcuts and local app data.'
$uninstaller = Join-Path $installTarget 'Uninstall Note2Quiz.exe'
$process = Start-Process -FilePath $uninstaller -ArgumentList @('/S', '/currentuser') -WindowStyle Hidden -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Uninstaller exited with $($process.ExitCode)." }
$deadline = [DateTime]::UtcNow.AddSeconds(30)
while ((Test-Path -LiteralPath (Join-Path $installTarget 'Note2Quiz.exe')) -and [DateTime]::UtcNow -lt $deadline) {
  Start-Sleep -Milliseconds 500
}
if ((Get-FoldToQuizRegistration).Count -ne 0 -or
    (Test-Path -LiteralPath (Join-Path $installTarget 'Note2Quiz.exe')) -or
    (Test-Path -LiteralPath $menuLink) -or (Test-Path -LiteralPath $desktopLink)) {
  throw 'Uninstall left app files, registration or shortcuts behind.'
}
if ((Get-Content -Raw -LiteralPath $sentinel).Trim() -ne 'Keep local quiz data') {
  throw 'Uninstall did not preserve app data.'
}
'PASS: uninstall removes app/shortcuts and preserves local quiz data.'
