# The desktop and Start menu must agree before Windows launches the single-instance app.
$ErrorActionPreference = 'Stop'

function Set-OhMyPaseoShortcuts($Shell, [string[]]$Folders, [string]$Executable, [int]$Revision) {
    # Validate both destinations before modifying either. Keep unrelated shortcuts intact.
    $shortcuts = foreach ($folder in $Folders | Select-Object -Unique) {
        $link = Join-Path $folder 'Oh My Paseo.lnk'
        $shortcut = $Shell.CreateShortcut($link)
        if (Test-Path -LiteralPath $link) {
            $known = $shortcut.Description -match '^Oh My Paseo( portable R[1-9]\d*)?$'
            if (!$known -or $shortcut.Arguments -or (Split-Path -Leaf $shortcut.TargetPath) -ne 'Oh My Paseo.exe') {
                throw "已有其他程序使用这个快捷方式，未修改。$link"
            }
        }
        $shortcut
    }

    foreach ($shortcut in $shortcuts) {
        $shortcut.TargetPath = $Executable
        $shortcut.WorkingDirectory = Split-Path -Parent $Executable
        $shortcut.Arguments = ''
        $shortcut.Description = "Oh My Paseo portable R$Revision"
        $shortcut.IconLocation = "$Executable,0"
        $shortcut.Save()
        $saved = $Shell.CreateShortcut($shortcut.FullName)
        if ($saved.TargetPath -ne $Executable -or $saved.Arguments) {
            throw "未能保存快捷方式。$($shortcut.FullName)"
        }
    }
}

function Get-OhMyPaseoDailyWindow {
    Get-Process -Name 'Oh My Paseo' -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -notmatch ' · Preview [0-9a-f]{6}$' } |
        Select-Object -First 1
}

function Open-OhMyPaseoVersion($Shell, [string]$Executable, [int]$Revision) {
    $title = "Oh My Paseo R$Revision"
    while ($window = Get-OhMyPaseoDailyWindow) {
        if ($window.Path -eq $Executable) {
            [void]$Shell.AppActivate($window.Id)
            return
        }
        # Never force a running client to quit. It may own the user's live daemon.
        $message = "桌面和开始菜单已切到 $title，但旧版窗口仍在运行。"
        $message += [Environment]::NewLine + [Environment]::NewLine
        $message += "请等任务结束，正常退出旧版，再点「重试」打开新版。点「取消」保留当前窗口，下次从快捷方式启动新版。"
        if ($Shell.Popup($message, 0, $title, 0x35) -ne 4) { return }
    }

    Remove-Item Env:OH_MY_PASEO_PREVIEW,Env:PASEO_ELECTRON_USER_DATA_DIR,Env:PASEO_HOME,Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
    $process = Start-Process -FilePath $Executable -WorkingDirectory (Split-Path -Parent $Executable) -WindowStyle Normal -PassThru
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        Start-Sleep -Milliseconds 250
        $process.Refresh()
        if ($process.HasExited) { break }
        if ($process.MainWindowHandle -ne 0) { return }
    }
    [void]$Shell.Popup("快捷方式已更新，但还未确认 $title 窗口。请确认旧版已退出，再从桌面启动。", 0, $title, 0x30)
}

if ($MyInvocation.InvocationName -eq '.') { return }
$exe = (Get-Item -LiteralPath (Join-Path $PSScriptRoot 'Oh My Paseo.exe')).FullName
$info = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'oh-my-paseo.json') -Raw | ConvertFrom-Json
if ($info.product -ne 'Oh My Paseo' -or $info.revision -notmatch '^[1-9]\d*$' -or
    !(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'resources\app.asar') -PathType Leaf)) {
    throw '请先完整解压 Oh My Paseo 的 Windows 安装包。'
}
$shell = New-Object -ComObject WScript.Shell
$folders = @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs'))
Set-OhMyPaseoShortcuts $shell $folders $exe $info.revision
Open-OhMyPaseoVersion $shell $exe $info.revision
