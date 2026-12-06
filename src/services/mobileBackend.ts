import {
  CacheStats,
  EditParameters,
  FlagType,
  ImageAnalysisResult,
  ImportFailure,
  ImportProgressEvent,
  ImportResult,
  LibraryCounts,
  LibraryFilterType,
  Photo,
  PhotoMetadata,
  Preset,
  Project,
  SystemInfo,
  WorkerStatus
} from '../types/models';
import { analyzeBlobDeterministic } from './mobileAnalysisEngine';
import {
  extractBrowserExif,
  generateDerivativeSizes,
  generateMobileSampleBlobs,
  renderGradedBlob
} from './mobileRenderEngine';

const DB_NAME = 'afro_vision_mobile_db';
const DB_VERSION = 1;

const BUILT_IN_PRESETS: Array<{
  id: string;
  name: string;
  category: string;
  parameters: Partial<EditParameters>;
}> = [
  {
    id: 'preset_melanin_editorial',
    name: 'Rich Melanin Editorial',
    category: 'Melanin Studio',
    parameters: {
      exposure: 0.25,
      contrast: 14,
      highlights: -12,
      shadows: 22,
      whites: 6,
      blacks: -4,
      temperature: 12,
      tint: 4,
      vibrance: 12,
      saturation: 4,
      texture: 6,
      clarity: 4,
      dehaze: 4,
      sharpening: 15,
      skin_protection_enabled: 1
    }
  },
  {
    id: 'preset_golden_glow',
    name: 'Golden Hour Glow',
    category: 'Melanin Studio',
    parameters: {
      exposure: 0.35,
      contrast: 8,
      highlights: -18,
      shadows: 26,
      whites: 8,
      blacks: 2,
      temperature: 20,
      tint: 6,
      vibrance: 16,
      saturation: 6,
      texture: 2,
      clarity: 0,
      vignette: -12,
      skin_protection_enabled: 1
    }
  },
  {
    id: 'preset_deep_bronze',
    name: 'Deep Bronze Radiance',
    category: 'Melanin Studio',
    parameters: {
      exposure: 0.15,
      contrast: 16,
      highlights: -8,
      shadows: 30,
      whites: 10,
      blacks: 12,
      temperature: 8,
      tint: 2,
      vibrance: 10,
      saturation: 2,
      texture: 8,
      clarity: 6,
      dehaze: 6,
      skin_protection_enabled: 1
    }
  },
  {
    id: 'preset_soft_editorial',
    name: 'Editorial Soft Beauty',
    category: 'Portrait',
    parameters: {
      exposure: 0.2,
      contrast: -5,
      highlights: -15,
      shadows: 18,
      whites: 0,
      blacks: 4,
      temperature: 6,
      tint: 4,
      vibrance: 8,
      saturation: 0,
      texture: -8,
      clarity: -6,
      vignette: -8,
      skin_protection_enabled: 1
    }
  },
  {
    id: 'preset_tonal_bw',
    name: 'Melanin Tonal B&W',
    category: 'Monochrome',
    parameters: {
      exposure: 0.2,
      contrast: 28,
      highlights: -10,
      shadows: 24,
      whites: 14,
      blacks: -8,
      temperature: 0,
      tint: 0,
      vibrance: -100,
      saturation: -100,
      texture: 10,
      clarity: 8,
      dehaze: 10,
      vignette: -15,
      skin_protection_enabled: 1
    }
  }
];

function createDefaultEdits(photoId: string): EditParameters {
  return {
    photo_id: photoId,
    version: 1,
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    temperature: 0,
    tint: 0,
    vibrance: 0,
    saturation: 0,
    texture: 0,
    clarity: 0,
    dehaze: 0,
    sharpening: 0,
    noise_reduction: 0,
    lens_profile_enabled: 0,
    chromatic_aberration: 0,
    distortion: 0,
    vignette: 0,
    crop_x: 0,
    crop_y: 0,
    crop_w: 1,
    crop_h: 1,
    rotate: 0,
    flip_h: 0,
    flip_v: 0,
    skin_protection_enabled: 1,
    updated_at: Date.now()
  };
}

class MobileOfflineBackend {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private seeded = false;
  private objectUrlCache = new Map<string, string>();
  private pendingPickedFiles = new Map<string, File>();
  private progressListeners = new Set<(progress: ImportProgressEvent) => void>();
  private cancelledJobs = new Set<string>();
  public lastExportedFiles: File[] = [];

