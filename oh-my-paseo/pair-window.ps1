param([switch]$Check)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$info = [Console]::In.ReadToEnd() | ConvertFrom-Json
$stream = [System.IO.MemoryStream]::new([Convert]::FromBase64String($info.image))
$image = [System.Drawing.Image]::FromStream($stream)
$dialog = [System.Windows.Forms.Form]::new()
try {
    $dialog.Text = 'Oh My Paseo   |   连接工作机'
    $dialog.StartPosition = 'CenterScreen'
    $dialog.FormBorderStyle = 'FixedDialog'
    $dialog.MaximizeBox = $false
    $dialog.BackColor = [System.Drawing.Color]::White
    $dialog.ClientSize = [System.Drawing.Size]::new(488, 600)
    $dialog.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 15, [System.Drawing.GraphicsUnit]::Pixel)

    function Add-OhMyPaseoLabel([string]$Text, [int]$Y) {
        $label = [System.Windows.Forms.Label]::new()
        $label.Text = $Text
        $label.TextAlign = 'MiddleCenter'
        $label.SetBounds(8, $Y, 472, 27)
        $dialog.Controls.Add($label)
    }

    Add-OhMyPaseoLabel "手机扫码，确认域名为 $($info.host) 后连接" 12
    $picture = [System.Windows.Forms.PictureBox]::new()
    $picture.SetBounds(32, 40, 424, 400)
    $picture.SizeMode = 'CenterImage'
    if ($image.Width -gt 400) { $picture.SizeMode = 'Zoom' }
    $picture.Image = $image
    $dialog.Controls.Add($picture)
    Add-OhMyPaseoLabel '电脑首次使用时选择 Direct connection，输入下方密码' 440
    $pass = [System.Windows.Forms.TextBox]::new()
    $pass.ReadOnly = $true
    $pass.BackColor = [System.Drawing.Color]::WhiteSmoke
    $pass.TextAlign = 'Center'
    $pass.Font = [System.Drawing.Font]::new('Consolas', 23, [System.Drawing.GraphicsUnit]::Pixel)
    $pass.SetBounds(63,478,362,38)
    $pass.Text = if ($info.password) { $info.password } else { '使用自行设置的密码' }
    $dialog.Controls.Add($pass)
    Add-OhMyPaseoLabel '配对信息仅供本人使用，请勿截图或转发。' 522
    $done = [System.Windows.Forms.Button]::new()
    $done.Text = '关闭配对窗口'
    $done.SetBounds(164, 550, 160, 36)
    $done.DialogResult = 'OK'
    $dialog.Controls.Add($done)
    $dialog.CancelButton = $done
    if ($Check) {
        if ($image.Width -lt 250 -or $image.Width -ne $image.Height -or $dialog.Controls.Count -ne 6) {
            throw 'Invalid QR layout'
        }
        return
    }
    [void]$dialog.ShowDialog()
} finally {
    $dialog.Dispose()
    $image.Dispose()
    $stream.Dispose()
}
