[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$name = 'Oh My Paseo - upstream'
$root = Join-Path $env:LOCALAPPDATA 'OhMyPaseo\upstream'
$checkout = Join-Path $root 'checkout'
$watcher = Join-Path $root 'watch.mjs'
$remote = 'https://github.com/muyouluo/oh-my-paseo.git'
$node = (Get-Command node.exe).Source
$git = (Get-Command git.exe).Source
if ([int](& $node -p 'parseInt(process.versions.node, 10)') -lt 24) {
  throw 'Node 24 or later required'
}
$existing = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if ($existing -and ($existing.Actions.WorkingDirectory -ne $root -or $existing.State -eq 'Running')) {
  throw "The existing task is running or belongs to another directory."
}
New-Item -ItemType Directory -Path $root -Force | Out-Null
if (-not (Test-Path -LiteralPath $checkout)) {
  & $git -c core.autocrlf=input clone --no-tags --branch main --single-branch $remote $checkout
  if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the dedicated checkout' }
  & $git -C $checkout config core.autocrlf input
  if ($LASTEXITCODE -ne 0) { throw 'Could not configure the checkout' }
}
if ((& $git -C $checkout remote get-url origin) -ne $remote) {
  throw 'Unexpected repository at the scheduled checkout path'
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\watch.mjs') -Destination $watcher
$arguments = '"{0}" --git "{1}"' -f $watcher, $git
$action = New-ScheduledTaskAction -Execute $node -Argument $arguments -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At '05:17'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Description 'Read-only Paseo merge preview and Relay Desk visual checks' -Action $action -Settings $settings -Trigger $trigger -Principal $principal -Force | Out-Null
Get-ScheduledTaskInfo -TaskName $name | Select-Object TaskName, NextRunTime
