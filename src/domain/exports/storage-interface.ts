export interface ExportStorageAdapter {
  put(fileKey: string, utf8Content: string): Promise<void>;
  get(fileKey: string): Promise<string | null>;
  delete(fileKey: string): Promise<void>;
}

export class MemoryExportStorageAdapter implements ExportStorageAdapter {
  public shouldFailWrites = false;
  private readonly files = new Map<string, string>();

  async put(fileKey: string, utf8Content: string): Promise<void> {
    if (this.shouldFailWrites) {
      throw new Error('Simulated export storage write failure');
    }
    this.files.set(fileKey, utf8Content);
  }

  async get(fileKey: string): Promise<string | null> {
    return this.files.get(fileKey) ?? null;
  }

  async delete(fileKey: string): Promise<void> {
    this.files.delete(fileKey);
  }
}

let testStorageOverride: ExportStorageAdapter | null = null;
let defaultStorageFactory: (() => ExportStorageAdapter) | null = null;
let fallbackMemoryStorage: MemoryExportStorageAdapter | null = null;

export function registerDefaultExportStorageFactory(factory: () => ExportStorageAdapter): void {
  defaultStorageFactory = factory;
}

export function setExportStorageForTests(adapter: ExportStorageAdapter | null): void {
  testStorageOverride = adapter;
}

export function getExportStorage(): ExportStorageAdapter {
  if (testStorageOverride) {
    return testStorageOverride;
  }
  if (defaultStorageFactory) {
    return defaultStorageFactory();
  }
  if (!fallbackMemoryStorage) {
    fallbackMemoryStorage = new MemoryExportStorageAdapter();
  }
  return fallbackMemoryStorage;
}
