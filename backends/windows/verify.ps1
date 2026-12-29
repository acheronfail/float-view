param(
    [Parameter(Mandatory)] [string] $Portable,
    [Parameter(Mandatory)] [string] $Setup,
    [switch] $TestInstall
)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $Portable 'FloatView.exe'
foreach ($file in $exe, $Setup) {
    $info = (Get-Item -LiteralPath $file).VersionInfo
    if ($info.ProductVersion -cne $env:FLOAT_VIEW_VERSION -or $info.FileVersion -cne $env:FLOAT_VIEW_BUILD_NUMBER) {
        throw "Wrong release metadata in $file"
    }
    $product = $info.ProductMajorPart, $info.ProductMinorPart, $info.ProductBuildPart, $info.ProductPrivatePart
    $build = ($info.FileBuildPart -shl 16) + $info.FilePrivatePart
    if (($product -join '.') -ne "$env:FLOAT_VIEW_MARKETING_VERSION.0" -or $build -ne [int]$env:FLOAT_VIEW_BUILD_NUMBER) {
        throw "Wrong numeric product or build version in $file"
    }
}
$bytes = [IO.File]::ReadAllBytes($exe)
$header = [BitConverter]::ToInt32($bytes, 60)
if ([BitConverter]::ToUInt16($bytes, $header + 4) -ne 0x8664 -or [BitConverter]::ToUInt16($bytes, $header + 92) -ne 2) {
    throw 'Expected an AMD64 Windows GUI executable'
}
if ([Text.Encoding]::ASCII.GetString($bytes) -match '\x00(?:WebView2Loader|VCRUNTIME\d+\w*|MSVCP\d+\w*)\.dll\x00') {
    throw 'Expected statically linked WebView2 loader and VC runtime'
}

# Boot the actual extracted service with an isolated profile and no SDK on PATH.
$process = New-Object System.Diagnostics.Process
$start = $process.StartInfo
$start.FileName = $exe
$start.UseShellExecute = $false
$start.RedirectStandardInput = $true
$start.RedirectStandardOutput = $true
$start.RedirectStandardError = $true
$start.WorkingDirectory = $Portable
$profileDir = Join-Path (Split-Path $Portable) 'profile'
$start.EnvironmentVariables['LOCALAPPDATA'] = $profileDir
$start.EnvironmentVariables['PATH'] = "$env:SystemRoot\System32;$env:SystemRoot"
try {
    $start.Arguments = '--desktop-test'
    $start.EnvironmentVariables['FLOAT_VIEW_TEST_EXPORT'] = $profileDir
    [void] $process.Start()
    if (!$process.WaitForExit(10000) -or $process.ExitCode -ne 1 -or (Test-Path -LiteralPath $profileDir)) {
        throw 'Release build must reject the desktop test host before opening storage'
    }
    $process.Close()
    $start.EnvironmentVariables.Remove('FLOAT_VIEW_TEST_EXPORT')
    $start.Arguments = '--exit-on-stdin-close'
    [void] $process.Start()
    $ready = $process.StandardOutput.ReadLineAsync()
    if (!$ready.Wait(30000) -or $ready.Result -notmatch '^http://127\.0\.0\.1:[0-9]+$') {
        throw 'Portable app failed to start'
    }
    $process.StandardInput.Close()
    if (!$process.WaitForExit(15000) -or $process.ExitCode -ne 0) { throw 'Portable app failed to exit' }
} finally {
    if (!$process.HasExited) { $process.Kill() }
    $process.Dispose()
}

# Only on disposable Windows runners. Leave existing installations alone.
if (!$TestInstall) { return }
$dir = Join-Path $env:LOCALAPPDATA 'Programs\Float View'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\fail.acheron.floatview'
$link = Join-Path ([Environment]::GetFolderPath('Programs')) 'Float View.lnk'
if ((Test-Path $dir) -or (Test-Path $key) -or (Test-Path $link)) { throw 'Expected clean Windows runner' }
function Run-Setup([string] $Path) {
    $result = Start-Process -FilePath $Path -ArgumentList '/S' -PassThru -Wait
    if ($result.ExitCode -ne 0) { throw "Setup failed with exit code $($result.ExitCode)" }
}
Run-Setup $Setup
try {
    $registration = Get-ItemProperty $key
    if ($registration.DisplayVersion -cne $env:FLOAT_VIEW_VERSION -or $registration.InstallLocation -ne $dir) {
        throw 'Missing or incorrect installer registration'
    }
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
    if ($shortcut.TargetPath -ne (Join-Path $dir 'FloatView.exe')) { throw 'Incorrect Start menu shortcut' }
    foreach ($file in Get-ChildItem -LiteralPath $Portable) {
        $dest = Join-Path $dir $file.Name
        # Windows PowerShell launched from pwsh in CI may lack Get-FileHash.
        $expected = [IO.File]::ReadAllBytes($file.FullName)
        $installed = [IO.File]::ReadAllBytes($dest)
        if (![Linq.Enumerable]::SequenceEqual($expected, $installed)) {
            throw "Installer and portable ZIP disagree on $($file.Name)"
        }
    }
} finally {
    Run-Setup (Join-Path $dir 'Uninstall.exe')
}
if ((Test-Path $dir) -or (Test-Path $key) -or (Test-Path $link)) { throw 'Incomplete uninstall' }
