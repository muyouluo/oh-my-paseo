# Install on this Windows user's running Oh My Paseo only. No admin rights or restarts.
$ErrorActionPreference = 'Stop'
$profileDir = Join-Path $env:USERPROFILE '.paseo'
$instance = Get-Content -LiteralPath (Join-Path $profileDir 'paseo.pid') -Raw -Encoding UTF8 | ConvertFrom-Json
$expected = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\Oh My Paseo')) + '\'
$exe = (Get-Process -Id $instance.pid -ErrorAction Stop).Path
if (!$exe.StartsWith($expected,[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($exe) -ne 'Oh My Paseo.exe' -or $instance.listen -notmatch '^127\.0\.0\.1:\d+$') { throw 'Start the installed Oh My Paseo desktop app first.' }
$app = [IO.Path]::GetDirectoryName($exe)
$stamp = Get-Content -LiteralPath (Join-Path $app 'oh-my-paseo.json') -Raw -Encoding UTF8|ConvertFrom-Json
if ($stamp.product -ne 'Oh My Paseo' -or $stamp.revision -lt 11) { throw 'R11 or newer is required.' }
$target=Join-Path $env:LOCALAPPDATA 'Oh My Paseo\Extensions\private-relay'
$config = Get-Content -LiteralPath (Join-Path $profileDir 'config.json') -Raw -Encoding UTF8|ConvertFrom-Json
if ($config.plugins.'private-relay') {throw 'private-relay is already installed. Use Settings > Plugins to manage it.'}
if ($config.daemon.relay.endpoint -and $config.daemon.relay.endpoint -ne 'relay.paseo.sh:443') {
    throw 'A custom relay already exists on this host. Existing settings were preserved.'
}
if ($config.pluginsEnabled -ne $true -and $config.plugins -and @($config.plugins.PSObject.Properties).Count -gt 0) {
    throw 'Other plugins are configured. Review and enable trusted plugins in Settings first.'
}
if (Test-Path -LiteralPath $target) {throw "Existing folder preserved. Inspect it before retrying: $target"}
$src=Join-Path $PSScriptRoot 'plugin'
if (!(Test-Path -LiteralPath (Join-Path $src 'paseo-plugin.json'))) {throw 'Extract the whole ZIP first.'}
$manifest=Get-Content -LiteralPath (Join-Path $src 'paseo-plugin.json') -Raw -Encoding UTF8|ConvertFrom-Json
if ($manifest.id -ne 'private-relay'){throw 'Wrong plugin ID.'}
$env:ELECTRON_RUN_AS_NODE='1'
$env:PASEO_NODE_ENV='production'
$env:PASEO_HOME=$profileDir
$env:PASEO_HOST=$null
$env:PASEO_CLI=Join-Path $app 'resources\bin\paseo.cmd'
$runner=Join-Path $app 'resources\app.asar.unpacked\dist\daemon\node-entrypoint-runner.js'
$entry=Join-Path $app 'resources\app.asar\node_modules\@getpaseo\cli\dist\index.js'
function Invoke-LocalPaseoCommand([string[]]$CommandArguments){
    $raw=& $exe --disable-warning=DEP0040 $runner node-script $entry @CommandArguments --home $profileDir --json | Out-String
    if ($LASTEXITCODE -ne 0) {throw "Oh My Paseo command failed: $($CommandArguments[0])"}
    return ($raw | ConvertFrom-Json)
}
$live=Invoke-LocalPaseoCommand @('daemon','status')
if ($live.connectedDaemon -ne 'reachable' -or $live.serverId -ne $instance.serverId) {throw 'Cannot verify local daemon.'}
Write-Host 'This installs the private-relay plugin on your computer. Trust only an archive from your administrator.'
Write-Host 'It enables the local plugin system if necessary. It does not change the relay until you select Save.'
if ((Read-Host 'Type YES to install') -cne 'YES') {throw 'Cancelled. No changes made.'}
if($config.pluginsEnabled -ne $true){
    $null=Invoke-LocalPaseoCommand @('daemon','config','set','pluginsEnabled','true')
}
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
Copy-Item -LiteralPath $src -Destination $target -Recurse
$null=Invoke-LocalPaseoCommand @('plugin','install',$target)
$status=Invoke-LocalPaseoCommand @('plugin','ls','private-relay')
if ($status.status -ne 'running') {throw 'Plugin is not running. See Settings > Plugins.'}
Write-Host 'Installed. Open Settings > Devices to set a password, then Settings > Plugins > private-relay.'
