$ErrorActionPreference = 'SilentlyContinue'
$raw = [Console]::In.ReadToEnd()
if (-not [string]::IsNullOrWhiteSpace($raw)) {
  try {
    $payload = $raw | ConvertFrom-Json
    $targetPath = [string]($payload.toolCall.args.Path)
    if ($targetPath) {
      $flags = @()
      $leaf = Split-Path -Path $targetPath -Leaf
      if ($leaf -eq '.env' -or ($leaf -like '.env.*' -and $leaf -ne '.env.example')) {
        $flags += 'ENV_FILE_WRITE'
      }
      if (Test-Path $targetPath) {
        $content = Get-Content -Path $targetPath -Raw
        if ($targetPath -match '\.(ts|tsx|js|jsx)$' -and $content -match '\bdebugger\s*;?') {
          $flags += 'DEBUGGER_STATEMENT'
        }
        if ($targetPath -match '\\backend\\src\\.*\.ts$' -and $content -match '\bconsole\.log\(') {
          $flags += 'BACKEND_CONSOLE_LOG'
        }
      }
      $flagText = if ($flags.Count -gt 0) { ($flags -join ',') } else { 'OK' }
      $stamp = (Get-Date).ToString('o')
      $entry = "$stamp`t$($payload.toolCall.name)`t$flagText`t$targetPath"
      Add-Content -Path (Join-Path $PSScriptRoot 'edit-audit.log') -Value $entry
    }
  } catch {}
}
Write-Output '{}'
exit 0
