$ErrorActionPreference = 'Stop'
$raw = [Console]::In.ReadToEnd()
if ([string]::IsNullOrWhiteSpace($raw)) {
  Write-Output '{"decision":"ask"}'
  exit 0
}

try {
  $payload = $raw | ConvertFrom-Json
  $cmd = ([string]($payload.toolCall.args.CommandLine)).Trim()
  $bypass = [bool]($payload.toolCall.args.BypassSandbox)
} catch {
  Write-Output '{"decision":"ask"}'
  exit 0
}

# Note: Shell-pattern checks here are workflow convenience guardrails, NOT a security boundary.
# Actual enforcement relies on Antigravity sandbox and OS permissions.
$blockedPatterns = @(
  @{ Pattern = '(?i)\bgit\s+commit\b'; Reason = 'Blocked by workspace guardrail: git commit requires explicit user authorization.' },
  @{ Pattern = '(?i)\bgit\s+push\b'; Reason = 'Blocked by workspace guardrail: git push requires explicit user authorization.' },
  @{ Pattern = '(?i)\bgit\s+reset\s+--hard\b'; Reason = 'Blocked by workspace guardrail: destructive git reset --hard is disallowed.' },
  @{ Pattern = '(?i)\bdrop\s+database\b'; Reason = 'Blocked by workspace guardrail: destructive DROP DATABASE is disallowed.' },
  @{ Pattern = '(?i)\brm\s+-rf\s+(/|~|\.\.)\b'; Reason = 'Blocked by workspace guardrail: destructive recursive delete outside target folder.' }
)

foreach ($rule in $blockedPatterns) {
  if ($cmd -match $rule.Pattern) {
    $out = @{
      decision = 'deny'
      reason   = $rule.Reason
    } | ConvertTo-Json -Compress
    Write-Output $out
    exit 0
  }
}

# Narrow auto-allow ONLY for sandboxed single-statement local check/build commands (no chaining/pipes/redirection).
$hasUnsafeShellOps = $cmd -match '[|&`$><\r\n]'
$safeSingleCheck = $cmd -match '^(Set-Location\s+(backend|frontend)\s*;\s*)?(npm\s+(test|run\s+(typecheck|lint|build|test:unit|test:db-guard))|git\s+(status|diff)(\s+--short)?)$'
if (-not $bypass -and -not $hasUnsafeShellOps -and $safeSingleCheck) {
  Write-Output '{"decision":"allow"}'
  exit 0
}

Write-Output '{"decision":"ask"}'
exit 0
