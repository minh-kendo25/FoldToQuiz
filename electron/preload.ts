import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { DesktopAPI, Progress, UpdateState } from '../shared/model.js';
const api: DesktopAPI = {
  asset: (id) => ipcRenderer.invoke('asset:get', id),
  openAiStudio: () => ipcRenderer.invoke('settings:ai-studio'),
  openGeminiQuota: () => ipcRenderer.invoke('settings:gemini-quota'),
  openLatestRelease: () => ipcRenderer.invoke('app:latest-release'),
  updateState: () => ipcRenderer.invoke('update:state'),
  onUpdate: (listener) => {
    const handler = (_event: unknown, state: UpdateState) => listener(state);
    ipcRenderer.on('update:changed', handler);
    return () => ipcRenderer.removeListener('update:changed', handler);
  },
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  pasteApiKeys: () => ipcRenderer.invoke('keys:paste'),
  state: () => ipcRenderer.invoke('state'),
  chooseDocument: () => ipcRenderer.invoke('document:choose'),
  cancelDocument: () => ipcRenderer.invoke('document:cancel'),
  editSource: (input) => ipcRenderer.invoke('document:edit-source', input),
  extractOffline: (id) => ipcRenderer.invoke('offline:extract', id),
  saveOffline: (input) => ipcRenderer.invoke('offline:save', input),
  onDocumentProgress: (callback) => {
    const handler = (_: unknown, message: string) => callback(message);
    ipcRenderer.on('document:progress', handler);
    return () => ipcRenderer.removeListener('document:progress', handler);
  },
  importDropped: (file) => ipcRenderer.invoke('document:drop', webUtils.getPathForFile(file)),
  addKeys: (input) => ipcRenderer.invoke('keys:add', input),
  removeKey: (id) => ipcRenderer.invoke('keys:remove', id),
  checkKey: (id) => ipcRenderer.invoke('keys:check', id),
  saveLanguage: (input) => ipcRenderer.invoke('settings:language', input),
  saveSettings: (input) => ipcRenderer.invoke('settings:save', input),
  generate: (input) => ipcRenderer.invoke('job:start', input),
  resumeJob: () => ipcRenderer.invoke('job:resume'),
  pauseJob: () => ipcRenderer.invoke('job:pause'),
  discardJob: () => ipcRenderer.invoke('job:discard'),
  saveDeck: (deck) => ipcRenderer.invoke('deck:save', deck),
  deleteDeck: (id) => ipcRenderer.invoke('deck:delete', id),
  demo: () => ipcRenderer.invoke('deck:demo'),
  exportDeck: (id) => ipcRenderer.invoke('deck:export', id),
  importDeck: () => ipcRenderer.invoke('deck:import'),
  onProgress: (callback) => {
    const handler = (_: unknown, p: Progress) => callback(p);
    ipcRenderer.on('job:progress', handler);
    return () => ipcRenderer.removeListener('job:progress', handler);
  },
};
contextBridge.exposeInMainWorld('note2quiz', api);