  private openDB(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('photos')) {
          const store = db.createObjectStore('photos', { keyPath: 'id' });
          store.createIndex('project_id', 'project_id', { unique: false });
        }
        if (!db.objectStoreNames.contains('metadata')) {
          db.createObjectStore('metadata', { keyPath: 'photo_id' });
        }
        if (!db.objectStoreNames.contains('edits')) {
          db.createObjectStore('edits', { keyPath: 'photo_id' });
        }
        if (!db.objectStoreNames.contains('analysis')) {
          db.createObjectStore('analysis', { keyPath: 'photoId' });
        }
        if (!db.objectStoreNames.contains('presets')) {
          db.createObjectStore('presets', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('blobs')) {
          db.createObjectStore('blobs', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open offline IndexedDB catalog'));
    });
    return this.dbPromise;
  }

  private async ensureSeeded(): Promise<void> {
    if (this.seeded) return;
    const db = await this.openDB();

    const projects = await this.getAll<Project>(db, 'projects');
    if (projects.length === 0) {
      const now = Date.now();
      await this.put(db, 'projects', {
        id: 'proj_mobile_default',
        name: 'Mobile Studio Session',
        description: 'On-device offline photo catalog',
        created_at: now,
        updated_at: now,
        is_active: 1
      } satisfies Project);
    }

    const existingPresets = await this.getAll<Preset>(db, 'presets');
    if (existingPresets.length === 0) {
      const now = Date.now();
      for (const p of BUILT_IN_PRESETS) {
        await this.put(db, 'presets', {
          id: p.id,
          name: p.name,
          category: p.category,
          is_built_in: 1,
          parameters_json: JSON.stringify(p.parameters),
          parameters: p.parameters,
          created_at: now,
          updated_at: now
        } satisfies Preset);
      }
    }

    this.seeded = true;
  }

