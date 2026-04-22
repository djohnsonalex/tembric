import type { ProviderAdapter, ProviderRegistry } from "./types.js";

export function createProviderRegistry(adapters: ProviderAdapter[]): ProviderRegistry {
  const adapterMap = new Map(adapters.map((adapter) => [adapter.provider, adapter]));

  return {
    get(provider: string): ProviderAdapter | undefined {
      return adapterMap.get(provider);
    }
  };
}
