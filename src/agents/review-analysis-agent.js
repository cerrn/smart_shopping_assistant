/**
 * Review Analysis Agent - Gemini API ile yorum analizi ve ürün değerlendirmesi
 */
class ReviewAnalysisAgent {
  constructor(geminiService) {
    this.gemini = geminiService;
  }

  async analyzeProduct({ product, filteredReviews, datasetInsights }) {
    const reviewsSummary = this.prepareReviewsSummary(filteredReviews);
    const stats = filteredReviews?.stats || {};
    const sentiment = stats.sentimentBreakdown || { positive: 0, neutral: 0, negative: 0 };
    const prompt = `Sen bir ürün analiz uzmanısın. Aşağıdaki ürün bilgilerini ve GERÇEK kullanıcı yorumlarını analiz et.
Bot yorumları ve ürünle ilgisiz yorumlar (kargo, paketleme vb.) zaten filtrelenmiş durumda.

## Ürün Bilgileri
- **Ad:** ${product.name}
- **Fiyat:** ${product.price} TL ${product.originalPrice ? `(İndirimli, orijinal: ${product.originalPrice} TL, %${product.discount} indirim)` : ''}
- **Puan:** ${product.rating}/5
- **Yorum Sayısı:** ${product.reviewCount}
- **Kategori:** ${product.category}
- **Site:** ${product.site}
${Object.keys(product.features || {}).length > 0 ? `- **Özellikler:** ${JSON.stringify(product.features)}` : ''}

## Filtrelenmiş Yorum İstatistikleri
- Toplam: ${stats.total || 0} yorum
- Kaliteli: ${stats.kept || 0} yorum
- Bot olarak filtrelenen: ${stats.botRemoved || 0}
- İlgisiz olarak filtrelenen: ${stats.irrelevantRemoved || 0}
- Pozitif: ${sentiment.positive}
- Nötr: ${sentiment.neutral}
- Negatif: ${sentiment.negative}

## Yorumlar
${reviewsSummary}

${datasetInsights ? `## Veri Seti Karşılaştırması\n${datasetInsights}` : ''}

Lütfen şu formatta analiz yap:

### 📊 Genel Değerlendirme
[10 üzerinden puan] ve kısa özet

### ✅ Güçlü Yönler
- [Madde madde]

### ⚠️ Zayıf Yönler
- [Madde madde]

### 💡 Kimler İçin Uygun
- [Hedef kitle]

### 🏷️ Fiyat/Performans Değerlendirmesi
[Fiyatına değer mi?]

### 📌 Sonuç
[Kısa tavsiye]`;

    const response = await this.gemini.sendSingleMessage(prompt);
    return response;
  }

  async compareProducts(products) {
    let productsInfo = '';
    products.forEach((p, i) => {
      const { product, filteredReviews } = p;
      const fr = new (require('./filter-agent').FilterAgent)().filterReviews(product.reviews);
      const reviews = filteredReviews || fr;
      productsInfo += `
## Ürün ${i + 1}: ${product.name}
- **Site:** ${product.site}
- **Fiyat:** ${product.price} TL
- **Puan:** ${product.rating}/5
- **Yorum Sayısı:** ${product.reviewCount}
- **Kategori:** ${product.category}
${Object.keys(product.features).length > 0 ? `- **Özellikler:** ${JSON.stringify(product.features)}` : ''}
- **Pozitif Yorum:** ${reviews.stats?.sentimentBreakdown?.positive || 0}
- **Negatif Yorum:** ${reviews.stats?.sentimentBreakdown?.negative || 0}
- **Örnek Yorumlar:**
${(reviews.filtered || []).slice(0, 5).map(r => `  - "${r.text.substring(0, 150)}"`).join('\n')}
---`;
    });

    const prompt = `Sen bir alışveriş uzmanısın. Aşağıdaki ${products.length} ürünü karşılaştır ve kullanıcıya en iyi seçimi yapmasında yardımcı ol.

${productsInfo}

Lütfen şu formatta karşılaştırma yap:

### ⚖️ Karşılaştırma Tablosu
[Her ürünün güçlü/zayıf yönlerini karşılaştır]

### 🏆 Kazanan
[Hangi ürün daha iyi ve neden]

### 💰 Fiyat/Performans
[Hangi ürün paraya daha çok değer]

### 📌 Tavsiye
[Kısa ve net tavsiye]`;

    return await this.gemini.sendSingleMessage(prompt);
  }

  prepareReviewsSummary(filteredReviews) {
    const reviews = filteredReviews?.filtered || [];
    if (reviews.length === 0) return 'Yorum bulunamadı.';
    const topReviews = reviews.slice(0, 30);
    return topReviews.map((r, i) => {
      const ratingStr = (r.rating && r.rating >= 1) ? ` ⭐${r.rating}` : '';
      return `${i + 1}. [${r.sentiment || 'bilinmiyor'}${ratingStr}] "${r.text.substring(0, 200)}"`;
    }).join('\n');
  }
}

module.exports = { ReviewAnalysisAgent };
