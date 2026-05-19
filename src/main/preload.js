const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Pencere kontrolleri
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),

  // API key kontrolü
  checkApiKey: () => ipcRenderer.invoke('check-api-key'),

  // Ürün analizi
  analyzeProduct: (url) => ipcRenderer.invoke('analyze-product', url),

  // Ürün karşılaştırma
  compareProducts: (urls) => ipcRenderer.invoke('compare-products', urls),

  // Chat
  sendMessage: (message, context) =>
    ipcRenderer.invoke('chat-message', { message, context }),

  // Geçmiş
  getHistory: () => ipcRenderer.invoke('get-history'),

  // Chat sıfırlama
  resetChat: () => ipcRenderer.invoke('reset-chat'),

  // Event listeners
  onAnalysisStatus: (callback) => {
    ipcRenderer.on('analysis-status', (event, data) => callback(data));
  },
  onApiKeyMissing: (callback) => {
    ipcRenderer.on('api-key-missing', () => callback());
  }
});
