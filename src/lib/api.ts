import i18n from "@/i18n";
/** Same-origin API client. POST requests are never automatically retried. */
export async function api<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const requestSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
    : AbortSignal.timeout(15000);
  let token: string | undefined;
  if (body !== undefined) {
    const session = await fetch("/api/session", { signal: requestSignal });
    if (!session.ok) throw Error(i18n.t("common.api.sessionFailed"));
    token = (await session.json()).token;
  }
  const response = await fetch(url, {
    signal: requestSignal,
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Flowcraft-Token": token || "",
          },
          body: JSON.stringify(body),
        }),
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error || i18n.t("common.api.requestFailed", { status: response.status }));
  return data as T;
}
