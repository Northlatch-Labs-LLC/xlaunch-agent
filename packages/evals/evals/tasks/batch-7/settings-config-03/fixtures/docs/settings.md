# Settings reference

Every settings key, its environment variable, and its value per config file.
The table's column order is part of the contract; new rows go at the bottom.

| Setting | Env variable | default.json | production.json | Description |
| --- | --- | --- | --- | --- |
| server.port | GATEWAY_PORT | 8080 | 8443 | Port the gateway listens on. |
| featureFlags.asyncIngest | FEATURE_ASYNC_INGEST | false | true | Ingest batches off the hot path. |
