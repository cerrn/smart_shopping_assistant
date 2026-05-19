const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const cheerio = require('cheerio');

puppeteer.use(StealthPlugin());

const SITE_CONFIGS = {
  'trendyol.com': {
    name: 'Trendyol',
    selectors: {
      productName: 'h1',
      price: '[class*="price"], span.prc-dsc, span.prc-slg',
      originalPrice: 'span.prc-org, [class*="originalPrice"]',
      rating: '[class*="rating"]',
      reviewCount: '[class*="review"] a, .rvw-cnt-tx',
      features: 'li.detail-attr-item, .detail-attr-container li',
      reviewContainer: '.review-list .review, .review-list > div',
      reviewText: '[class^="comment-body"], .review-comment, p',
      reviewRating: '.review-stars, [class*="star"] [class*="full"]',
      productImage: 'img.detail-section-img, .gallery-container img',
      category: '.breadcrumb a, .brdcrmb a'
    },
    reviewPageUrl: (url) => `${url.split('?')[0]}/yorumlar`
  },
  'hepsiburada.com': {
    name: 'Hepsiburada',
    selectors: {
      productName: 'h1',
      price: '[data-test-id="price-current-price"], [class*="price"] span, [class*="fiyat"]',
      originalPrice: '[data-test-id="price-old-price"]',
      rating: '[class*="rating"], [data-test-id="review-rating"]',
      reviewCount: '[class*="ReviewSummary"] [class*="totalReview"], [data-test-id="review-count"]',
      features: 'table tr, [class*="tech-spec"] tr, [class*="feature"] li',
      reviewContainer: '[class*="ReviewCard"], [class*="review-item"], [data-test-id="review-card"]',
      reviewText: '[class*="ReviewCard"] p, [class*="comment"], [class*="review-text"]',
      reviewRating: '[class*="ReviewCard"] [class*="rating"], [class*="star"]',
      productImage: 'img[class*="product"], [data-test-id="product-image"] img',
      category: '.breadcrumb a, nav a'
    },
    reviewPageUrl: (url) => url
  },
  'amazon.com.tr': {
    name: 'Amazon',
    selectors: {
      productName: '#productTitle',
      price: '.priceToPay .a-price-whole, #corePrice_feature_div .a-price-whole, span.a-price-whole',
      originalPrice: '.a-price.a-text-price span.a-offscreen',
      rating: '#acrPopover span.a-icon-alt, .a-icon-alt',
      reviewCount: '#acrCustomerReviewText',
      features: '#feature-bullets ul li, #productDetails_techSpec_section_1 tr',
      reviewContainer: '[data-hook="review"]',
      reviewText: '[data-hook="review-body"] span',
      reviewRating: '[data-hook="review-star-rating"] span.a-icon-alt',
      productImage: '#landingImage, #imgBlkFront',
      category: '#wayfinding-breadcrumbs_feature_div a'
    },
    reviewPageUrl: (url) => {
      const match = url.match(/\/dp\/([A-Z0-9]+)/i);
      return match ? `https://www.amazon.com.tr/product-reviews/${match[1]}` : url;
    }
  }
};

class ScrapingAgent {
  constructor() { this.browser = null; }

  detectSite(url) {
    for (const [domain, config] of Object.entries(SITE_CONFIGS)) {
      if (url.includes(domain)) return { domain, config };
    }
    throw new Error('Desteklenmeyen site. Desteklenen: Trendyol, Hepsiburada, Amazon');
  }

