export type ResourceState<T> = {
  data: T;
  status: "idle" | "loading" | "ready" | "stale" | "error";
  error: string;
  checkedAt: number | null;
};
/** `checkedAt` marks `initial` as real data that was already read elsewhere. */
export function createResource<T>(
  initial: T,
  loader: () => Promise<T>,
  checkedAt: number | null = null,
) {
  let state: ResourceState<T> = {
      data: initial,
      status: checkedAt === null ? "idle" : "ready",
      error: "",
      checkedAt,
    },
    revision = 0,
    inFlight: Promise<void> | null = null,
    outdated = false;
  const listeners = new Set<() => void>();
  const publish = (next: ResourceState<T>) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  async function run(): Promise<void> {
    do {
      outdated = false;
      const started = revision;
      publish({ ...state, status: "loading", error: "" });
      try {
        // An async call, so that even a loader that throws at once ends later.
        const data = await (async () => loader())();
        if (revision === started)
          publish({ data, status: "ready", error: "", checkedAt: Date.now() });
      } catch (error) {
        if (revision === started)
          publish({
            ...state,
            status: state.checkedAt === null ? "error" : "stale",
            error:
              error instanceof Error ? error.message : "No se pudo actualizar.",
          });
      }
    } while (outdated);
    inFlight = null;
  }
  /** Reads the data, or joins the read that is already running. */
  function load(): Promise<void> {
    inFlight ??= run();
    return inFlight;
  }
  /**
   * Reads the data after something changed it. A read that is already running
   * may have started before the change, so it is dropped and made again.
   */
  function refresh(): Promise<void> {
    if (inFlight) {
      outdated = true;
      revision++;
    }
    return load();
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load,
    refresh,
    setData: (data: T) => {
      revision++;
      publish({ data, status: "ready", error: "", checkedAt: Date.now() });
    },
  };
}
