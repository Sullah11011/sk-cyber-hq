$Host.UI.RawUI.WindowTitle = "SK Cyber HQ - MongoDB password"
Write-Host ""
Write-Host "  SK Cyber HQ: save the MongoDB password" -ForegroundColor Cyan
Write-Host "  1. In the MongoDB page in Claude's browser, click 'Copy' next to the password."
Write-Host "  2. Click in this window, press Ctrl+V, then Enter."
Write-Host "     (Nothing shows while you paste. That's normal.)"
Write-Host ""
$secure = Read-Host "  Password" -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
$flag = Join-Path $PSScriptRoot "..\.mongo-pw-status"
if (-not $plain) { Set-Content $flag "empty"; Write-Host "  Nothing was pasted. Close this window and tell Claude." -ForegroundColor Red; Read-Host "  Press Enter to close"; exit 1 }
$enc = [Uri]::EscapeDataString($plain)
$uri = "mongodb+srv://$user:$enc@$cluster/?retryWrites=true&w=majority&appName=Cluster0"
$envPath = Join-Path $PSScriptRoot "..\.env.local"
$lines = Get-Content $envPath
$found = $false
$lines = $lines | ForEach-Object { if ($_ -match '^MONGODB_URI=') { $found = $true; "MONGODB_URI=$uri" } else { $_ } }
if (-not $found) { $lines += "MONGODB_URI=$uri" }
Set-Content -Path $envPath -Value $lines
Set-Content $flag ("saved " + $plain.Length)
$plain = $null; $uri = $null
Write-Host ""
Write-Host "  Saved. Claude takes it from here. This window closes in 5 seconds." -ForegroundColor Green
Start-Sleep 5
