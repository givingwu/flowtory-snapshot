# Security

Flowtory is a single-operator engineering service. Native mode listens on loopback by default. Network mode requires a private access-token file; non-local public origins require HTTPS. Docker publishes only to host loopback unless you explicitly change it. Use an SSH tunnel or a trusted TLS reverse proxy.

Authentication protects access to the workbench. It does **not** isolate one workflow from another tenant, sandbox arbitrary commands, or make untrusted project code safe. Commands, Skills and MCP servers execute with the service account's permissions. Use a dedicated account, scoped credentials and trusted workflows. Never mount the host Docker socket or an entire home directory into the container.

AI repository tools are scoped to the checkout. Read-only agents cannot execute command/MCP Skills or invoke mutating/unclassified MCP tools through the AI gateway. External effects use separate operation approvals. MCP read-only annotations are provider declarations, not a security proof.

Approvals bind the operation, revision and code snapshot. Evidence is downgraded when snapshots or artifacts no longer match. Cancelled, interrupted or unknown external operations are never automatically retried. Explicit reconciliation queries the existing external identity.

Do not include secrets in URLs, argv arrays, workflows, bundles, Git commits or public issues. Use environment-variable references or runtime credential stores. Acceptance commands do not inherit AI API keys by default. Home directories and explicitly configured tools can still access the credentials belonging to their OS account.

The data volume contains private source, logs, artifacts and the operator token. The runtime-home volume contains CLI authentication. Keep both private. Back up with the offline deployment script and preserve external source repositories. Restore accepts only an empty data volume; use trusted archives you produced yourself.

Sessions expire after 12 hours and are invalidated by a restart. Rotate the operator token by stopping the service, securely replacing `/data/operator-token` with a new random value of at least 32 characters (mode `0600`), then starting it again. Never paste tokens into issue reports.

Report vulnerabilities privately through GitHub private vulnerability reporting for `givingwu/flowtory-snapshot` when available. If that channel is unavailable, open an issue requesting a private contact without disclosing exploit details or credentials. There is no guaranteed security support SLA.
