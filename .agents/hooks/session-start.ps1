$result = @{
  injectSteps = @(
    @{
      systemMessage = @{
        systemMessage = 'Workspace invariants active (AGENTS.md + Incubyte Bee .agents/skills): vertical slices, RED-GREEN-REFACTOR TDD, PostgreSQL transactional row locking, and no unauthorized git commits.'
      }
    }
  )
} | ConvertTo-Json -Depth 5 -Compress
Write-Output $result
exit 0
