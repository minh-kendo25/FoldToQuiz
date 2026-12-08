# Exercise install, the installed app, upgrade and uninstall on disposable CI only.
$ErrorActionPreference = 'Stop'
if ($env:CI -ne 'true' -or $env:GITHUB_ACTIONS -ne 'true') {
  throw 'Installer smoke check runs only on a disposable GitHub Actions runner.'
}
$repoRoot = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -Raw -LiteralPath (Join-Path $repoRoot 'package.json') | ConvertFrom-Json).version
$installer = Join-Path $repoRoot "release/Note2Quiz-$version-x64-setup.exe"
$sandboxRoot = [IO.Path]::GetFullPath((Join-Path $repoRoot 'work/installer check'))
$installTarget = [IO.Path]::GetFullPath((Join-Path $sandboxRoot 'Note2Quiz'))
if (-not $installTarget.StartsWith($repoRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Installer target escaped the checkout.'
}
function Get-Note2QuizRegistration {
  @(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object DisplayName -like 'Note2Quiz*')
}
if ((Get-Note2QuizRegistration).Count -ne 0 -or (Test-Path -LiteralPath $installTarget)) {
  throw 'Refusing to replace an existing installation.'
}
New-Item -ItemType Directory -Force -Path $sandboxRoot | Out-Null
$desktopLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Note2Quiz.lnk'
$menuLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'Note2Quiz.lnk'
if ((Test-Path -LiteralPath $desktopLink) -or (Test-Path -LiteralPath $menuLink)) {
  throw 'Refusing to modify pre-existing shortcuts.'
}
$dataFolder = Join-Path $env:APPDATA 'Note2Quiz'
New-Item -ItemType Directory -Force -Path $dataFolder | Out-Null
$sentinel = Join-Path $dataFolder 'installer-preserve-check.txt'
'Keep local quiz data' | Set-Content -LiteralPath $sentinel
function Install-Note2Quiz {
  $process = Start-Process -FilePath $installer -ArgumentList @('/S', '/currentuser', '--no-desktop-shortcut', "/D=$installTarget") -WindowStyle Hidden -PassThru -Wait
  if ($process.ExitCode -ne 0) { throw "Installer exited with $($process.ExitCode)." }
  $registered = Get-Note2QuizRegistration
  if ($registered.Count -ne 1 -or $registered[0].Publisher -ne 'minh-kendo25' -or $registered[0].DisplayVersion -ne $version) {
    throw 'Windows installation metadata mismatch.'
  }
  if (-not (Test-Path -LiteralPath (Join-Path $installTarget 'Note2Quiz.exe')) -or
      -not (Test-Path -LiteralPath (Join-Path $installTarget 'resources/app.asar')) -or
      -not (Test-Path -LiteralPath (Join-Path $installTarget 'LICENSE.Note2Quiz.txt'))) {
    throw 'Installed application/version missing.'
  }
  # Electron's Windows ProductVersion includes the zero build revision (x.y.z.0).
  # FileVersion and the NSIS registration use the package version (x.y.z).
  $executableInfo = (Get-Item -LiteralPath (Join-Path $installTarget 'Note2Quiz.exe')).VersionInfo
  if ([version]$executableInfo.ProductVersion -ne [version]"$version.0" -or $executableInfo.FileVersion -ne $version) {
    throw "Installed executable version mismatch: $($executableInfo.ProductVersion) / $($executableInfo.FileVersion)"
  }
  if ((Test-Path -LiteralPath $desktopLink) -or -not (Test-Path -LiteralPath $menuLink)) {
    throw 'Silent install did not respect shortcut options.'
  }
  if ((Get-Content -Raw -LiteralPath $sentinel).Trim() -ne 'Keep local quiz data') {
    throw 'Local app data was changed.'
  }
}
Install-Note2Quiz
'PASS: installed to a path with spaces, registered publisher/version, respected desktop flag.'
$previousExecutable = $env:NOTE2QUIZ_EXECUTABLE
try {
  $env:NOTE2QUIZ_EXECUTABLE = Join-Path $installTarget 'Note2Quiz.exe'
  & npx tsx scripts/smoke.ts
  if ($LASTEXITCODE -ne 0) { throw 'Installed application smoke check failed.' }
} finally {
  $env:NOTE2QUIZ_EXECUTABLE = $previousExecutable
}
Install-Note2Quiz
'PASS: reinstall/upgrade retains local app data.'
$uninstaller = Join-Path $installTarget 'Uninstall Note2Quiz.exe'
$process = Start-Process -FilePath $uninstaller -ArgumentList @('/S', '/currentuser') -WindowStyle Hidden -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Uninstaller exited with $($process.ExitCode)." }
$deadline = [DateTime]::UtcNow.AddSeconds(30)
while ((Test-Path -LiteralPath (Join-Path $installTarget 'Note2Quiz.exe')) -and [DateTime]::UtcNow -lt $deadline) {
  Start-Sleep -Milliseconds 500
}
if ((Get-Note2QuizRegistration).Count -ne 0 -or
    (Test-Path -LiteralPath (Join-Path $installTarget 'Note2Quiz.exe')) -or
    (Test-Path -LiteralPath $menuLink) -or (Test-Path -LiteralPath $desktopLink)) {
  throw 'Uninstall left app files, registration or shortcuts behind.'
}
if ((Get-Content -Raw -LiteralPath $sentinel).Trim() -ne 'Keep local quiz data') {
  throw 'Uninstall did not preserve app data.'
}
'PASS: uninstall removes app/shortcuts and preserves local quiz data.'
