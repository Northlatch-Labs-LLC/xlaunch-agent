# Config ops

config/settings.json is the gateway runtime settings file. Changes land as
single-purpose commits so a bad rollout can be reverted by hash. Never commit
local debugging leftovers (devTools keys, .orig backups); they are reviewed
out on sight.
