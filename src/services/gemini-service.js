/**
 * Gemini Service - Google Gemini API bağlantısı ve chat yönetimi
 * Rate limit yönetimi ve otomatik retry desteği ile
 */
const { GoogleGenAI } = require('@google/genai');

const SYSTEM_INSTRUCTION = `Sen "Akıllı Alışveriş Asistanı" adlı bir yapay zeka asistanısın. Görevin, kullanıcılara online alışverişlerinde yardımcı olmak.

Temel görevlerin:
1. Kullanıcının paylaştığı ürün linklerini analiz etmek
2. Ürün yorumlarını değerlendirmek (bot yorumlarını ve ürünle ilgisiz yorumları görmezden gelerek)
3. Ürünün güçlü ve zayıf yönlerini belirlemek
4. Kullanıcının ihtiyaçlarına göre ürün tavsiyesi vermek
5. Birden fazla ürün linki verildiğinde karşılaştırma yapmak

Kurallar:
- Her zaman Türkçe yanıt ver
- Objektif ve tarafsız ol
- Yorumlardan elde edilen gerçek verilere dayalı değerlendirme yap
- Kargo, paketleme, teslimat gibi ürünle ilgisiz konuları değerlendirmeye dahil etme
- Tekrarlayan/bot yorumları görmezden gel
- Fiyat/performans değerlendirmesi yap
- Kullanıcının sorularına detaylı ve yardımcı yanıtlar ver
- Markdown formatında yanıt ver (başlıklar, listeler, kalın metin vb.)
- Emoji kullanarak yanıtları görsel olarak zenginleştir`;

// Kullanılacak model
const MODELS = [
  'gemini-3.1-flash-lite',
];

const MAX_RETRIES = 3;

class GeminiService {
  constructor(apiKey) {
    this.ai = new GoogleGenAI({ apiKey });
    this.model = MODELS[0];
    this.chatHistory = [];
    this.productContext = null;
    this.notifyStatus = null; // main.js'den ayarlanacak
  }

  /**
   * Rate limit hatalarında otomatik retry yapan wrapper
   */
  async callWithRetry(apiCall, retries = MAX_RETRIES) {
    let lastError;
    for (let attempt = 1; attempt <= retries; attempt++) {
      for (const model of MODELS) {
        try {
          return await apiCall(model);
        } catch (error) {
          lastError = error;
          const errorMsg = error.message || JSON.stringify(error);
          const isRateLimit = errorMsg.includes('429') || errorMsg.includes('RESOURCE_EXHAUSTED') || errorMsg.includes('quota');
          const isUnavailable = errorMsg.includes('503') || errorMsg.includes('UNAVAILABLE');
          const isNotFound = errorMsg.includes('404') || errorMsg.includes('NOT_FOUND');

          if (isNotFound) {
            console.log(`[GeminiService] Model bulunamadı: ${model}, sonraki deneniyor...`);
            continue; // Sonraki modele geç, bekleme
          }

          if (isRateLimit || isUnavailable) {
            const retryMatch = errorMsg.match(/retry\s*(?:in\s*)?([\d.]+)s/i);
            const waitSec = retryMatch ? Math.ceil(parseFloat(retryMatch[1])) + 2 : 15 * attempt;

            console.log(`[GeminiService] Rate limit (${model}), ${waitSec}s bekleniyor... (Deneme ${attempt}/${retries})`);
            if (this.notifyStatus) {
              this.notifyStatus(`⏳ API rate limit - ${waitSec} saniye bekleniyor (Deneme ${attempt}/${retries})...`);
            }
            await this.sleep(waitSec * 1000);
            continue;
          }

          throw error;
        }
      }
    }
    throw lastError || new Error('Gemini API rate limit aşıldı. Lütfen birkaç dakika bekleyip tekrar deneyin.');
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Chat mesajı gönder (bağlam ile)
   */
  async chat(message, context) {
    if (context && context !== this.productContext) {
      this.productContext = context;
    }

    const contents = [];

    if (this.chatHistory.length === 0) {
      contents.push({
        role: 'user',
        parts: [{ text: SYSTEM_INSTRUCTION }]
      });
      contents.push({
        role: 'model',
        parts: [{ text: 'Anladım! Ben Akıllı Alışveriş Asistanınızım. Bir ürün linki paylaşarak veya soru sorarak başlayabilirsiniz. 🛍️' }]
      });
    }

    for (const msg of this.chatHistory) {
      contents.push(msg);
    }

    let fullMessage = message;
    if (this.productContext) {
      fullMessage = `[Ürün Bağlamı: ${this.productContext}]\n\n${message}`;
    }

    contents.push({
      role: 'user',
      parts: [{ text: fullMessage }]
    });

    const response = await this.callWithRetry(async (model) => {
      return await this.ai.models.generateContent({
        model,
        contents
      });
    });

    const responseText = response.text || '';

    this.chatHistory.push({ role: 'user', parts: [{ text: message }] });
    this.chatHistory.push({ role: 'model', parts: [{ text: responseText }] });

    if (this.chatHistory.length > 40) {
      this.chatHistory = this.chatHistory.slice(-20);
    }

    return responseText;
  }

  /**
   * Tek seferlik mesaj gönder (analiz için, geçmişsiz)
   */
  async sendSingleMessage(prompt) {
    const response = await this.callWithRetry(async (model) => {
      return await this.ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: prompt }] }]
      });
    });

    return response.text || '';
  }

  setProductContext(context) {
    this.productContext = context;
  }

  resetChat() {
    this.chatHistory = [];
    this.productContext = null;
  }
}

module.exports = { GeminiService };
