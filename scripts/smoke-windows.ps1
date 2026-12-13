# Run from the extracted portable folder. Native Windows gate; safe test profile only.
[CmdletBinding()]
param(
    [string]$Package,
    [string]$PreviousPackage,
    [switch]$VerifyOnly,
    [switch]$CheckWindowOnly,
    [ValidateRange(10,180)][int]$TimeoutSeconds = 45
)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'This smoke test requires native Windows.' }
# The package folder defaults to this script's own folder. The default is taken here, not in
# param(): Windows PowerShell 5.1 leaves $PSScriptRoot empty there when started with -File.
if (-not $Package) { $Package = $PSScriptRoot }
if (-not $Package) { $Package = Split-Path -Parent $MyInvocation.MyCommand.Path }

function Get-RegularFiles([string]$Root, [string]$Current) {
    foreach ($item in Get-ChildItem -LiteralPath $Current -Force) {
        if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw 'Portable releases must not contain symbolic links or junctions.'
        }
        if ($item.PSIsContainer) {
            Get-RegularFiles -Root $Root -Current $item.FullName
        } else {
            $item.FullName.Substring($Root.Length + 1).Replace('\','/')
        }
    }
}
function Get-ValidPackage([string]$Directory) {
    $item = Get-Item -LiteralPath $Directory
    if (-not $item.PSIsContainer -or ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
        throw 'Pick a real portable package folder.'
    }
    $root = $item.FullName
    $manifestPath = Join-Path $root 'SHA256SUMS.json'
    $manifestItem = Get-Item -LiteralPath $manifestPath -Force
    if ($manifestItem.PSIsContainer -or $manifestItem.Length -gt 2097152 -or
        ($manifestItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) { throw 'Invalid checksum manifest.' }
    $manifest = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json
    if ($manifest.format -ne 1 -or $manifest.platform -ne 'win32' -or
        @('x64','arm64','ia32') -notcontains $manifest.arch -or !$manifest.files -or @($manifest.files).Count -gt 5000) {
        throw 'Invalid checksum manifest.'
    }
    $rows = @{}
    foreach ($row in $manifest.files) {
        $relative = [string]$row.file
        $fieldBytes = $row.bytes
        if (!$relative -or $relative.Length -ge 250 -or $relative -ieq 'SHA256SUMS.json' -or
            $rows.ContainsKey($relative) -or $row.sha256 -cnotmatch '^[a-f0-9]{64}$' -or
            ($fieldBytes -isnot [long] -and $fieldBytes -isnot [int]) -or $fieldBytes -lt 0) {
            throw 'Invalid checksum entry.'
        }
        foreach ($segment in $relative.Split('/')) {
            if ($segment -notmatch '^[A-Za-z0-9._ -]+$' -or $segment -match '[. ]$' -or
                $segment -match '^(con|prn|aux|nul|com[1-9]|lpt[1-9])([.]|$)') { throw 'Unsafe checksum path.' }
        }
        $rows[$relative] = $row
    }
    $required = @('electron.exe','icudtl.dat','resources/app/package.json','resources/app/src/desktop/main.js',
        'resources/app/src/desktop/preload.js','resources/app/src/ui/index.html','Launch LIMINAL OS.cmd','smoke-windows.ps1')
    foreach ($name in $required) { if (!$rows.ContainsKey($name)) { throw "Missing runtime file: $name" } }
    $actual = @(Get-RegularFiles -Root $root -Current $root | Where-Object { $_ -cne 'SHA256SUMS.json' })
    if ($actual.Count -ne $rows.Count) { throw 'The package has missing or unexpected files.' }
    foreach ($name in $actual) {
        if (!$rows.ContainsKey($name) -or $rows[$name].file -cne $name) { throw "Unexpected package file: $name" }
        $file = Join-Path $root ($name.Replace('/','\'))
        $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($hash -cne $rows[$name].sha256 -or (Get-Item -LiteralPath $file).Length -ne $rows[$name].bytes) {
            throw "Checksum mismatch: $name"
        }
    }
    return @{Root=$root; Version=$manifest.appVersion; Architecture=$manifest.arch; Files=$actual.Count}
}
function Invoke-WindowSmoke([string]$Root,[string]$Profile,[string]$Chromium,[string]$Prompt) {
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = Join-Path $Root 'electron.exe'
    $start.WorkingDirectory = $Root
    $start.UseShellExecute = $false
    $start.EnvironmentVariables['LIMINAL_2D_PROFILE'] = $Profile
    [void]$start.EnvironmentVariables.Remove('ELECTRON_RUN_AS_NODE')
    [void]$start.EnvironmentVariables.Remove('NODE_OPTIONS')
    $start.Arguments = '--user-data-dir="' + $Chromium + '"'
    $process = [System.Diagnostics.Process]::Start($start)
    if (!$process) { throw 'Electron could not start.' }
    try {
        $until = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
        $shown = $false
        while ([DateTime]::UtcNow -lt $until) {
            $process.Refresh()
            if ($process.HasExited) { throw "Electron (test instance) exited before readiness, code $($process.ExitCode). Close other LIMINAL OS windows first." }
            if ($process.MainWindowHandle -ne [IntPtr]::Zero -and $process.MainWindowTitle -match 'LIMINAL OS' -and
                (Test-Path -LiteralPath (Join-Path $Profile 'mall.db') -PathType Leaf)) { $shown = $true; break }
            Start-Sleep -Milliseconds 300
        }
        if (!$shown) { throw 'A LIMINAL OS window and its test-profile database did not become ready.' }
        if ($CheckWindowOnly) { return }
        Write-Host $Prompt
        $answer = Read-Host 'Type yes after checking the window, or no to stop'
        if ($answer -ne 'yes') { throw 'Window check not confirmed.' }
    } finally {
        if (!$process.HasExited) {
            [void]$process.CloseMainWindow()
            if (!$process.WaitForExit(10000)) {
                throw "Close only test process PID $($process.Id) manually, then clean up the printed smoke folder."
            }
        }
        $process.Dispose()
    }
}

$current = Get-ValidPackage $Package
Write-Host "Verified $($current.Files) files for version $($current.Version), $($current.Architecture)."
if ($VerifyOnly) { return }
$prior = $null
if ($PreviousPackage) {
    $prior = Get-ValidPackage $PreviousPackage
    if ($prior.Root -eq $current.Root -or $prior.Architecture -ne $current.Architecture) {
        throw 'Choose a separate old package with the same architecture.'
    }
}
if ($CheckWindowOnly -and $PreviousPackage) {
    throw 'Window-only smoke cannot verify an upgrade. Run the interactive test for upgrades.'
}
$work = Join-Path ([System.IO.Path]::GetTempPath()) ('liminal-native-smoke-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
$profile = Join-Path $work 'profile'
$chromium = Join-Path $work 'chromium'
Write-Host "Isolated smoke folder: $work"
Write-Host 'Close other LIMINAL OS app windows before continuing; this test uses a separate data folder.'
$success = $false
try {
    $first = $current
    if ($prior) { $first = $prior }
    Invoke-WindowSmoke $first.Root $profile $chromium 'In this test window, claim a synthetic sample and run the offline rehearsal. Confirm you can open its receipt.'
    if ((Get-Item -LiteralPath (Join-Path $profile 'mall.db')).Length -lt 1) { throw 'The test-profile database is empty.' }
    Invoke-WindowSmoke $current.Root $profile $chromium 'Confirm the sample and receipt still open; check the map, panels, and compare the visible receipt before confirming.'
    $success = $true
} finally {
    if ($success) { Remove-Item -LiteralPath $work -Recurse -Force }
    else { Write-Warning "Smoke artifacts were kept for diagnosis: $work" }
}
if ($CheckWindowOnly) {
    Write-Host "Native window opened and reopened on the same disposable profile: $($current.Version). No manual UI or receipt check was run."
} elseif ($prior) {
    Write-Host "Native install-over-profile smoke confirmed by tester: $($prior.Version) -> $($current.Version)."
} else {
    Write-Host "Native launch and persistence smoke confirmed by tester: $($current.Version)."
}
