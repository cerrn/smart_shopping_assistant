const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
require('dotenv').config();

const { GeminiService } = require('../services/gemini-service');
const { ScrapingAgent } = require('../agents/scraping-agent');
const { FilterAgent } = require('../agents/filter-agent');
const { ReviewAnalysisAgent } = require('../agents/review-analysis-agent');
const { DatasetService } = require('../services/dataset-service');

let mainWindow;
let geminiService;
let scrapingAgent;
let filterAgent;
let reviewAnalysisAgent;
let datasetService;

// Analiz edilen ürünlerin geçmişi
const productHistory = [];

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0f0f1a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    },
    icon: path.join(__dirname, '..', 'renderer', 'icon.png')
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }
}

async function initializeServices() {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    console.error('GEMINI_API_KEY bulunamadı! .env dosyasını kontrol edin.');
    return false;
  }

  geminiService = new GeminiService(apiKey);
  scrapingAgent = new ScrapingAgent();
  filterAgent = new FilterAgent();
  reviewAnalysisAgent = new ReviewAnalysisAgent(geminiService);
  datasetService = new DatasetService();

  // Rate limit bekleme mesajlarını UI'a gönder
  geminiService.notifyStatus = (message) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('analysis-status', { step: 'waiting', message });
    }
  };

  // Veri setini arka planda yükle
  datasetService.loadDataset().catch(err => {
    console.warn('Veri seti yüklenemedi (opsiyonel):', err.message);
  });

  return true;
}

function setupIPC() {
  // Pencere kontrolleri
  ipcMain.handle('window:minimize', () => mainWindow.minimize());
  ipcMain.handle('window:maximize', () => {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });
  ipcMain.handle('window:close', () => mainWindow.close());

  // API key kontrolü
  ipcMain.handle('check-api-key', () => {
    const apiKey = process.env.GEMINI_API_KEY;
    return !!(apiKey && apiKey !== 'your_gemini_api_key_here');
  });

  // Ürün analizi
  ipcMain.handle('analyze-product', async (event, url) => {
    try {
      // 1. Ürün bilgilerini çek
      mainWindow.webContents.send('analysis-status', {
        step: 'scraping',
        message: '🔍 Ürün bilgileri çekiliyor...'
      });

      const productData = await scrapingAgent.scrapeProduct(url);

      // 2. Yorumları filtrele
      mainWindow.webContents.send('analysis-status', {
        step: 'filtering',
        message: '🧹 Yorumlar filtreleniyor (bot ve ilgisiz yorumlar temizleniyor)...'
      });

      const filteredReviews = filterAgent.filterReviews(productData.reviews);

      // 3. Dataset'ten benzer ürün yorumlarını getir
      const datasetInsights = datasetService.getInsightsForCategory(productData.category);

      // 4. AI analizi
      mainWindow.webContents.send('analysis-status', {
        step: 'analyzing',
        message: '🤖 AI analizi yapılıyor...'
      });

      const analysis = await reviewAnalysisAgent.analyzeProduct({
        product: productData,
        filteredReviews,
        datasetInsights
      });

      // Geçmişe ekle
      const historyItem = {
        id: Date.now().toString(),
        url,
        product: productData,
        filteredReviews,
        analysis,
        timestamp: new Date().toISOString()
      };
      productHistory.push(historyItem);

      return {
        success: true,
        data: historyItem
      };
    } catch (error) {
      console.error('Ürün analiz hatası:', error);
      return {
        success: false,
        error: error.message
      };
    }
  });

  // Ürün karşılaştırma
  ipcMain.handle('compare-products', async (event, urls) => {
    try {
      const products = [];

      for (let i = 0; i < urls.length; i++) {
        mainWindow.webContents.send('analysis-status', {
          step: 'scraping',
          message: `🔍 Ürün ${i + 1}/${urls.length} çekiliyor...`
        });

        const productData = await scrapingAgent.scrapeProduct(urls[i]);
        const filteredReviews = filterAgent.filterReviews(productData.reviews);

        products.push({
          url: urls[i],
          product: productData,
          filteredReviews
        });
      }

      mainWindow.webContents.send('analysis-status', {
        step: 'comparing',
        message: '⚖️ Ürünler karşılaştırılıyor...'
      });

      const comparison = await reviewAnalysisAgent.compareProducts(products);

      return {
        success: true,
        data: {
          products,
          comparison
        }
      };
    } catch (error) {
      console.error('Karşılaştırma hatası:', error);
      return {
        success: false,
        error: error.message
      };
    }
  });

  // Chat mesajı
  ipcMain.handle('chat-message', async (event, { message, context }) => {
    try {
      const response = await geminiService.chat(message, context);
      return { success: true, response };
    } catch (error) {
      console.error('Chat hatası:', error);
      return {
        success: false,
        error: error.message
      };
    }
  });

  // Geçmiş
  ipcMain.handle('get-history', () => productHistory);

  // Chat geçmişini sıfırla
  ipcMain.handle('reset-chat', () => {
    geminiService.resetChat();
    return true;
  });
}

app.whenReady().then(async () => {
  createWindow();
  const initialized = await initializeServices();
  setupIPC();

  if (!initialized) {
    mainWindow.webContents.on('did-finish-load', () => {
      mainWindow.webContents.send('api-key-missing');
    });
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
