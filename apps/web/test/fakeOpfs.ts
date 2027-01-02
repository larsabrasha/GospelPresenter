// A browser's private storage (OPFS) and its Web Locks in memory, as far as the kept videos use them: folders, files,
// one synchronous handle at a time on each, moving, and a disk that can be full.

class FakeFile {
  readonly kind = 'file';
  bytes = new Uint8Array();
  open = false;
  constructor(
    private disk: Disk,
    public name: string,
    private parent: FakeFolder,
  ) {}

  async getFile() {
    if (this.parent.entriesByName.get(this.name) !== this) throw new DOMException('gone', 'NotFoundError');
    return new Blob([this.bytes]);
  }

  async createSyncAccessHandle() {
    if (this.open) throw new DOMException('held', 'NoModificationAllowedError');
    this.open = true;
    return {
      read: (buffer: Uint8Array, { at }: { at: number }) => {
        const part = this.bytes.subarray(at, at + buffer.length);
        buffer.set(part);
        return part.length;
      },
      write: (data: Uint8Array, { at }: { at: number }) => {
        if (this.disk.used() + data.length > this.disk.room) throw new DOMException('full', 'QuotaExceededError');
        const next = new Uint8Array(Math.max(this.bytes.length, at + data.length));
        next.set(this.bytes);
        next.set(data, at);
        this.bytes = next;
        return data.length;
      },
      truncate: (size: number) => void (this.bytes = this.bytes.slice(0, size)),
      getSize: () => this.bytes.length,
      flush: () => {},
      close: () => void (this.open = false),
    };
  }

  async move(folder: FakeFolder, name: string) {
    if (this.open) throw new DOMException('held', 'NoModificationAllowedError');
    this.parent.entriesByName.delete(this.name);
    this.parent = folder;
    this.name = name;
    folder.entriesByName.set(name, this);
  }
}

class FakeFolder {
  readonly kind = 'directory';
  entriesByName = new Map<string, FakeFile | FakeFolder>();
  constructor(private disk: Disk) {}

  async getDirectoryHandle(name: string, { create = false } = {}) {
    if (this.disk.failing === name) {
      this.disk.failing = null;
      throw new DOMException(name, 'UnknownError');
    }
    return this.get(name, create, () => new FakeFolder(this.disk)) as FakeFolder;
  }

  async getFileHandle(name: string, { create = false } = {}) {
    return this.get(name, create, () => new FakeFile(this.disk, name, this)) as FakeFile;
  }

  private get(name: string, create: boolean, make: () => FakeFile | FakeFolder) {
    if (!this.entriesByName.has(name)) {
      if (!create) throw new DOMException(name, 'NotFoundError');
      this.entriesByName.set(name, make());
    }
    return this.entriesByName.get(name)!;
  }

  async removeEntry(name: string) {
    const entry = this.entriesByName.get(name);
    if (!entry) throw new DOMException(name, 'NotFoundError');
    if (entry instanceof FakeFolder ? entry.entriesByName.size : entry.open) throw new DOMException(name, 'InvalidModificationError');
    this.entriesByName.delete(name);
  }

  async *entries() {
    yield* this.entriesByName;
  }

  async *keys() {
    yield* this.entriesByName.keys();
  }

  /** Puts a file here, as an earlier run of the app left it. */
  async put(name: string, bytes: Uint8Array<ArrayBuffer>) {
    (await this.getFileHandle(name, { create: true })).bytes = bytes;
  }

  size(): number {
    return [...this.entriesByName.values()].reduce((n, e) => n + (e instanceof FakeFolder ? e.size() : e.bytes.length), 0);
  }

  /** The files below here with their sizes, as `folder/file`. */
  list(path = ''): Record<string, number> {
    return Object.fromEntries(
      [...this.entriesByName].toSorted(([a], [b]) => a.localeCompare(b)).flatMap(([name, e]) => (e instanceof FakeFolder ? Object.entries(e.list(`${path}${name}/`)) : [[path + name, e.bytes.length]])),
    );
  }
}

/** The disk: its root folder, and how many bytes it has room for. */
export class Disk {
  room = Infinity;
  /** A folder that cannot be read the next time it is asked for, though it is there. */
  failing: string | null = null;
  root = new FakeFolder(this);
  used = () => this.root.size();
}

/** Web Locks as far as they are used here: shared and exclusive, waiting or not, and what is held. */
export class FakeLocks {
  held: { name: string; mode: 'shared' | 'exclusive'; clientId: string }[] = [];

  async request<T>(name: string, options: LockOptions | ((lock: Lock | null) => T), fn?: (lock: Lock | null) => T): Promise<Awaited<T>> {
    const { mode = 'exclusive', ifAvailable = false } = typeof options === 'function' ? {} : options;
    const run = typeof options === 'function' ? options : fn!;
    const taken = () => this.held.some((l) => l.name === name && (mode === 'exclusive' || l.mode === 'exclusive'));
    if (taken() && ifAvailable) return await run(null);
    while (taken()) await new Promise((r) => setTimeout(r));
    const lock = { name, mode, clientId: 'here' };
    this.held.push(lock);
    try {
      return await run(lock);
    } finally {
      this.held.splice(this.held.indexOf(lock), 1);
    }
  }

  async query() {
    return { held: this.held, pending: [] };
  }
}
