$Host.UI.RawUI.WindowTitle = "SK Cyber HQ - Gemini key"
Write-Host ""
Write-Host "  SK Cyber HQ: save the free Gemini API key" -ForegroundColor Cyan
Write-Host "  1. In Google AI Studio (API keys page), copy the key named sk-cyber-hq. It starts with AIza."
Write-Host "  2. Click in this window, press Ctrl+V, then Enter."
Write-Host "     (Nothing shows while you paste. That's normal.)"
Write-Host ""
$secure = Read-Host "  Gemini key" -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
$flag = Join-Path $PSScriptRoot "..\.gemini-key-status"
if (-not $plain.StartsWith("AIza") -and -not $plain.StartsWith("AQ.")) { Set-Content $flag "bad"; Write-Host "  That doesn't look like a Gemini key (should start with AIza). Close this window and tell Claude." -ForegroundColor Red; Read-Host "  Press Enter to close"; exit 1 }
$envPath = Join-Path $PSScriptRoot "..\.env.local"
$set = @{ "GEMINI_API_KEY" = $plain; "GEMINI_MODEL" = "gemini-2.5-flash"; "FORCE_BRAIN" = "gemini" }
$lines = @(Get-Content $envPath)
foreach ($k in $set.Keys) {
  $hit = $false
  $lines = $lines | ForEach-Object { if ($_ -match "^$k=") { $hit = $true; "$k=$($set[$k])" } else { $_ } }
  if (-not $hit) { $lines += "$k=$($set[$k])" }
}
Set-Content -Path $envPath -Value $lines
Set-Content $flag "saved"
$plain = $null
Write-Host ""
Write-Host "  Saved. Claude takes it from here. This window closes in 5 seconds." -ForegroundColor Green
Start-Sleep 5
