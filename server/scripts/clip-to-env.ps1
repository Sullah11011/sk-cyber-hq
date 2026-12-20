param([Parameter(Mandatory)][string]$Name, [string]$MustStartWith = "")
# Saves the clipboard into .env.local under $Name without printing it, then clears the clipboard.
$v = (Get-Clipboard -Raw).Trim()
if (-not $v) { "clipboard empty"; exit 1 }
if ($MustStartWith -and -not $v.StartsWith($MustStartWith)) { "clipboard does not look right (expected $MustStartWith...)"; exit 1 }
$envPath = Join-Path $PSScriptRoot "..\.env.local"
$lines = @(Get-Content $envPath)
if ($lines -match "^$Name=") { $lines = $lines | ForEach-Object { if ($_ -match "^$Name=") { "$Name=$v" } else { $_ } } } else { $lines += "$Name=$v" }
Set-Content -Path $envPath -Value $lines
Set-Clipboard -Value " "
"$Name saved ($($v.Length) chars)"
