/**
 * Filter Agent - Bot yorumları ve ürünle ilgisiz yorumları filtreler
 */

// Kargo, paketleme, satıcı gibi ürünle ilgisiz konular
const IRRELEVANT_PATTERNS = [
  /\b(kargo|kargocu)\b/i,
  /\b(paket|paketleme|ambalaj)\b/i,
  /\b(teslimat|teslim)\b/i,
  /\b(kurye)\b/i,
  /\b(hızlı geldi|çabuk geldi|geç geldi|geç kaldı)\b/i,
  /\b(satıcı|mağaza)\s*(ile\s*)?(iletişim|ilgili)/i,
  /\b(fatura|iade|iade ettim)\b/i,
  /^teşekkür(ler)?\.?$/i,
  /^(güzel|iyi|süper)\s*(kargo|teslimat)/i,
];

// Bot yorum kalıpları
const BOT_PATTERNS = [
  /^.{0,10}$/, // 10 karakterden kısa
  /^[.!?…]+$/, // Sadece noktalama
  /^(güzel|harika|süper|mükemmel|kötü|berbat|iyi|fena|idare)\.?$/i, // Tek kelimelik
  /(.)\1{4,}/, // 4+ tekrarlayan karakter (aaaaaaa)
  /^[\s\p{Emoji}]+$/u, // Sadece emoji
  /^(\w+\s?){1,2}[.!]?$/, // 1-2 kelimelik anlamsız
];

// Ürünle ilgisiz olabilecek anahtar kelimeler (skor bazlı)
const IRRELEVANT_KEYWORDS = {
  'kargo': 3, 'teslimat': 3, 'paket': 2, 'ambalaj': 2,
  'kurye': 3, 'kutu': 1, 'satıcı': 2, 'mağaza': 1,
  'fatura': 2, 'iade': 1, 'hediye': 1, 'paketleme': 2
};

// Ürünle ilgili önemli anahtar kelimeler (pozitif skor)
const RELEVANT_KEYWORDS = {
  'kalite': 3, 'malzeme': 3, 'kumaş': 3, 'dikiş': 3,
  'renk': 2, 'beden': 2, 'boyut': 2, 'ölçü': 2,
  'kullanım': 2, 'performans': 3, 'dayanıklı': 3, 'sağlam': 3,
  'rahat': 2, 'güzel': 1, 'kötü': 1, 'pil': 2,
  'ekran': 3, 'ses': 2, 'kamera': 3, 'işlemci': 3,
  'hafıza': 2, 'batarya': 3, 'şarj': 2, 'hız': 2,
  'tasarım': 2, 'görünüm': 2, 'fonksiyon': 2
};

class FilterAgent {
  /**
   * Yorumları filtrele
   * @param {Array} reviews - Ham yorumlar
   * @returns {Object} Filtrelenmiş sonuçlar
   */
  filterReviews(reviews) {
    if (!reviews || reviews.length === 0) {
      return { filtered: [], removed: [], stats: { total: 0, kept: 0, botRemoved: 0, irrelevantRemoved: 0 } };
    }

    const filtered = [];
    const removed = [];
    let botRemoved = 0;
    let irrelevantRemoved = 0;

    for (const review of reviews) {
      const text = review.text.trim();

      // Bot yorum kontrolü
      if (this.isBotReview(text)) {
        removed.push({ ...review, reason: 'bot' });
        botRemoved++;
        continue;
      }

      // İlgisizlik kontrolü
      const relevanceScore = this.calculateRelevanceScore(text);
      if (relevanceScore < -2) {
        removed.push({ ...review, reason: 'irrelevant', score: relevanceScore });
        irrelevantRemoved++;
        continue;
      }

      // Duplicate kontrolü
      if (filtered.some(r => this.isSimilar(r.text, text))) {
        removed.push({ ...review, reason: 'duplicate' });
        continue;
      }

      filtered.push({
        ...review,
        relevanceScore,
        sentiment: this.detectSentiment(text, review.rating)
      });
    }

    // Relevance skora göre sırala (en alakalı en üstte)
    filtered.sort((a, b) => b.relevanceScore - a.relevanceScore);

    return {
      filtered,
      removed,
      stats: {
        total: reviews.length,
        kept: filtered.length,
        botRemoved,
        irrelevantRemoved,
        duplicateRemoved: removed.filter(r => r.reason === 'duplicate').length,
        sentimentBreakdown: {
          positive: filtered.filter(r => r.sentiment === 'positive').length,
          neutral: filtered.filter(r => r.sentiment === 'neutral').length,
          negative: filtered.filter(r => r.sentiment === 'negative').length
        }
      }
    };
  }

