$Host.UI.RawUI.WindowTitle = "SK Cyber HQ - Groq key"
Write-Host ""
Write-Host "  SK Cyber HQ: save the free Groq API key (backup brain)" -ForegroundColor Cyan
Write-Host "  1. In the Groq console (API Keys), click Create API Key, name it sk-cyber-hq, copy the key. It starts with gsk_."
Write-Host "  2. Click in this window, press Ctrl+V, then Enter."
Write-Host "     (Nothing shows while you paste. That's normal.)"
Write-Host ""
$secure = Read-Host "  Groq key" -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
$flag = Join-Path $PSScriptRoot "..\.groq-key-status"
if (-not $plain.StartsWith("gsk_")) { Set-Content $flag "bad"; Write-Host "  That doesn't look like a Groq key (should start with gsk_). Close this window and tell Claude." -ForegroundColor Red; Read-Host "  Press Enter to close"; exit 1 }
$envPath = Join-Path $PSScriptRoot "..\.env.local"
$lines = @(Get-Content $envPath)
$hit = $false
$lines = $lines | ForEach-Object { if ($_ -match "^GROQ_API_KEY=") { $hit = $true; "GROQ_API_KEY=$plain" } else { $_ } }
if (-not $hit) { $lines += "GROQ_API_KEY=$plain" }
Set-Content -Path $envPath -Value $lines
Set-Content $flag "saved"
$plain = $null
Write-Host ""
Write-Host "  Saved. Claude takes it from here. This window closes in 5 seconds." -ForegroundColor Green
Start-Sleep 5
