/**
 * Dataset Service - HuggingFace Trendyol ürün yorumları veri setini yönetir
 * Veri seti: sedayzc/trendyol-urun-yorumlari (73K yorum, xlsx formatında)
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const XLSX = require('xlsx');

const DATASET_URL = 'https://huggingface.co/datasets/sedayzc/trendyol-urun-yorumlari/resolve/main/e-ticaret_yorumlari_etiketlenmis.xlsx';
const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const XLSX_PATH = path.join(DATA_DIR, 'trendyol_reviews.xlsx');

class DatasetService {
  constructor() {
    this.data = [];
    this.categoryStats = {};
    this.loaded = false;
  }

  async loadDataset() {
    if (this.loaded) return;
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

    if (!fs.existsSync(XLSX_PATH)) {
      console.log('[DatasetService] Veri seti indiriliyor...');
      await this.downloadFile(DATASET_URL, XLSX_PATH);
    }

    this.parseXLSX();
    this.buildCategoryStats();
    this.loaded = true;
    console.log(`[DatasetService] ${this.data.length} yorum yüklendi`);
  }

  downloadFile(url, dest) {
    return new Promise((resolve, reject) => {
      const tryDownload = (downloadUrl, redirectCount) => {
        if (redirectCount > 5) { reject(new Error('Çok fazla yönlendirme')); return; }
        const protocol = downloadUrl.startsWith('https') ? https : require('http');
        protocol.get(downloadUrl, (response) => {
          if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
            tryDownload(response.headers.location, redirectCount + 1); return;
          }
          if (response.statusCode !== 200) { reject(new Error(`HTTP ${response.statusCode}`)); return; }
          const file = fs.createWriteStream(dest);
          response.pipe(file);
          file.on('finish', () => { file.close(); resolve(); });
          file.on('error', (err) => { fs.unlinkSync(dest); reject(err); });
        }).on('error', reject);
      };
      tryDownload(url, 0);
    });
  }

  parseXLSX() {
    try {
      const workbook = XLSX.readFile(XLSX_PATH);
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet);

      const sentimentMap = { 'pozitif': 2, 'nötr': 1, 'notr': 1, 'negatif': 0, 'positive': 2, 'neutral': 1, 'negative': 0 };

      this.data = rows.map(row => {
        const text = row.yorumlar || row.text || row.Text || row.yorum || row.Yorum || '';
        const rawLabel = row.duygu || row.label || row.Label || row.etiket || '';
        const label = typeof rawLabel === 'string' ? (sentimentMap[rawLabel.toLowerCase().trim()] ?? 1) : (parseInt(rawLabel) || 0);
        const category = row.category || row.Category || row.kategori || row.Kategori || 'Genel';
        return { text, label, category };
      }).filter(item => item.text.length > 0);
    } catch (err) {
      console.error('[DatasetService] XLSX parse hatası:', err.message);
      this.data = [];
    }
  }

  buildCategoryStats() {
    this.categoryStats = {};
    for (const item of this.data) {
      const cat = item.category;
      if (!this.categoryStats[cat]) {
        this.categoryStats[cat] = { total: 0, positive: 0, neutral: 0, negative: 0 };
      }
      const s = this.categoryStats[cat];
      s.total++;
      if (item.label === 2) s.positive++;
      else if (item.label === 1) s.neutral++;
      else s.negative++;
    }
  }

  getInsightsForCategory(category) {
    if (!this.loaded || this.data.length === 0) return '';
    const cats = Object.keys(this.categoryStats);
    let bestMatch = '';
    let bestScore = 0;
    const lowerCat = (category || '').toLowerCase();
    for (const cat of cats) {
      const lowerKey = cat.toLowerCase();
      if (lowerCat.includes(lowerKey) || lowerKey.includes(lowerCat)) {
        const score = Math.min(lowerCat.length, lowerKey.length);
        if (score > bestScore) { bestScore = score; bestMatch = cat; }
      }
    }
    if (!bestMatch && cats.length > 0) {
      // Fuzzy match: kelime bazlı eşleştirme
      const catWords = lowerCat.split(/[\s>]+/);
      for (const cat of cats) {
        const keyWords = cat.toLowerCase().split(/[\s>]+/);
        const common = catWords.filter(w => keyWords.some(kw => kw.includes(w) || w.includes(kw)));
        if (common.length > bestScore) { bestScore = common.length; bestMatch = cat; }
      }
    }
    if (!bestMatch) return '';
    const s = this.categoryStats[bestMatch];
    const posRate = ((s.positive / s.total) * 100).toFixed(1);
    const negRate = ((s.negative / s.total) * 100).toFixed(1);
    return `Kategori: ${bestMatch}\nVeri setindeki toplam yorum: ${s.total}\nPozitif oran: %${posRate}\nNegatif oran: %${negRate}`;
  }
}

module.exports = { DatasetService };
