# Builds ChristmasArena-Setup.exe (only the C# compiler bundled with Windows is needed)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Add-Type -AssemblyName System.Drawing

if (-not (Test-Path app.ico)) {
    $bmp = New-Object System.Drawing.Bitmap 256, 256
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(193, 18, 31))), 8, 8, 240, 240)
    $g.FillPolygon([System.Drawing.Brushes]::White, @(
        (New-Object System.Drawing.Point 128, 40), (New-Object System.Drawing.Point 196, 150), (New-Object System.Drawing.Point 60, 150)))
    $g.FillEllipse([System.Drawing.Brushes]::White, 112, 24, 32, 32)
    $g.FillRectangle([System.Drawing.Brushes]::White, 50, 150, 156, 26)
    $g.FillEllipse([System.Drawing.Brushes]::White, 70, 170, 116, 66)
    $g.Dispose()
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $png = $ms.ToArray()
    $fs = [System.IO.File]::Create((Join-Path $PSScriptRoot 'app.ico'))
    $w = New-Object System.IO.BinaryWriter $fs
    $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]1)
    $w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0)
    $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$png.Length); $w.Write([uint32]22)
    $w.Write($png); $w.Close()
}

$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /optimize+ /out:ChristmasArena-Setup.exe /win32icon:app.ico /codepage:65001 `
    /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:Microsoft.CSharp.dll `
    Setup.cs
if ($LASTEXITCODE -ne 0) { throw "Build failed" }
Write-Host "Done: $PSScriptRoot\ChristmasArena-Setup.exe"
