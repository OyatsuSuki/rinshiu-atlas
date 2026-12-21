// The Node test environment has no workerd module. Supply only its base class.
export class DurableObject {
  constructor(
    protected ctx: unknown,
    protected env: unknown,
  ) {}
}

/** Storage and namespaces good enough for the limiter: one object per name, one call at a time. */
export function memoryNamespace<T>(Type: new (ctx: never, env: never) => T) {
  const objects = new Map<string, T>();
  return {
    getByName(name: string) {
      if (!objects.has(name)) {
        const data = new Map<string, unknown>();
        const storage = {
          get: async (key: string) => data.get(key),
          put: async (key: string, value: unknown) => void data.set(key, value),
          setAlarm: async () => {},
          deleteAll: async () => data.clear(),
        };
        objects.set(name, new Type({ storage } as never, {} as never));
      }
      return objects.get(name)!;
    },
  };
}
