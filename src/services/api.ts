import { AfroVisionAPI } from '../types/electron';
import { FlagType, ImportResult } from '../types/models';
import { mobileBackend } from './mobileBackend';

export const isElectronDesktop = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.afroVisionAPI);

export const apiService: AfroVisionAPI & {
  importFileObjects?: (files: File[], projectId: string) => Promise<ImportResult>;
  shareLastExport?: () => Promise<boolean>;
} = {
  getPathForFile: (file: File) => {
    if (window.afroVisionAPI?.getPathForFile) {
      return window.afroVisionAPI.getPathForFile(file);
    }
    return (file as unknown as { path?: string }).path || '';
  },
  getSystemInfo: async () => {
    if (window.afroVisionAPI) return window.afroVisionAPI.getSystemInfo();
    return mobileBackend.getSystemInfo();
  },
  selectFiles: async () => {
    if (window.afroVisionAPI) return window.afroVisionAPI.selectFiles();
    return mobileBackend.selectFiles();
  },
  selectFolder: async () => {
    if (window.afroVisionAPI) return window.afroVisionAPI.selectFolder();
    return mobileBackend.selectFolder();
  },
  listProjects: async () => {
    if (window.afroVisionAPI) return window.afroVisionAPI.listProjects();
    return mobileBackend.listProjects();
  },
  getActiveProject: async () => {
    if (window.afroVisionAPI) return window.afroVisionAPI.getActiveProject();
    return mobileBackend.getActiveProject();
  },
  createProject: async (payload) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.createProject(payload);
    return mobileBackend.createProject(payload);
  },
  setActiveProject: async (id) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.setActiveProject(id);
    return mobileBackend.setActiveProject(id);
  },

  listPhotos: async (filter) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.listPhotos(filter);
    return mobileBackend.listPhotos(filter);
  },
  getCounts: async (projectId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.getCounts(projectId);
    return mobileBackend.getCounts(projectId);
  },

  updateRating: async (photoId, rating) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.updateRating(photoId, rating);
    return mobileBackend.updateRating(photoId, rating);
  },
  updateFlag: async (photoId, flag: FlagType) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.updateFlag(photoId, flag);
    return mobileBackend.updateFlag(photoId, flag);
  },
  toggleFavorite: async (photoId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.toggleFavorite(photoId);
    return mobileBackend.toggleFavorite(photoId);
  },

  updateRatingBatch: async (photoIds, rating) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.updateRatingBatch(photoIds, rating);
    return mobileBackend.updateRatingBatch(photoIds, rating);
  },
  updateFlagBatch: async (photoIds, flag) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.updateFlagBatch(photoIds, flag);
    return mobileBackend.updateFlagBatch(photoIds, flag);
  },
  updateFavoriteBatch: async (photoIds, isFavorite) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.updateFavoriteBatch(photoIds, isFavorite);
    return mobileBackend.updateFavoriteBatch(photoIds, isFavorite);
  },
  deletePhoto: async (photoId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.deletePhoto(photoId);
    return mobileBackend.deletePhoto(photoId);
  },
  deletePhotosBatch: async (photoIds) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.deletePhotosBatch(photoIds);
    return mobileBackend.deletePhotosBatch(photoIds);
  },
  duplicatePhoto: async (photoId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.duplicatePhoto(photoId);
    return mobileBackend.duplicatePhoto(photoId);
  },
  movePhotosBatch: async (photoIds, targetProjectId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.movePhotosBatch(photoIds, targetProjectId);
    return mobileBackend.movePhotosBatch(photoIds, targetProjectId);
  },

  getPhotoMetadata: async (photoId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.getPhotoMetadata(photoId);
    return mobileBackend.getPhotoMetadata(photoId);
  },
  importFiles: async (sources, projectId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.importFiles(sources, projectId);
    return mobileBackend.importFiles(sources, projectId);
  },
  importFileObjects: async (files, projectId) => {
    return mobileBackend.importFileObjects(files, projectId);
  },
  loadSamplePhotos: async (projectId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.loadSamplePhotos(projectId);
    return mobileBackend.loadSamplePhotos(projectId);
  },
  cancelImport: async (jobId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.cancelImport(jobId);
    return mobileBackend.cancelImport(jobId);
  },
  onImportProgress: (callback) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.onImportProgress(callback);
    return mobileBackend.onImportProgress(callback);
  },
  getCacheStats: async () => {
    if (window.afroVisionAPI) return window.afroVisionAPI.getCacheStats();
    return mobileBackend.getCacheStats();
  },
  cleanCache: async () => {
    if (window.afroVisionAPI) return window.afroVisionAPI.cleanCache();
    return mobileBackend.cleanCache();
  },

  getPhotoEdits: async (photoId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.getPhotoEdits(photoId);
    return mobileBackend.getPhotoEdits(photoId);
  },
  savePhotoEdits: async (photoId, edits) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.savePhotoEdits(photoId, edits);
    return mobileBackend.savePhotoEdits(photoId, edits);
  },
  resetPhotoEdits: async (photoId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.resetPhotoEdits(photoId);
    return mobileBackend.resetPhotoEdits(photoId);
  },

  analyzePhoto: async (photoId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.analyzePhoto(photoId);
    return mobileBackend.analyzePhoto(photoId);
  },
  getPhotoAnalysis: async (photoId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.getPhotoAnalysis(photoId);
    return mobileBackend.getPhotoAnalysis(photoId);
  },

  listPresets: async (category) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.listPresets(category);
    return mobileBackend.listPresets(category);
  },
  getPreset: async (id) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.getPreset(id);
    return mobileBackend.getPreset(id);
  },
  savePreset: async (payload) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.savePreset(payload);
    return mobileBackend.savePreset(payload);
  },
  deletePreset: async (id) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.deletePreset(id);
    return mobileBackend.deletePreset(id);
  },
  applyPreset: async (photoId, presetId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.applyPreset(photoId, presetId);
    return mobileBackend.applyPreset(photoId, presetId);
  },
  applyPresetBatch: async (photoIds, presetId) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.applyPresetBatch(photoIds, presetId);
    return mobileBackend.applyPresetBatch(photoIds, presetId);
  },
  applyBatchAiCorrections: async (photoIds) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.applyBatchAiCorrections(photoIds);
    return mobileBackend.applyBatchAiCorrections(photoIds);
  },

  exportPhotos: async (payload) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.exportPhotos(payload);
    return mobileBackend.exportPhotos(payload);
  },
  shareLastExport: async () => {
    return mobileBackend.shareLastExport();
  },
  onMenuAction: (callback) => {
    if (window.afroVisionAPI) return window.afroVisionAPI.onMenuAction(callback);
    return () => {};
  },

  getWorkerStatus: async () => {
    if (window.afroVisionAPI) return window.afroVisionAPI.getWorkerStatus();
    return mobileBackend.getWorkerStatus();
  }
};