  private get<T>(db: IDBDatabase, storeName: string, key: string): Promise<T | undefined> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  }

  private getAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve((req.result || []) as T[]);
      req.onerror = () => reject(req.error);
    });
  }

  private put<T>(db: IDBDatabase, storeName: string, value: T): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  private deleteKey(db: IDBDatabase, storeName: string, key: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  private emitProgress(progress: ImportProgressEvent): void {
    this.progressListeners.forEach(cb => {
      try {
        cb(progress);
      } catch {
        // ignore listener errors
      }
    });
  }

  public getObjectUrl(idbUri: string): string {
    return this.objectUrlCache.get(idbUri) || '';
  }

  private async hydrateBlobUrl(db: IDBDatabase, key: string): Promise<string> {
    const uri = `idb://blob/${key}`;
    const cached = this.objectUrlCache.get(uri);
    if (cached) return cached;
    const rec = await this.get<{ key: string; blob: Blob }>(db, 'blobs', key);
    if (rec?.blob) {
      const url = URL.createObjectURL(rec.blob);
      this.objectUrlCache.set(uri, url);
      return url;
    }
    return '';
  }

  public async getSystemInfo(): Promise<SystemInfo> {
    const ua = navigator.userAgent || '';
    const isAndroid = /Android/i.test(ua);
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const platform = isAndroid ? 'android' : isIOS ? 'ios' : 'web-mobile';
    return {
      appName: 'Afro Vision AI Studio Mobile',
      appVersion: '1.0.1-mobile',
      electronVersion: 'PWA / WebView',
      nodeVersion: 'On-Device Canvas',
      platform,
      arch: isIOS ? 'arm64' : 'mobile',
      cpuCount: navigator.hardwareConcurrency || 4,
      totalMemoryGb: (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4
    };
  }

  public selectFiles(): Promise<string[]> {
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = true;
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      document.body.appendChild(input);

      let settled = false;
      const finish = (ids: string[]) => {
        if (settled) return;
        settled = true;
        if (input.parentNode) input.parentNode.removeChild(input);
        resolve(ids);
      };

      input.onchange = () => {
        const files = input.files;
        if (!files || files.length === 0) {
          finish([]);
          return;
        }
        const tokens: string[] = [];
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const token = `memfile://${Date.now()}_${i}_${file.name}`;
          this.pendingPickedFiles.set(token, file);
          tokens.push(token);
        }
        finish(tokens);
      };

      const onFocus = () => {
        setTimeout(() => {
          window.removeEventListener('focus', onFocus);
          if (!settled) finish([]);
        }, 400);
      };
      window.addEventListener('focus', onFocus);

      input.click();
    });
  }

  public selectFolder(): Promise<string | null> {
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = true;
      (input as unknown as { webkitdirectory?: boolean }).webkitdirectory = true;
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      document.body.appendChild(input);

      let settled = false;
      const finish = (token: string | null) => {
        if (settled) return;
        settled = true;
        if (input.parentNode) input.parentNode.removeChild(input);
        resolve(token);
      };

      input.onchange = () => {
        const files = input.files;
        if (!files || files.length === 0) {
          finish(null);
          return;
        }
        const batchTokens: string[] = [];
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name)) {
            continue;
          }
          const token = `memfile://${Date.now()}_${i}_${file.name}`;
          this.pendingPickedFiles.set(token, file);
          batchTokens.push(token);
        }
        if (batchTokens.length === 0) {
          finish(null);
          return;
        }
        // Encode folder batch so importFiles processes all picked files
        const batchKey = `memfolder://${JSON.stringify(batchTokens)}`;
        finish(batchKey);
      };

      const onFocus = () => {
        setTimeout(() => {
          window.removeEventListener('focus', onFocus);
          if (!settled) finish(null);
        }, 400);
      };
      window.addEventListener('focus', onFocus);

      input.click();
    });
  }

  public async listProjects(): Promise<Project[]> {
    await this.ensureSeeded();
    const db = await this.openDB();
    const list = await this.getAll<Project>(db, 'projects');
    return list.sort((a, b) => a.created_at - b.created_at);
  }

  public async getActiveProject(): Promise<Project | null> {
    const list = await this.listProjects();
    return list.find(p => p.is_active === 1) || list[0] || null;
  }

  public async createProject(payload: { name: string; description?: string }): Promise<Project> {
    await this.ensureSeeded();
    const db = await this.openDB();
    const all = await this.getAll<Project>(db, 'projects');
    for (const p of all) {
      if (p.is_active === 1) {
        await this.put(db, 'projects', { ...p, is_active: 0 });
      }
    }
    const now = Date.now();
    const proj: Project = {
      id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name: payload.name,
      description: payload.description || null,
      created_at: now,
      updated_at: now,
      is_active: 1
    };
    await this.put(db, 'projects', proj);
    return proj;
  }

  public async setActiveProject(id: string): Promise<boolean> {
    await this.ensureSeeded();
    const db = await this.openDB();
    const all = await this.getAll<Project>(db, 'projects');
    for (const p of all) {
      await this.put(db, 'projects', { ...p, is_active: p.id === id ? 1 : 0 });
    }
    return true;
  }

  public async listPhotos(filter?: {
    projectId?: string;
    filterType?: LibraryFilterType;
    ratingMin?: number;
    searchQuery?: string;
    sortBy?: string;
    sortOrder?: 'ASC' | 'DESC';
    limit?: number;
    offset?: number;
  }): Promise<Photo[]> {
    await this.ensureSeeded();
    const db = await this.openDB();
    let list = await this.getAll<Photo>(db, 'photos');

    // Hydrate object URLs for preview blobs
    await Promise.all(
      list.map(async p => {
        if (p.preview_path?.startsWith('idb://blob/')) {
          const key = p.preview_path.replace('idb://blob/', '');
          await this.hydrateBlobUrl(db, key);
        }
      })
    );

    if (filter?.projectId) {
      list = list.filter(p => p.project_id === filter.projectId);
    }

    const recentThreshold = Date.now() - 24 * 60 * 60 * 1000;
    switch (filter?.filterType) {
      case 'picks':
        list = list.filter(p => p.flag === 'pick');
        break;
      case 'rejects':
        list = list.filter(p => p.flag === 'reject');
        break;
      case 'unflagged':
        list = list.filter(p => p.flag === 'unflagged');
        break;
      case 'favorites':
        list = list.filter(p => p.is_favorite === 1);
        break;
      case 'rated':
        list = list.filter(p => p.rating > 0);
        break;
      case 'edited':
        list = list.filter(p => p.is_edited === 1);
        break;
      case 'needs_review':
        list = list.filter(p => p.has_ai_analysis !== 1);
        break;
      case 'recent_imports':
        list = list.filter(p => p.import_date >= recentThreshold);
        break;
      default:
        break;
    }

    if (filter?.ratingMin) {
      list = list.filter(p => p.rating >= filter.ratingMin!);
    }

    if (filter?.searchQuery) {
      const q = filter.searchQuery.toLowerCase();
      list = list.filter(p => p.file_name.toLowerCase().includes(q));
    }

    const sortBy = filter?.sortBy || 'import_date';
    const order = filter?.sortOrder === 'ASC' ? 1 : -1;
    list.sort((a, b) => {
      if (sortBy === 'file_name') return a.file_name.localeCompare(b.file_name) * order;
      if (sortBy === 'rating') return (a.rating - b.rating) * order;
      if (sortBy === 'file_size') return (a.file_size - b.file_size) * order;
      return (a.import_date - b.import_date) * order;
    });

    if (filter?.offset || filter?.limit) {
      const start = filter.offset || 0;
      const end = filter.limit ? start + filter.limit : undefined;
      list = list.slice(start, end);
    }

    return list;
  }

  public async getCounts(projectId?: string): Promise<LibraryCounts> {
    await this.ensureSeeded();
    const db = await this.openDB();
    let list = await this.getAll<Photo>(db, 'photos');
    if (projectId) list = list.filter(p => p.project_id === projectId);
    const recentThreshold = Date.now() - 24 * 60 * 60 * 1000;
    return {
      all: list.length,
      picks: list.filter(p => p.flag === 'pick').length,
      rejects: list.filter(p => p.flag === 'reject').length,
      unflagged: list.filter(p => p.flag === 'unflagged').length,
      favorites: list.filter(p => p.is_favorite === 1).length,
      rated: list.filter(p => p.rating > 0).length,
      edited: list.filter(p => p.is_edited === 1).length,
      needs_review: list.filter(p => p.has_ai_analysis !== 1).length,
      recent_imports: list.filter(p => p.import_date >= recentThreshold).length
    };
  }

  public async updateRating(photoId: string, rating: number): Promise<boolean> {
    const db = await this.openDB();
    const p = await this.get<Photo>(db, 'photos', photoId);
    if (!p) return false;
    await this.put(db, 'photos', { ...p, rating, updated_at: Date.now() });
    return true;
  }

  public async updateRatingBatch(photoIds: string[], rating: number): Promise<number> {
    let count = 0;
    for (const id of photoIds) {
      if (await this.updateRating(id, rating)) count++;
    }
    return count;
  }

  public async updateFlag(photoId: string, flag: FlagType): Promise<boolean> {
    const db = await this.openDB();
    const p = await this.get<Photo>(db, 'photos', photoId);
    if (!p) return false;
    await this.put(db, 'photos', { ...p, flag, updated_at: Date.now() });
    return true;
  }

  public async updateFlagBatch(photoIds: string[], flag: FlagType): Promise<number> {
    let count = 0;
    for (const id of photoIds) {
      if (await this.updateFlag(id, flag)) count++;
    }
    return count;
  }

  public async toggleFavorite(photoId: string): Promise<boolean> {
    const db = await this.openDB();
    const p = await this.get<Photo>(db, 'photos', photoId);
    if (!p) return false;
    await this.put(db, 'photos', { ...p, is_favorite: p.is_favorite ? 0 : 1, updated_at: Date.now() });
    return true;
  }

  public async updateFavoriteBatch(photoIds: string[], isFavorite: boolean): Promise<number> {
    const db = await this.openDB();
    let count = 0;
    for (const id of photoIds) {
      const p = await this.get<Photo>(db, 'photos', id);
      if (p) {
        await this.put(db, 'photos', { ...p, is_favorite: isFavorite ? 1 : 0, updated_at: Date.now() });
        count++;
      }
    }
    return count;
  }

  public async deletePhoto(photoId: string): Promise<boolean> {
    const db = await this.openDB();
    const p = await this.get<Photo>(db, 'photos', photoId);
    if (!p) return false;

    await this.deleteKey(db, 'photos', photoId);
    await this.deleteKey(db, 'edits', photoId);
    await this.deleteKey(db, 'metadata', photoId);
    await this.deleteKey(db, 'analysis', photoId);
    await this.deleteKey(db, 'blobs', `orig_${photoId}`);
    await this.deleteKey(db, 'blobs', `prev_${photoId}`);

    if (p.preview_path && this.objectUrlCache.has(p.preview_path)) {
      URL.revokeObjectURL(this.objectUrlCache.get(p.preview_path)!);
      this.objectUrlCache.delete(p.preview_path);
    }
    return true;
  }

  public async deletePhotosBatch(photoIds: string[]): Promise<number> {
    let count = 0;
    for (const id of photoIds) {
      if (await this.deletePhoto(id)) count++;
    }
    return count;
  }

  public async duplicatePhoto(photoId: string): Promise<Photo> {
    const db = await this.openDB();
    const src = await this.get<Photo>(db, 'photos', photoId);
    if (!src) throw new Error('Source photo not found');

    const newId = `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = Date.now();
    const dotIdx = src.file_name.lastIndexOf('.');
    const copyName =
      dotIdx > 0
        ? `${src.file_name.slice(0, dotIdx)} (Copy)${src.file_name.slice(dotIdx)}`
        : `${src.file_name} (Copy)`;

    const origBlobRec = await this.get<{ key: string; blob: Blob }>(db, 'blobs', `orig_${photoId}`);
    const prevBlobRec = await this.get<{ key: string; blob: Blob }>(db, 'blobs', `prev_${photoId}`);

    if (origBlobRec) await this.put(db, 'blobs', { key: `orig_${newId}`, blob: origBlobRec.blob });
    if (prevBlobRec) {
      await this.put(db, 'blobs', { key: `prev_${newId}`, blob: prevBlobRec.blob });
      await this.hydrateBlobUrl(db, `prev_${newId}`);
    }

    const copyPhoto: Photo = {
      ...src,
      id: newId,
      file_name: copyName,
      file_path: origBlobRec ? `idb://blob/orig_${newId}` : src.file_path,
      preview_path: prevBlobRec ? `idb://blob/prev_${newId}` : src.preview_path,
      import_date: now,
      created_at: now,
      updated_at: now
    };
    await this.put(db, 'photos', copyPhoto);

    const edits = await this.get<EditParameters>(db, 'edits', photoId);
    if (edits) {
      await this.put(db, 'edits', { ...edits, photo_id: newId, updated_at: now });
    }
    const meta = await this.get<PhotoMetadata>(db, 'metadata', photoId);
    if (meta) {
      await this.put(db, 'metadata', { ...meta, photo_id: newId });
    }
    return copyPhoto;
  }

  public async movePhotosBatch(photoIds: string[], targetProjectId: string): Promise<number> {
    const db = await this.openDB();
    let count = 0;
    for (const id of photoIds) {
      const p = await this.get<Photo>(db, 'photos', id);
      if (p) {
        await this.put(db, 'photos', { ...p, project_id: targetProjectId, updated_at: Date.now() });
        count++;
      }
    }
    return count;
  }

  public async getPhotoMetadata(photoId: string): Promise<PhotoMetadata | null> {
    const db = await this.openDB();
    return (await this.get<PhotoMetadata>(db, 'metadata', photoId)) || null;
  }

  private async importSingleBlob(
    db: IDBDatabase,
    projectId: string,
    fileName: string,
    blob: Blob
  ): Promise<Photo> {
    const photoId = `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = Date.now();
    const { width, height, thumbnailDataUrl, previewBlob } = await generateDerivativeSizes(blob);
    const meta = await extractBrowserExif(photoId, blob);

    await this.put(db, 'blobs', { key: `orig_${photoId}`, blob });
    await this.put(db, 'blobs', { key: `prev_${photoId}`, blob: previewBlob });
    await this.hydrateBlobUrl(db, `prev_${photoId}`);

    const extMatch = fileName.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';

    const photo: Photo = {
      id: photoId,
      project_id: projectId,
      file_path: `idb://blob/orig_${photoId}`,
      file_name: fileName,
      file_size: blob.size,
      file_format: ext,
      file_hash: `${fileName}_${blob.size}`,
      width,
      height,
      thumbnail_path: thumbnailDataUrl,
      preview_path: `idb://blob/prev_${photoId}`,
      rating: 0,
      flag: 'unflagged',
      is_favorite: 0,
      is_edited: 0,
      has_ai_analysis: 0,
      import_date: now,
      created_at: now,
      updated_at: now
    };

    await this.put(db, 'photos', photo);
    await this.put(db, 'metadata', meta);
    await this.put(db, 'edits', createDefaultEdits(photoId));
    return photo;
  }

  public async importFileObjects(files: File[], projectId: string): Promise<ImportResult> {
    await this.ensureSeeded();
    const db = await this.openDB();
    const jobId = `job_${Date.now()}`;
    const failures: ImportFailure[] = [];
    let importedCount = 0;
    let duplicateCount = 0;

    const existing = (await this.getAll<Photo>(db, 'photos')).filter(p => p.project_id === projectId);
    const existingHashes = new Set(existing.map(p => p.file_hash).filter(Boolean));

    for (let i = 0; i < files.length; i++) {
      if (this.cancelledJobs.has(jobId)) {
        return {
          jobId,
          totalFound: files.length,
          importedCount,
          duplicateCount,
          failedCount: failures.length,
          failures,
          cancelled: true
        };
      }
      const file = files[i];
      this.emitProgress({
        jobId,
        total: files.length,
        current: i + 1,
        percentage: Math.round(((i + 1) / files.length) * 100),
        currentFileName: file.name,
        importedCount,
        duplicateCount,
        failedCount: failures.length,
        status: 'processing'
      });

      try {
        const hash = `${file.name}_${file.size}`;
        if (existingHashes.has(hash)) {
          duplicateCount++;
          continue;
        }
        await this.importSingleBlob(db, projectId, file.name, file);
        existingHashes.add(hash);
        importedCount++;
      } catch (err) {
        failures.push({
          filePath: file.name,
          fileName: file.name,
          reason: err instanceof Error ? err.message : 'Unsupported image format'
        });
      }
    }

    this.emitProgress({
      jobId,
      total: files.length,
      current: files.length,
      percentage: 100,
      currentFileName: 'Complete',
      importedCount,
      duplicateCount,
      failedCount: failures.length,
      status: 'completed'
    });

    return {
      jobId,
      totalFound: files.length,
      importedCount,
      duplicateCount,
      failedCount: failures.length,
      failures,
      cancelled: false
    };
  }

  public async importFiles(sources: string[], projectId: string): Promise<ImportResult> {
    const expandedTokens: string[] = [];
    for (const s of sources) {
      if (s.startsWith('memfolder://')) {
        try {
          const parsed = JSON.parse(s.replace('memfolder://', '')) as string[];
          expandedTokens.push(...parsed);
        } catch {
          // ignore
        }
      } else {
        expandedTokens.push(s);
      }
    }

    const fileObjects: File[] = [];
    for (const token of expandedTokens) {
      const f = this.pendingPickedFiles.get(token);
      if (f) {
        fileObjects.push(f);
        this.pendingPickedFiles.delete(token);
      }
    }
    return this.importFileObjects(fileObjects, projectId);
  }

  public async loadSamplePhotos(projectId: string): Promise<ImportResult> {
    await this.ensureSeeded();
    const db = await this.openDB();
    const jobId = `sample_job_${Date.now()}`;
    const samples = await generateMobileSampleBlobs();

    let importedCount = 0;
    const failures: ImportFailure[] = [];

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      this.emitProgress({
        jobId,
        total: samples.length,
        current: i + 1,
        percentage: Math.round(((i + 1) / samples.length) * 100),
        currentFileName: s.name,
        importedCount,
        duplicateCount: 0,
        failedCount: 0,
        status: 'processing'
      });
      try {
        await this.importSingleBlob(db, projectId, s.name, s.blob);
        importedCount++;
      } catch (err) {
        failures.push({
          filePath: s.name,
          fileName: s.name,
          reason: err instanceof Error ? err.message : 'Failed to generate sample'
        });
      }
    }

    this.emitProgress({
      jobId,
      total: samples.length,
      current: samples.length,
      percentage: 100,
      currentFileName: 'Complete',
      importedCount,
      duplicateCount: 0,
      failedCount: failures.length,
      status: 'completed'
    });

    return {
      jobId,
      totalFound: samples.length,
      importedCount,
      duplicateCount: 0,
      failedCount: failures.length,
      failures,
      cancelled: false
    };
  }

  public async cancelImport(jobId: string): Promise<boolean> {
    this.cancelledJobs.add(jobId);
    return true;
  }

  public onImportProgress(callback: (progress: ImportProgressEvent) => void): () => void {
    this.progressListeners.add(callback);
    return () => {
      this.progressListeners.delete(callback);
    };
  }

  public async getCacheStats(): Promise<CacheStats> {
    await this.ensureSeeded();
    const db = await this.openDB();
    const blobs = await this.getAll<{ key: string; blob: Blob }>(db, 'blobs');
    let totalSizeBytes = 0;
    let previewCount = 0;
    for (const b of blobs) {
      totalSizeBytes += b.blob?.size || 0;
      if (b.key.startsWith('prev_')) previewCount++;
    }
    const photos = await this.getAll<Photo>(db, 'photos');
    return {
      thumbnailCount: photos.length,
      previewCount,
      totalSizeBytes
    };
  }

  public async cleanCache(): Promise<{ removedCount: number; reclaimedBytes: number }> {
    const db = await this.openDB();
    const photos = await this.getAll<Photo>(db, 'photos');
    const validIds = new Set(photos.map(p => p.id));
    const blobs = await this.getAll<{ key: string; blob: Blob }>(db, 'blobs');

    let removedCount = 0;
    let reclaimedBytes = 0;
    for (const b of blobs) {
      const id = b.key.replace(/^(orig_|prev_)/, '');
      if (!validIds.has(id)) {
        reclaimedBytes += b.blob?.size || 0;
        await this.deleteKey(db, 'blobs', b.key);
        removedCount++;
      }
    }
    return { removedCount, reclaimedBytes };
  }

  public async getPhotoEdits(photoId: string): Promise<EditParameters> {
    await this.ensureSeeded();
    const db = await this.openDB();
    const existing = await this.get<EditParameters>(db, 'edits', photoId);
    if (existing) return existing;
    const def = createDefaultEdits(photoId);
    await this.put(db, 'edits', def);
    return def;
  }

  public async savePhotoEdits(photoId: string, edits: Partial<EditParameters>): Promise<EditParameters> {
    const db = await this.openDB();
    const current = await this.getPhotoEdits(photoId);
    const merged: EditParameters = {
      ...current,
      ...edits,
      photo_id: photoId,
      version: (current.version || 1) + 1,
      updated_at: Date.now()
    };
    await this.put(db, 'edits', merged);

    const photo = await this.get<Photo>(db, 'photos', photoId);
    if (photo) {
      await this.put(db, 'photos', { ...photo, is_edited: 1, updated_at: Date.now() });
    }
    return merged;
  }

  public async resetPhotoEdits(photoId: string): Promise<EditParameters> {
    const db = await this.openDB();
    const def = createDefaultEdits(photoId);
    await this.put(db, 'edits', def);
    const photo = await this.get<Photo>(db, 'photos', photoId);
    if (photo) {
      await this.put(db, 'photos', { ...photo, is_edited: 0, updated_at: Date.now() });
    }
    return def;
  }

  public async analyzePhoto(photoId: string): Promise<ImageAnalysisResult> {
    const db = await this.openDB();
    const blobRec =
      (await this.get<{ key: string; blob: Blob }>(db, 'blobs', `prev_${photoId}`)) ||
      (await this.get<{ key: string; blob: Blob }>(db, 'blobs', `orig_${photoId}`));
    if (!blobRec?.blob) {
      throw new Error('Image data not found in offline catalog.');
    }
    const meta = await this.getPhotoMetadata(photoId);
    const result = await analyzeBlobDeterministic(photoId, blobRec.blob, meta);
    await this.put(db, 'analysis', result);

    const photo = await this.get<Photo>(db, 'photos', photoId);
    if (photo) {
      await this.put(db, 'photos', { ...photo, has_ai_analysis: 1, updated_at: Date.now() });
    }
    return result;
  }

  public async getPhotoAnalysis(photoId: string): Promise<ImageAnalysisResult | null> {
    const db = await this.openDB();
    return (await this.get<ImageAnalysisResult>(db, 'analysis', photoId)) || null;
  }

  public async listPresets(category?: string): Promise<Preset[]> {
    await this.ensureSeeded();
    const db = await this.openDB();
    let list = await this.getAll<Preset>(db, 'presets');
    if (category) {
      list = list.filter(p => p.category === category);
    }
    return list.sort((a, b) => b.is_built_in - a.is_built_in || a.name.localeCompare(b.name));
  }

  public async getPreset(id: string): Promise<Preset | null> {
    const db = await this.openDB();
    return (await this.get<Preset>(db, 'presets', id)) || null;
  }

  public async savePreset(payload: {
    name: string;
    category?: string;
    parameters: Partial<EditParameters>;
  }): Promise<Preset> {
    const db = await this.openDB();
    const now = Date.now();
    const cleanParams: Partial<EditParameters> = { ...payload.parameters };
    delete cleanParams.photo_id;
    delete cleanParams.version;
    delete cleanParams.updated_at;

    const preset: Preset = {
      id: `preset_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name: payload.name.trim(),
      category: payload.category || 'User',
      is_built_in: 0,
      parameters_json: JSON.stringify(cleanParams),
      parameters: cleanParams,
      created_at: now,
      updated_at: now
    };
    await this.put(db, 'presets', preset);
    return preset;
  }

  public async deletePreset(id: string): Promise<boolean> {
    const db = await this.openDB();
    const p = await this.get<Preset>(db, 'presets', id);
    if (!p || p.is_built_in === 1) return false;
    await this.deleteKey(db, 'presets', id);
    return true;
  }

  public async applyPreset(photoId: string, presetId: string): Promise<EditParameters> {
    const preset = await this.getPreset(presetId);
    if (!preset) throw new Error('Preset not found');
    const params = preset.parameters || JSON.parse(preset.parameters_json || '{}');
    return this.savePhotoEdits(photoId, params);
  }

  public async applyPresetBatch(photoIds: string[], presetId: string): Promise<number> {
    let count = 0;
    for (const id of photoIds) {
      try {
        await this.applyPreset(id, presetId);
        count++;
      } catch {
        // continue
      }
    }
    return count;
  }

  public async applyBatchAiCorrections(photoIds: string[]): Promise<number> {
    let count = 0;
    for (const id of photoIds) {
      try {
        const res = await this.analyzePhoto(id);
        const rec = res.recommendations;
        await this.savePhotoEdits(id, {
          exposure: rec.exposure.value,
          contrast: rec.contrast.value,
          highlights: rec.highlights.value,
          shadows: rec.shadows.value,
          whites: rec.whites.value,
          blacks: rec.blacks.value,
          temperature: rec.temperature.value,
          tint: rec.tint.value,
          vibrance: rec.vibrance.value,
          saturation: rec.saturation.value,
          clarity: rec.clarity.value,
          texture: rec.texture.value,
          sharpening: rec.sharpening.value,
          noise_reduction: rec.noiseReduction.value,
          dehaze: rec.dehaze.value
        });
        count++;
      } catch {
        // continue
      }
    }
    return count;
  }

  public async exportPhotos(payload: {
    photoIds: string[];
    outputFolder: string;
    format?: 'jpeg' | 'png' | 'webp';
    quality?: number;
    maxDimension?: number;
  }): Promise<{
    total: number;
    exported: number;
    failed: number;
    destination: string;
    files: string[];
    errors: string[];
  }> {
    const db = await this.openDB();
    const format = payload.format || 'jpeg';
    const ext = format === 'jpeg' ? 'jpg' : format;
    const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';

    const exportedNames: string[] = [];
    const errors: string[] = [];
    this.lastExportedFiles = [];

    for (const id of payload.photoIds) {
      try {
        const photo = await this.get<Photo>(db, 'photos', id);
        if (!photo) throw new Error(`Photo ${id} missing`);
        const blobRec =
          (await this.get<{ key: string; blob: Blob }>(db, 'blobs', `orig_${id}`)) ||
          (await this.get<{ key: string; blob: Blob }>(db, 'blobs', `prev_${id}`));
        if (!blobRec?.blob) throw new Error(`Image data missing for ${photo.file_name}`);

        const edits = await this.get<EditParameters>(db, 'edits', id);
        const outBlob = await renderGradedBlob(blobRec.blob, edits || null, {
          format,
          quality: payload.quality ?? 90,
          maxDimension: payload.maxDimension
        });

        const baseName = photo.file_name.replace(/\.[^.]+$/, '');
        const outName = `${baseName}_AfroVision.${ext}`;
        const outFile = new File([outBlob], outName, { type: mime });
        this.lastExportedFiles.push(outFile);
        exportedNames.push(outName);

        // Trigger direct device download cleanly
        const dlUrl = URL.createObjectURL(outBlob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = outName;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(dlUrl);
          if (a.parentNode) a.parentNode.removeChild(a);
        }, 2500);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }

    return {
      total: payload.photoIds.length,
      exported: exportedNames.length,
      failed: errors.length,
      destination: 'Device Downloads / Share Sheet',
      files: exportedNames,
      errors
    };
  }

  public async shareLastExport(): Promise<boolean> {
    if (this.lastExportedFiles.length === 0) return false;
    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
      share?: (data: ShareData) => Promise<void>;
    };
    if (!nav.share) return false;
    if (nav.canShare && !nav.canShare({ files: this.lastExportedFiles })) {
      return false;
    }
    await nav.share({
      title: 'Afro Vision AI Studio Export',
      files: this.lastExportedFiles
    });
    return true;
  }

  public async getWorkerStatus(): Promise<WorkerStatus> {
    return {
      poolSize: navigator.hardwareConcurrency || 4,
      activeWorkers: 0,
      queueLength: 0
    };
  }
}

export const mobileBackend = new MobileOfflineBackend();