  isBotReview(text) {
    return BOT_PATTERNS.some(pattern => pattern.test(text));
  }

  calculateRelevanceScore(text) {
    let score = 0;
    const lowerText = text.toLowerCase();

    // İlgisiz kelime kontrolü
    for (const [keyword, weight] of Object.entries(IRRELEVANT_KEYWORDS)) {
      if (lowerText.includes(keyword)) score -= weight;
    }

    // İlgili kelime kontrolü
    for (const [keyword, weight] of Object.entries(RELEVANT_KEYWORDS)) {
      if (lowerText.includes(keyword)) score += weight;
    }

    // Regex pattern kontrolü
    for (const pattern of IRRELEVANT_PATTERNS) {
      if (pattern.test(text)) score -= 3;
    }

    // Uzun ve detaylı yorumlar bonus alır
    if (text.length > 100) score += 1;
    if (text.length > 200) score += 1;

    return score;
  }

  isSimilar(text1, text2) {
    if (text1 === text2) return true;
    const words1 = new Set(text1.toLowerCase().split(/\s+/));
    const words2 = new Set(text2.toLowerCase().split(/\s+/));
    const intersection = [...words1].filter(w => words2.has(w));
    const union = new Set([...words1, ...words2]);
    return intersection.length / union.size > 0.8;
  }

  detectSentiment(text, rating) {
    // Metin analizi her zaman yap
    const positiveWords = ['güzel', 'harika', 'mükemmel', 'süper', 'kaliteli', 'memnun', 'tavsiye',
      'beğendim', 'sağlam', 'iyi', 'sevdim', 'hoş', 'pratik', 'başarılı', 'teşekkür',
      'aldım', 'memnunum', 'güzeldi', 'ederim', 'bayıldım', 'muhteşem', 'şık'];
    const negativeWords = ['kötü', 'berbat', 'bozuk', 'pişman', 'kalitesiz', 'memnun değil',
      'iade', 'sorunlu', 'çürük', 'leş', 'rezalet', 'korkunç', 'çalışmıyor', 'kırık',
      'sahte', 'dolandırıcı', 'almayın', 'pişmanım', 'hayal kırıklığı', 'boktan'];
    const lower = text.toLowerCase();
    const posCount = positiveWords.filter(w => lower.includes(w)).length;
    const negCount = negativeWords.filter(w => lower.includes(w)).length;

    // Puan güvenilir ise (1-5 arası gerçek bir değer) ve metin analizi çelişmiyorsa puanı kullan
    if (rating >= 4 && negCount <= posCount) return 'positive';
    if (rating <= 2 && rating > 0 && posCount <= negCount) return 'negative';
    if (rating === 3) return 'neutral';

    // Puan 0 (bilinmeyen) veya puan ile metin çelişiyorsa → metin analizine güven
    if (posCount > negCount) return 'positive';
    if (negCount > posCount) return 'negative';

    // Hiçbir ipucu yoksa ve puan varsa puanı kullan
    if (rating >= 4) return 'positive';
    if (rating <= 2 && rating > 0) return 'negative';

    return 'neutral';
  }
}

module.exports = { FilterAgent };
