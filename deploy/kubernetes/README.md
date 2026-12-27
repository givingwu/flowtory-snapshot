# Kubernetes / Kubernetes 部署

The checked-in files are deployment definitions, not evidence of a running cluster. `render` is local and safe to inspect; only `apply` changes a cluster. 当前仅提供部署文件及离线验证，不声称已经部署到任何集群。

## 1. Render and validate / 渲染并检查

Requires kubectl with built-in Kustomize. No kubeconfig change or live API call is needed to render:

```sh
./scripts/k8s.sh render > /tmp/flowtory.yaml
```

Override the image, namespace and externally visible origin when rendering:

```sh
FLOWTORY_IMAGE=registry.example.com/team/flowtory:reviewed-version \
FLOWTORY_NAMESPACE=flowtory \
FLOWTORY_PUBLIC_ORIGIN=https://flowtory.example.com \
./scripts/k8s.sh render > /tmp/flowtory.yaml
```

These are placeholders for your own registry and domain. 渲染结果需要审阅，示例地址并不是已经发布的镜像或服务。

Validate the rendered resources against Kubernetes schemas, for example with kubeconform:

```sh
kubeconform -strict -summary /tmp/flowtory.yaml
```

`ingress.example.yaml`, backup/restore Jobs and the backup PVC are intentionally excluded from the default Kustomization. Configure and validate them separately before use.

## 2. Build an image / 准备镜像

Use the repository Dockerfile. Publish to a registry you control and choose the architecture your cluster uses:

```sh
./scripts/build-image.sh \
  --tag registry.example.com/team/flowtory:reviewed-version
# Publish the reviewed image separately when authorized.
```

Use an immutable digest for production when possible. Private registries need an imagePullSecret added to the Deployment by the operator. The script does not create registry accounts or credentials.

## 3. Apply when ready / 确认后再部署

Check your kubectl context yourself. This command performs the actual deployment:

```sh
FLOWTORY_IMAGE=registry.example.com/team/flowtory:reviewed-version \
./scripts/k8s.sh apply
```

The script waits for rollout readiness. It does not create Ingress, delete PVCs, perform rollbacks, or start business workflows. `apply` requires an explicitly provided image reference.

Default access is through port-forward:

```sh
kubectl -n flowtory port-forward service/flowtory 4173:4173
kubectl -n flowtory exec deployment/flowtory -- cat /data/state/operator-token
```

Open http://127.0.0.1:4173 and sign in. Authenticate your chosen runtime inside the Pod:

```sh
kubectl -n flowtory exec -it deployment/flowtory -- codex login --device-auth
# Or:
kubectl -n flowtory exec -it deployment/flowtory -- claude auth login
```

For Ingress, set the application public origin to the exact HTTPS origin, configure your actual IngressClass/domain/TLS Secret in the example, and apply it explicitly. Preserve Host and disable SSE buffering. Do not expose plaintext HTTP publicly.

## 4. Storage and upgrades / 存储与升级

- **One replica only.** SQLite, local checkouts and runtime account state have a single writer. The Deployment uses `Recreate`; upgrades have a short outage. Do not add an HPA or increase replicas.
- Application files live under a private `/data/state` directory, rather than the PVC root. This avoids treating filesystem metadata such as `lost+found` as application data; backup/restore examples target only that state directory.
- PVCs request **10 GiB data** and **2 GiB runtime home** from the cluster's default StorageClass. Select a block/local class that supports reliable POSIX/SQLite locks and permits UID/GID 1000; edit the PVC size/class before deployment. A missing StorageClass leaves the Pod Pending.
- The Pod has no Kubernetes service-account token, no added Linux capabilities, no privilege escalation, a read-only root filesystem and a private `/tmp` emptyDir. Model/runtime code still needs network access to configured providers.
- The container's Node-based health check uses the configured public Host. Readiness, startup and liveness checks use that same probe without exposing credentials.
- Remote Git sources work without host mounts. For existing local repositories, explicitly add a project PVC and the required toolchain to a reviewed custom image; host filesystem paths do not exist inside the Pod.
- Keep an offline data backup and preserve runtime-home or plan to log in again before upgrades. Interrupted effects are not replayed on restart.

## 5. Backup and restore / 备份与恢复

The examples are manual Jobs with `backoffLimit: 0`; no CronJob automatically stops production work or retries an effect.

1. Finish/cancel active runs. Scale Flowtory to zero and wait for its Pod to exit:

   ```sh
   kubectl -n flowtory scale deployment/flowtory --replicas=0
   kubectl -n flowtory wait --for=delete pod -l app.kubernetes.io/name=flowtory --timeout=120s
   ```

2. Configure the namespace/image in `backup-job.example.yaml` and the storage class in `backup-pvc.example.yaml`. Apply them explicitly. The Job writes a private archive to the backup PVC and refuses an existing destination.
3. Wait for the Job to complete before scaling the service back to one. Preserve/export the backup volume using your storage provider. The archive contains private source and the operator token; runtime-home is a separate PVC.
4. Restore only trusted archives into a **new data PVC without a `/data/state` directory** while Flowtory is stopped. Configure `restore-job.example.yaml` to point to that PVC and the backup PVC. It refuses non-empty data and never starts a workflow.
5. After successful restore, point the Deployment to the restored data claim, start one replica and inspect history. Preserve `/data` and any external project mount paths for Git worktree references.

Before repeating a Job, inspect its first result. Do not automatically delete a failed Job or overwrite the archive to retry. Rehearse backup/restore using disposable claims in your own storage environment.

## Verification boundary / 验证边界

The repository validates rendered base resources and optional examples against Kubernetes schemas. Docker acceptance validates the same runtime image's non-root process, authentication, actual execution, persistence, crash recovery and offline restore. Those checks do not substitute for an actual cluster's StorageClass, Ingress controller, registry access or provider authentication; those require environment-specific acceptance when you choose to deploy.

## User configuration / 用户配置

`./scripts/k8s.sh` reads the repository's private `.env`; exported variables take precedence.
`FLOWTORY_PORT` configures the application and container port. `FLOWTORY_HTTP_PORT`
configures the Service port (defaults to `FLOWTORY_PORT`). `FLOWTORY_PUBLIC_ORIGIN`
sets the externally visible origin. `FLOWTORY_MAX_CONCURRENT_RUNS`, `FLOWTORY_IMAGE`
and `FLOWTORY_NAMESPACE` can also be overridden. The default image tag follows
`package.json` version; apply still requires an explicit published `FLOWTORY_IMAGE`.
For PVC sizes, StorageClass, resource limits and Ingress, edit a private copy of
these manifests or use a Kustomize overlay. One replica and Recreate remain required.
