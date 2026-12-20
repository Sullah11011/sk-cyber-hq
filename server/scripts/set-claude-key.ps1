$Host.UI.RawUI.WindowTitle = "SK Cyber HQ - Claude API key"
Write-Host ""
Write-Host "  SK Cyber HQ: save the Claude API key" -ForegroundColor Cyan
Write-Host "  1. In the Claude Console (API keys page), click 'Create key', name it sk-cyber-hq, and copy the key it shows."
Write-Host "  2. Click in this window, press Ctrl+V, then Enter."
Write-Host "     (Nothing shows while you paste. That's normal.)"
Write-Host ""
$secure = Read-Host "  API key" -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
$flag = Join-Path $PSScriptRoot "..\.claude-key-status"
if (-not $plain.StartsWith("sk-ant-")) { Set-Content $flag "bad"; Write-Host "  That doesn't look like a Claude API key (should start with sk-ant-). Close this window and tell Claude." -ForegroundColor Red; Read-Host "  Press Enter to close"; exit 1 }
$envPath = Join-Path $PSScriptRoot "..\.env.local"
$lines = Get-Content $envPath
$found = $false
$lines = $lines | ForEach-Object { if ($_ -match '^ANTHROPIC_API_KEY=') { $found = $true; "ANTHROPIC_API_KEY=$plain" } else { $_ } }
if (-not $found) { $lines += "ANTHROPIC_API_KEY=$plain" }
Set-Content -Path $envPath -Value $lines
Set-Content $flag "saved"
$plain = $null
Write-Host ""
Write-Host "  Saved. Claude takes it from here. This window closes in 5 seconds." -ForegroundColor Green
Start-Sleep 5
