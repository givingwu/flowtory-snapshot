import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { api } from "@/lib/api";
import { loadStore, type Store, StoreSchema } from "@/lib/workflow-model";
export function useServiceState() {
  const { t } = useTranslation();

  const [store, setLocal] = useState<Store>(loadStore),
    [persistenceError, setPersistenceError] = useState(""),
    [ready, setReady] = useState(false),
    [legacyAvailable, setLegacyAvailable] = useState(false);
  const revision = useRef(0),
    chain = useRef(Promise.resolve()),
    hydrated = useRef(false),
    currentStore = useRef(store),
    blocked = useRef(false);
  currentStore.current = store;
  const query = useQuery({
    queryKey: ["studio", "service-state"],
    queryFn: () =>
      api<{
        value: Store;
        revision: number;
      }>("/api/v1/state"),
    retry: 1,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (query.data && !hydrated.current) {
      hydrated.current = true;
      revision.current = query.data.revision;
      const value = StoreSchema.parse(query.data.value);
      setLegacyAvailable(
        !!localStorage.getItem("flowtory.studio.v2") &&
          loadStore().projects.length > 0 &&
          value.projects.length === 0,
      );
      setLocal(value);
      setReady(true);
    }
  }, [query.data]);
  function setStore(next: Store | ((value: Store) => Store)) {
    if (!hydrated.current) {
      setPersistenceError(t("app.connection.connectTheLocalServiceBeforeChangingConfiguration"));
      return Promise.resolve(false);
    }
    const parsed = StoreSchema.parse(
      typeof next === "function" ? next(currentStore.current) : next,
    );
    const previous = currentStore.current;
    const roster = (s: Store) => JSON.stringify(s.agents.filter((a) => !a.archived));
    if (roster(previous) !== roster(parsed)) {
      for (const flow of parsed.flows) {
        if (!flow.react || flow.adoptedFromRunId || flow.lifecycle === "draft") continue;
        const prior = previous.flows.find((f) => f.id === flow.id);
        if (prior) flow.version = Math.max(flow.version, prior.version + 1);
      }
    }
    currentStore.current = parsed;
    setLocal(parsed);
    chain.current = chain.current.then(async () => {
      if (blocked.current) return;
      try {
        const result = await api<{
          revision: number;
        }>("/api/v1/state", {
          state: parsed,
          expectedRevision: revision.current,
        });
        revision.current = result.revision;
        setPersistenceError("");
      } catch (e) {
        blocked.current = true;
        setPersistenceError((e as Error).message);
      }
    });
    return chain.current.then(() => !blocked.current);
  }
  function importLocal() {
    const local = loadStore();
    setStore((current) => ({
      ...current,
      projects: local.projects,
      flows: local.flows,
      agents: local.agents,
      mcpServers: local.mcpServers,
    }));
    setLegacyAvailable(false);
  }
  return {
    store,
    setStore,
    ready,
    persistenceError,
    legacyAvailable,
    importLocal,
    connectionError: query.error?.message || "",
  };
}
export function useRunEvents(id: string, enabled: boolean) {
  const client = useQueryClient(),
    cursor = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!enabled || !id) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    let stream: EventSource;
    const connect = () => {
      stream = new EventSource("/api/v1/runs/" + id + "/events?after=" + (cursor.current[id] || 0));
      stream.addEventListener("run-event", (event) => {
        const data = JSON.parse((event as MessageEvent).data) as {
          seq: number;
        };
        if (data.seq <= (cursor.current[id] || 0)) return;
        cursor.current[id] = data.seq;
        void client.invalidateQueries({ queryKey: ["studio", "run", id] });
        void client.invalidateQueries({ queryKey: ["studio", "runs"] });
      });
      stream.onerror = () => {
        stream.close();
        if (!closed) timer = setTimeout(connect, 2000);
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      stream?.close();
    };
  }, [client, id, enabled]);
}
