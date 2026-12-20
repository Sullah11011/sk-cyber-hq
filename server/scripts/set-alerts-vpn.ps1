$Host.UI.RawUI.WindowTitle = "SK Cyber HQ - Telegram and VPN keys"
$ErrorActionPreference = "Continue"
$envPath = Join-Path $PSScriptRoot "..\.env.local"
$flag = Join-Path $PSScriptRoot "..\.alerts-vpn-status"
$status = @()

function Read-Secret($label) {
  $s = Read-Host "  $label" -AsSecureString
  return [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)).Trim()
}
function Set-EnvValue($name, $value) {
  $lines = @(Get-Content $envPath)
  $hit = $false
  $lines = $lines | ForEach-Object { if ($_ -match "^$name=") { $script:hit = $true; "$name=$value" } else { $_ } }
  if (-not ($lines -match "^$name=")) { $lines += "$name=$value" }
  Set-Content -Path $envPath -Value $lines
}

Write-Host ""
Write-Host "  SK Cyber HQ: Telegram alerts and VPN status" -ForegroundColor Cyan
Write-Host "  Paste each one with Ctrl+V, then Enter. Nothing shows while you paste. That's normal."
Write-Host "  To skip one, just press Enter."
Write-Host ""

# ---- Telegram ----
Write-Host "  TELEGRAM: the bot token from BotFather (looks like 123456789:ABC...)." -ForegroundColor Yellow
$tg = Read-Secret "Telegram bot token"
if ($tg) {
  if ($tg -notmatch '^\d{6,}:[A-Za-z0-9_-]{30,}$') {
    $status += "telegram=bad_format"
    Write-Host "  That doesn't look like a bot token. Skipping Telegram." -ForegroundColor Red
  } else {
    # This network can't reach Telegram, so the server checks the token after the deploy.
    Set-EnvValue "TELEGRAM_BOT_TOKEN" $tg
    $status += "telegram=saved"
    Write-Host "  Saved. Now open your new bot in Telegram on your phone and tap Start." -ForegroundColor Green
  }
} else { $status += "telegram=skipped" }
$tg = $null

Write-Host ""
# ---- Tailscale ----
Write-Host "  TAILSCALE: the OAuth client ID, then the client secret (starts with tskey-client-)." -ForegroundColor Yellow
$cid = Read-Secret "Tailscale client ID"
if ($cid) {
  $sec = Read-Secret "Tailscale client secret"
  try {
    $tok = Invoke-RestMethod -Method Post "https://api.tailscale.com/api/v2/oauth/token" -Body @{ client_id = $cid; client_secret = $sec } -TimeoutSec 15
    $d = Invoke-RestMethod "https://api.tailscale.com/api/v2/tailnet/-/devices" -Headers @{ Authorization = "Bearer $($tok.access_token)" } -TimeoutSec 15
    Set-EnvValue "TAILSCALE_OAUTH_CLIENT_ID" $cid
    Set-EnvValue "TAILSCALE_OAUTH_CLIENT_SECRET" $sec
    $status += "tailscale=saved"
    $status += "devices=$(@($d.devices).Count)"
    Write-Host "  Tailscale works. It sees $(@($d.devices).Count) device(s)." -ForegroundColor Green
  } catch {
    $status += "tailscale=rejected"
    Write-Host "  Tailscale didn't accept those, or the credential can't read devices. Tell Claude." -ForegroundColor Red
  }
  $sec = $null
} else { $status += "tailscale=skipped" }
$cid = $null

Set-EnvValue "APP_URL" "https://sk-cyber-hq.vercel.app"
Set-Content $flag ($status -join "`n")
Write-Host ""
Write-Host "  Done. Claude takes it from here. This window closes in 8 seconds." -ForegroundColor Green
Start-Sleep 8
