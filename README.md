# Akıllı Alışveriş Asistanı 🛒🤖

Akıllı Alışveriş Asistanı, Trendyol, Hepsiburada ve Amazon gibi popüler e-ticaret sitelerindeki ürünleri sizin için analiz eden, yorumları süzgeçten geçiren ve Gemini API gücüyle ürün hakkında tarafsız bir rapor sunan Electron tabanlı bir masaüstü uygulamasıdır.

## 🌟 Özellikler

- **🤖 Akıllı Analiz (Gemini 3.1 Flash Lite):** Ürünün teknik özelliklerini, fiyat/performans oranını ve yorumları analiz ederek size özet raporlar sunar.
- **🧹 Gelişmiş Yorum Filtreleme:** Bot, sahte ve ürünle ilgisiz (kargo, paketleme vb.) yorumları otomatik olarak tespit edip analiz dışında bırakır.
- **🔍 3 Katmanlı Veri Çekme:** Sitelerdeki güncel DOM yapısına, JSON-LD yapısal verilerine ve Meta taglarına dayalı güçlü bir Scraping motoruna sahiptir.
- **⚖️ Ürün Karşılaştırma:** Birden fazla ürün linki vererek ürünler arasında kıyaslama yapılmasını sağlayabilirsiniz.
- **📊 Offline Veri Desteği:** Büyük ürün yorumu Excel (`.xlsx`) veri setlerini okuyup belleğe alarak analiz süreçlerini destekler.

## 🛠 Teknolojiler

- **Frontend & Backend:** Electron, HTML/CSS/JavaScript
- **Scraping:** Puppeteer, Puppeteer-Stealth, Cheerio
- **Yapay Zeka:** `@google/genai` (Gemini API)
- **Veri İşleme:** xlsx

## 🚀 Kurulum

1. Depoyu bilgisayarınıza klonlayın:
   ```bash
   git clone https://github.com/KULLANICI_ADI/smart-shopping-assistant.git
   cd smart-shopping-assistant
   ```

2. Gerekli kütüphaneleri yükleyin:
   ```bash
   npm install
   ```

3. `.env` dosyasını oluşturun. Depoda örnek bir dosya bulunmaktadır (`.env.example`).
   ```bash
   cp .env.example .env
   ```
   İçerisine kendi Gemini API anahtarınızı girin:
   ```env
   GEMINI_API_KEY=sizin_api_anahtariniz_buraya
   ```

4. Uygulamayı başlatın:
   ```bash
   npm start
   ```

## 📂 Klasör Yapısı

```
📦 Smart_shopping_asistant
 ┣ 📂 src
 ┃ ┣ 📂 agents
 ┃ ┃ ┣ 📜 filter-agent.js         # Yorum filtreleme ve sentiment analizi
 ┃ ┃ ┣ 📜 review-analysis-agent.js # Gemini ile ürün yorumlama
 ┃ ┃ ┗ 📜 scraping-agent.js       # E-ticaret sitelerinden veri çekme
 ┃ ┣ 📂 main
 ┃ ┃ ┗ 📜 main.js                 # Electron ana (arka plan) süreci
 ┃ ┣ 📂 renderer
 ┃ ┃ ┣ 📜 app.js                  # Frontend iş mantığı (chat ekranı vb.)
 ┃ ┃ ┣ 📜 index.css               # Stil dosyası
 ┃ ┃ ┗ 📜 index.html              # Arayüz
 ┃ ┗ 📂 services
 ┃   ┣ 📜 dataset-service.js      # XLSX veri seti okuyucu
 ┃   ┗ 📜 gemini-service.js       # Gemini API bağlantısı ve hata yönetimi
 ┣ 📂 data                        # Offline veri setleri (xlsx formatında - gitignore)
 ┣ 📜 .env                        # Çevre değişkenleri (gitignore)
 ┣ 📜 .gitignore
 ┣ 📜 package.json
 ┗ 📜 README.md
```

## 🎯 Kullanım

- Uygulama açıldığında alt kısımdaki chat alanına analiz edilmesini istediğiniz bir Trendyol, Amazon veya Hepsiburada linkini yapıştırın.
- Asistan, ürün sayfasını tarayacak, yorumları ayıklayacak ve "Bu ürünü neden almalıyım / neden almamalıyım?" şeklinde size bir rapor sunacaktır.
- Geçmiş analizler sol menüde birikmektedir; onlara tıklayarak istediğiniz zaman eski değerlendirmelerinize dönebilirsiniz.

## 🤝 Katkıda Bulunma

Projeye katkıda bulunmak isterseniz lütfen bir PR (Pull Request) oluşturun. Yeni e-ticaret siteleri eklemek isterseniz `src/agents/scraping-agent.js` içerisindeki `SITE_CONFIGS` objesini inceleyebilirsiniz.

## 📄 Lisans

Bu proje MIT lisansı ile lisanslanmıştır.