  async getBrowser() {
    if (!this.browser || !this.browser.isConnected()) {
      this.browser = await puppeteer.launch({
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
               '--disable-blink-features=AutomationControlled', '--lang=tr-TR'],
        defaultViewport: { width: 1920, height: 1080 }
      });
    }
    return this.browser;
  }

  async scrapeProduct(url) {
    const { domain, config } = this.detectSite(url);
    const browser = await this.getBrowser();
    const page = await browser.newPage();
    try {
      await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
      await page.setExtraHTTPHeaders({ 'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8' });

      console.log(`[ScrapingAgent] Sayfa yükleniyor: ${url}`);
      await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 });
      await new Promise(r => setTimeout(r, 4000));
      await this.dismissPopups(page);
      await this.autoScroll(page);

      const html = await page.content();
      const $ = cheerio.load(html);
      console.log(`[ScrapingAgent] HTML: ${html.length} karakter`);

      // 1. JSON-LD'den çek (en güvenilir)
      let productData = this.extractFromJsonLd($, url, domain, config);

      // 2. Meta tag'lardan tamamla
      const metaData = this.extractFromMetaTags($, url, domain, config);
      productData = this.mergeData(productData, metaData);

      // 3. CSS selector'lardan tamamla
      const selectorData = this.extractFromSelectors($, config, url, domain);
      productData = this.mergeData(productData, selectorData);

      console.log(`[ScrapingAgent] Ürün: "${productData.name}", Fiyat: ${productData.price} TL, Puan: ${productData.rating}`);

      // 4. Yorumları çek
      productData.reviews = await this.scrapeReviews(page, $, config, url);
      // Yıldız dağılımı log'u
      const ratingDist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 0: 0 };
      for (const r of productData.reviews) { ratingDist[r.rating] = (ratingDist[r.rating] || 0) + 1; }
      console.log(`[ScrapingAgent] ${productData.reviews.length} yorum çekildi | Yıldız dağılımı: ⭐1=${ratingDist[1]} ⭐2=${ratingDist[2]} ⭐3=${ratingDist[3]} ⭐4=${ratingDist[4]} ⭐5=${ratingDist[5]} bilinmeyen=${ratingDist[0]}`);

      return productData;
    } catch (error) {
      console.error(`[ScrapingAgent] Hata:`, error.message);
      throw new Error(`Ürün bilgileri çekilemedi (${config.name}): ${error.message}`);
    } finally {
      await page.close();
    }
  }

  // ---- JSON-LD ----
  extractFromJsonLd($, url, domain, config) {
    const data = this.emptyProduct(url, domain, config);

    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const json = JSON.parse($(el).html());
        // ProductGroup veya Product tipini bul
        const product = this.findProductInJsonLd(json);
        if (!product) return;

        if (product.name) data.name = product.name;
        if (product.manufacturer) data.brand = product.manufacturer;
        if (product.brand) {
          data.brand = typeof product.brand === 'string' ? product.brand : (product.brand.name || data.brand);
        }
        if (product.description) data.description = product.description;

        // Resim
        if (product.image) {
          if (typeof product.image === 'string') data.imageUrl = product.image;
          else if (product.image.contentUrl) {
            const urls = product.image.contentUrl;
            data.imageUrl = Array.isArray(urls) ? urls[0] : urls;
          } else if (Array.isArray(product.image)) {
            data.imageUrl = product.image[0];
          } else if (product.image.url) {
            data.imageUrl = product.image.url;
          }
        }

        // Fiyat (offers veya hasVariant içinden)
        const offers = product.offers || product.offer;
        if (offers) {
          this.extractPriceFromOffers(offers, data);
        }
        if (product.hasVariant && Array.isArray(product.hasVariant)) {
          for (const variant of product.hasVariant) {
            if (variant.offers) {
              this.extractPriceFromOffers(variant.offers, data);
              if (data.price > 0) break;
            }
          }
        }

        // Puan
        const rating = product.aggregateRating;
        if (rating) {
          data.rating = parseFloat(rating.ratingValue) || 0;
          data.reviewCount = parseInt(rating.reviewCount || rating.ratingCount) || 0;
        }

        if (product.category) data.category = product.category;
      } catch (e) { /* devam */ }
    });

    return data;
  }

  extractPriceFromOffers(offers, data) {
    const offerList = Array.isArray(offers) ? offers : [offers];
    for (const offer of offerList) {
      if (offer.price && parseFloat(offer.price) > 0) {
        data.price = parseFloat(offer.price);
        break;
      }
      if (offer.lowPrice) {
        data.price = parseFloat(offer.lowPrice);
        break;
      }
    }
  }

  findProductInJsonLd(json) {
    if (!json) return null;
    if (json['@type'] === 'Product' || json['@type'] === 'ProductGroup') return json;
    if (Array.isArray(json)) {
      for (const item of json) {
        const found = this.findProductInJsonLd(item);
        if (found) return found;
      }
    }
    if (json['@graph']) return this.findProductInJsonLd(json['@graph']);
    return null;
  }

  // ---- Meta Tags ----
  extractFromMetaTags($, url, domain, config) {
    const data = this.emptyProduct(url, domain, config);
    data.name = $('meta[property="og:title"]').attr('content')?.split(' - ')[0]?.trim() || '';
    data.imageUrl = $('meta[property="og:image"]').attr('content') || '';
    const priceStr = $('meta[property="product:price:amount"]').attr('content') || '';
    if (priceStr) data.price = parseFloat(priceStr) || 0;
    return data;
  }

  // ---- CSS Selectors ----
  extractFromSelectors($, config, url, domain) {
    const s = config.selectors;
    const data = this.emptyProduct(url, domain, config);

    // Ürün adı
    const name = this.getText($, s.productName);
    if (name) data.name = name;

    // Fiyat — sayı içeren ilk eşleşmeyi al
    for (const sel of s.price.split(',')) {
      const text = $(sel.trim()).first().text().trim();
      const price = this.cleanPrice(text);
      if (price > 0) { data.price = price; break; }
    }

    // Orijinal fiyat
    const origText = this.getText($, s.originalPrice);
    if (origText) data.originalPrice = this.cleanPrice(origText);

    // Puan
    const ratingText = this.getText($, s.rating);
    if (ratingText) {
      const match = ratingText.match(/([\d][.,]\d)/);
      if (match) data.rating = parseFloat(match[1].replace(',', '.'));
    }

    // Yorum sayısı
    const rcText = this.getText($, s.reviewCount);
    if (rcText) {
      const num = rcText.match(/(\d[\d.]*)/);
      if (num) data.reviewCount = parseInt(num[1].replace(/\./g, '')) || 0;
    }

    // Resim
    for (const sel of s.productImage.split(',')) {
      const el = $(sel.trim()).first();
      const src = el.attr('src') || el.attr('data-src') || '';
      if (src.startsWith('http')) { data.imageUrl = src; break; }
    }

    // Kategori
    const cats = [];
    $(s.category.split(',').join(',')).each((_, el) => {
      const t = $(el).text().trim();
      if (t && t.length > 1 && !['Ana Sayfa', 'Anasayfa'].includes(t)) cats.push(t);
    });
    if (cats.length) data.category = cats.join(' > ');

    return data;
  }

  // ---- Yorumları Çek ----
  async scrapeReviews(page, $, config, url) {
    let reviews = [];

    // Ana sayfadaki yorumları page.evaluate ile çek (computed styles erişimi için)
    reviews = await this.extractReviewsWithEvaluate(page);
    console.log(`[ScrapingAgent] Ana sayfadan ${reviews.length} yorum`);

    // Yorum sayfasına git
    try {
      const reviewUrl = config.reviewPageUrl(url);
      console.log(`[ScrapingAgent] Yorum sayfası: ${reviewUrl}`);
      await page.goto(reviewUrl, { waitUntil: 'networkidle2', timeout: 30000 });
      await new Promise(r => setTimeout(r, 3000));
      await this.autoScroll(page, 40); // 40 scroll ile yaklaşık 100+ yorum yüklenir

      const pageReviews = await this.extractReviewsWithEvaluate(page);
      // Duplicate kontrolü ile ekle
      for (const pr of pageReviews) {
        if (!reviews.some(r => r.text === pr.text)) reviews.push(pr);
      }
      console.log(`[ScrapingAgent] Yorum sayfasından toplam ${reviews.length} yorum`);

      // Ek sayfalar (max 3)
      for (let i = 0; i < 3 && reviews.length < 80; i++) {
        try {
          const nextBtn = await page.$('a[rel="next"], .paginator-next, [class*="next"]');
          if (!nextBtn) break;
          await nextBtn.click();
          await new Promise(r => setTimeout(r, 3000));
          await this.autoScroll(page);
          const prev = reviews.length;
          const moreReviews = await this.extractReviewsWithEvaluate(page);
          for (const pr of moreReviews) {
            if (!reviews.some(r => r.text === pr.text)) reviews.push(pr);
          }
          if (reviews.length === prev) break;
        } catch { break; }
      }
    } catch (e) {
      console.warn('[ScrapingAgent] Yorum sayfası hatası:', e.message);
    }

    return reviews;
  }

  /**
   * page.evaluate ile yorum ve yıldız puanını doğru çeker
   * Trendyol'da yıldızlar CSS width oranıyla belirleniyor
   */
  async extractReviewsWithEvaluate(page) {
    return await page.evaluate(() => {
      const results = [];
      const reviewEls = document.querySelectorAll('.review');

      reviewEls.forEach(rev => {
        // Yorum metni
        let text = '';
        const commentBody = rev.querySelector('[class^="comment-body"]');
        if (commentBody) text = commentBody.textContent.trim();
        if (!text) {
          const reviewComment = rev.querySelector('.review-comment');
          if (reviewComment) text = reviewComment.textContent.trim();
        }
        if (!text || text.length < 5) return;

        // Yıldız puanı
        let rating = 0;
        const starContainer = rev.querySelector('.star-rating-star-container');
        const fullStar = rev.querySelector('.star-rating-full-star');
        if (starContainer && fullStar) {
          const containerWidth = starContainer.getBoundingClientRect().width;
          if (containerWidth > 0) {
            // Trendyol padding-inline-end ile dolu alanı kontrol ediyor
            // padding-inline-end: 0px → 5 yıldız (tam dolu)
            // padding-inline-end: 64px → 1 yıldız (80px container'da)
            const paddingEnd = parseFloat(window.getComputedStyle(fullStar).paddingInlineEnd) || 0;
            const filledWidth = containerWidth - paddingEnd;
            rating = Math.round((filledWidth / containerWidth) * 5);
            rating = Math.max(1, Math.min(5, rating));
          }
        }

        // Amazon ve Hepsiburada fallback: metin tabanlı puan
        if (rating === 0) {
          const altRating = rev.querySelector('[data-hook="review-star-rating"] .a-icon-alt, [class*="rating"]');
          if (altRating) {
            const match = altRating.textContent.match(/([\d][.,]\d)/);
            if (match) rating = Math.round(parseFloat(match[1].replace(',', '.')));
          }
        }

        results.push({
          text: text.substring(0, 500),
          rating: rating || 0,
          user: 'Kullanıcı'
        });
      });

      return results;
    });
  }

  extractReviewsFromHtml($, s, reviews) {
    // Yorum container'larını bul
    const containers = s.reviewContainer.split(',').map(c => c.trim());
    for (const containerSel of containers) {
      $(containerSel).each((_, el) => {
        const $el = $(el);

        // Yorum metnini bul — birden fazla strateji dene
        let text = '';

        // 1. Belirli selector'lardan
        const textSels = s.reviewText.split(',').map(c => c.trim());
        for (const ts of textSels) {
          const found = $el.find(ts).first().text().trim();
          if (found && found.length > 10) { text = found; break; }
        }

        // 2. comment-body ile başlayan class'lardan (Trendyol pattern)
        if (!text || text.length < 10) {
          $el.find('[class^="comment-body"]').each((_, cb) => {
            const t = $(cb).text().trim();
            if (t.length > text.length) text = t;
          });
        }

        // 3. Direkt element text'i (son çare)
        if (!text || text.length < 10) {
          const directText = $el.find('.review-comment').text().trim();
          if (directText.length > 10) text = directText;
        }

        if (!text || text.length < 5) return;
        if (reviews.some(r => r.text === text)) return;

        // Puan
        let rating = 0;
        const starEl = $el.find('.review-stars, [class*="star"]').first();
        if (starEl.length) {
          const fullStars = starEl.find('[class*="full"]').length;
          if (fullStars > 0) rating = fullStars;
        }
        if (!rating) {
          const rText = $el.find(s.reviewRating.split(',')[0].trim()).first().text().trim();
          const rm = rText.match(/([\d,]+)/);
          if (rm) rating = parseFloat(rm[1].replace(',', '.'));
        }

        reviews.push({
          text: text.substring(0, 500),
          rating,
          user: 'Kullanıcı'
        });
      });
    }
  }

  // ---- Yardımcılar ----
  emptyProduct(url, domain, config) {
    return {
      name: 'Bilinmeyen Ürün', price: 0, originalPrice: 0, discount: 0,
      rating: 0, reviewCount: 0, features: {}, imageUrl: '', category: 'Genel',
      url, site: config.name, domain, brand: '', description: '', reviews: []
    };
  }

  mergeData(base, extra) {
    const result = { ...base };
    for (const [key, value] of Object.entries(extra)) {
      if (key === 'features') {
        result.features = { ...result.features, ...value };
      } else if (key === 'reviews') {
        continue; // reviews ayrı yönetilir
      } else if (value && value !== 'Bilinmeyen Ürün' && value !== 'Genel' && value !== 0 && value !== '') {
        if (!result[key] || result[key] === 'Bilinmeyen Ürün' || result[key] === 'Genel' || result[key] === 0 || result[key] === '') {
          result[key] = value;
        }
      }
    }
    if (result.originalPrice > 0 && result.price > 0 && result.originalPrice > result.price) {
      result.discount = Math.round((1 - result.price / result.originalPrice) * 100);
    }
    return result;
  }

  getText($, selectorStr) {
    if (!selectorStr) return '';
    for (const sel of selectorStr.split(',')) {
      const t = $(sel.trim()).first().text().trim();
      if (t) return t;
    }
    return '';
  }

  cleanPrice(text) {
    if (!text) return 0;
    // "419 TL" veya "1.299,99 TL" formatlarını yakala
    const match = text.match(/([\d.]+[,]?\d*)/);
    if (!match) return 0;
    return parseFloat(match[1].replace(/\./g, '').replace(',', '.')) || 0;
  }

  async dismissPopups(page) {
    const sels = ['button[id*="cookie"]', 'button[class*="cookie"]', '#onetrust-accept-btn-handler', 'button[class*="accept"]'];
    for (const sel of sels) {
      try { await page.click(sel); await new Promise(r => setTimeout(r, 500)); } catch {}
    }
  }

  async autoScroll(page, maxScrolls = 20) {
    await page.evaluate(async (max) => {
      await new Promise(r => {
        let scrolls = 0;
        const timer = setInterval(() => {
          window.scrollBy(0, 600);
          scrolls++;
          // Sayfa sonuna gelindiyse veya maxScrolls aşıldıysa dur
          if (scrolls >= max || (window.innerHeight + window.scrollY) >= document.body.scrollHeight) {
            clearInterval(timer);
            r();
          }
        }, 300);
      });
    }, maxScrolls);
    await new Promise(r => setTimeout(r, 1500));
  }

  async close() {
    if (this.browser) { await this.browser.close(); this.browser = null; }
  }
}

module.exports = { ScrapingAgent };
