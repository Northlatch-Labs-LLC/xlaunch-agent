# Error handling

Two error kinds cross the public boundary: `RecoverableError` (retryable)
and `TerminalError` (final). Both are exported from `src/errors.js`.
Catch `TerminalError` last — it decides the process exit code.
