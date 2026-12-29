param(
    [string]$InstallDir = $(if ($env:PI_CLI_INSTALL_DIR) { $env:PI_CLI_INSTALL_DIR } else { 'D:\ProgramData\Pi' }),
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$package = '@earendil-works/pi-coding-agent@1.12.0'
$existing = Get-Command pi -ErrorAction SilentlyContinue | Select-Object -First 1
if ($existing -and -not $Force) {
    Write-Host "Pi is already on PATH: $($existing.Source). Leaving its installation unchanged."
    & pi --version
    if ($LASTEXITCODE -ne 0) { throw 'Existing pi command did not return a version.' }
    return
}

$node = Get-Command node -CommandType Application -ErrorAction Stop
$npm = Get-Command npm.cmd -CommandType Application -ErrorAction Stop
$nodeVersion = & $node.Source -p process.versions.node
if ($LASTEXITCODE -ne 0 -or [version]$nodeVersion -lt [version]'22.19.0') {
    throw 'Pi requires Node.js 22.19 or newer.'
}
$prefix = [IO.Path]::GetFullPath($InstallDir)
if (-not (Test-Path -LiteralPath ([IO.Path]::GetPathRoot($prefix)))) {
    throw "Pi install drive is unavailable: $prefix"
}

& $npm.Source install --global --ignore-scripts --prefix $prefix $package
if ($LASTEXITCODE -ne 0) { throw 'Pi npm installation failed.' }
$pi = Join-Path $prefix 'pi.cmd'
if (-not (Test-Path -LiteralPath $pi -PathType Leaf)) { throw "Pi shim not found: $pi" }
& $pi --version
if ($LASTEXITCODE -ne 0) { throw 'Pi installed but its version check failed.' }

$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$entries = @($userPath -split ';' | Where-Object { $_ })
if ($prefix.TrimEnd('\') -notin @($entries | ForEach-Object { $_.TrimEnd('\') })) {
    [Environment]::SetEnvironmentVariable('Path', ((@($prefix) + $entries) -join ';'), 'User')
}
Write-Host "Pi installed at $prefix; restart the terminal to use the updated PATH."
