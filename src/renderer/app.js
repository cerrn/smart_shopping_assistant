/* ==========================================
   Akıllı Alışveriş Asistanı - Frontend App
   ========================================== */

// Simple markdown parser (no external dependency in renderer)
function parseMarkdown(text) {
  if (!text) return '';
  let html = text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    // Headers
    .replace(/^### (.*$)/gm, '<h3>$1</h3>')
    .replace(/^## (.*$)/gm, '<h2>$1</h2>')
    .replace(/^# (.*$)/gm, '<h1>$1</h1>')
    // Bold & Italic
    .replace(/\*\*\*(.*?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    // Code
    .replace(/`(.*?)`/g, '<code>$1</code>')
    // Unordered lists
    .replace(/^\s*[-*]\s+(.*$)/gm, '<li>$1</li>')
    // Blockquote
    .replace(/^&gt;\s?(.*$)/gm, '<blockquote>$1</blockquote>')
    // Line breaks
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>');

  // Wrap consecutive <li> in <ul>
  html = html.replace(/(<li>.*?<\/li>(\s*<br>)?)+/g, (match) => {
    return '<ul>' + match.replace(/<br>/g, '') + '</ul>';
  });

  return '<p>' + html + '</p>';
}

// URL detection patterns
const URL_PATTERNS = [
  /https?:\/\/[^\s]+trendyol\.com[^\s]*/gi,
  /https?:\/\/[^\s]+hepsiburada\.com[^\s]*/gi,
  /https?:\/\/[^\s]+amazon\.com\.tr[^\s]*/gi,
];

function extractUrls(text) {
  const urls = [];
  for (const pattern of URL_PATTERNS) {
    const matches = text.match(pattern);
    if (matches) urls.push(...matches);
  }
  return [...new Set(urls)];
}

// State
let currentProduct = null;
let isProcessing = false;

// DOM Elements
const chatMessages = document.getElementById('chat-messages');
const chatInput = document.getElementById('chat-input');
const btnSend = document.getElementById('btn-send');
const btnNewChat = document.getElementById('btn-new-chat');
const historyList = document.getElementById('history-list');
const productPanel = document.getElementById('product-panel');
const productPanelContent = document.getElementById('product-panel-content');
const btnClosePanel = document.getElementById('btn-close-panel');
const apiKeyModal = document.getElementById('api-key-modal');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingText = document.getElementById('loading-text');

// ---- Event Listeners ----

btnSend.addEventListener('click', handleSend);

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    handleSend();
  }
});

// Auto-resize textarea
chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
});

btnNewChat.addEventListener('click', async () => {
  await electronAPI.resetChat();
  chatMessages.innerHTML = '';
  addWelcomeMessage();
  currentProduct = null;
  closeProductPanel();
});

btnClosePanel.addEventListener('click', closeProductPanel);

// Listen for analysis status updates
electronAPI.onAnalysisStatus((data) => {
  updateStatusMessage(data.message);
});

// Listen for API key missing
electronAPI.onApiKeyMissing(() => {
  apiKeyModal.classList.remove('hidden');
});

// ---- Functions ----

async function handleSend() {
  const text = chatInput.value.trim();
  if (!text || isProcessing) return;

  chatInput.value = '';
  chatInput.style.height = 'auto';

  // Detect URLs
  const urls = extractUrls(text);

  // Add user message
  addMessage('user', text);

  if (urls.length >= 2) {
    // Multiple URLs → comparison mode
    await handleComparison(urls);
  } else if (urls.length === 1) {
    // Single URL → product analysis
    await handleProductAnalysis(urls[0]);
  } else {
    // Regular chat message
    await handleChat(text);
  }
}

async function handleProductAnalysis(url) {
  isProcessing = true;
  btnSend.disabled = true;

  // Add status message
  const statusId = addStatusMessage('🔍 Ürün bilgileri çekiliyor...');

  try {
    const result = await electronAPI.analyzeProduct(url);

    removeStatusMessage(statusId);

    if (result.success) {
      const { product, filteredReviews, analysis } = result.data;

      // Show product panel
      showProductPanel(product, filteredReviews);

      // Show analysis in chat
      addMessage('bot', analysis);

      // Update history
      addHistoryItem(result.data);

      // Set context for follow-up questions
      currentProduct = product;
    } else {
      addMessage('bot', `❌ Ürün analizi başarısız oldu: ${result.error}\n\nLütfen geçerli bir Trendyol, Hepsiburada veya Amazon ürün linki deneyin.`);
    }
  } catch (error) {
    removeStatusMessage(statusId);
    addMessage('bot', `❌ Bir hata oluştu: ${error.message}`);
  }

  isProcessing = false;
  btnSend.disabled = false;
}

async function handleComparison(urls) {
  isProcessing = true;
  btnSend.disabled = true;

  const statusId = addStatusMessage(`⚖️ ${urls.length} ürün karşılaştırılıyor...`);

  try {
    const result = await electronAPI.compareProducts(urls);

    removeStatusMessage(statusId);

    if (result.success) {
      addMessage('bot', result.data.comparison, 'comparison-message');

      // Show first product in panel
      if (result.data.products.length > 0) {
        const first = result.data.products[0];
        const { FilterAgent } = { FilterAgent: null }; // Client-side, use pre-filtered data
        showProductPanel(first.product, first.filteredReviews);
      }
    } else {
      addMessage('bot', `❌ Karşılaştırma başarısız: ${result.error}`);
    }
  } catch (error) {
    removeStatusMessage(statusId);
    addMessage('bot', `❌ Bir hata oluştu: ${error.message}`);
  }

  isProcessing = false;
  btnSend.disabled = false;
}

async function handleChat(message) {
  isProcessing = true;
  btnSend.disabled = true;

  // Show typing indicator
  const typingId = addTypingIndicator();

  try {
    const context = currentProduct
      ? `Ürün: ${currentProduct.name}, Fiyat: ${currentProduct.price} TL, Puan: ${currentProduct.rating}/5`
      : null;

    const result = await electronAPI.sendMessage(message, context);

    removeTypingIndicator(typingId);

    if (result.success) {
      addMessage('bot', result.response);
    } else {
      addMessage('bot', `❌ Yanıt alınamadı: ${result.error}`);
    }
  } catch (error) {
    removeTypingIndicator(typingId);
    addMessage('bot', `❌ Bir hata oluştu: ${error.message}`);
  }

  isProcessing = false;
  btnSend.disabled = false;
}

// ---- UI Helpers ----

function addMessage(role, text, extraClass = '') {
  const div = document.createElement('div');
  div.className = `message ${role === 'user' ? 'user-message' : 'bot-message'} ${extraClass}`;

  const avatar = role === 'user' ? '👤' : '🤖';
  const bubbleContent = role === 'user' ? escapeHtml(text) : parseMarkdown(text);

  div.innerHTML = `
    <div class="message-avatar">${avatar}</div>
    <div class="message-content">
      <div class="message-bubble">${bubbleContent}</div>
    </div>
  `;

  chatMessages.appendChild(div);
  scrollToBottom();
}

function addStatusMessage(text) {
  const id = 'status-' + Date.now();
  const div = document.createElement('div');
  div.id = id;
  div.className = 'message status-message';
  div.innerHTML = `
    <div class="status-bubble">
      <div class="status-spinner"></div>
      <span>${text}</span>
    </div>
  `;
  chatMessages.appendChild(div);
  scrollToBottom();
  return id;
}

function updateStatusMessage(text) {
  const statusMessages = chatMessages.querySelectorAll('.status-message');
  if (statusMessages.length > 0) {
    const last = statusMessages[statusMessages.length - 1];
    const span = last.querySelector('span');
    if (span) span.textContent = text;
  }
}

function removeStatusMessage(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

function addTypingIndicator() {
  const id = 'typing-' + Date.now();
  const div = document.createElement('div');
  div.id = id;
  div.className = 'message bot-message';
  div.innerHTML = `
    <div class="message-avatar">🤖</div>
    <div class="message-content">
      <div class="message-bubble">
        <div class="typing-indicator">
          <div class="typing-dot"></div>
          <div class="typing-dot"></div>
          <div class="typing-dot"></div>
        </div>
      </div>
    </div>
  `;
  chatMessages.appendChild(div);
  scrollToBottom();
  return id;
}

function removeTypingIndicator(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

function addWelcomeMessage() {
  const div = document.createElement('div');
  div.className = 'message bot-message welcome-message';
  div.innerHTML = `
    <div class="message-avatar">🤖</div>
    <div class="message-content">
      <div class="message-bubble">
        <h2>Merhaba! 👋</h2>
        <p>Ben <strong>Akıllı Alışveriş Asistanınızım</strong>. Size ürün satın alma kararlarınızda yardımcı olabilirim.</p>
        <div class="feature-cards">
          <div class="feature-card"><span class="feature-icon">🔗</span><span>Ürün linki gönderin, analiz edeyim</span></div>
          <div class="feature-card"><span class="feature-icon">⚖️</span><span>2+ link ile ürün karşılaştırması</span></div>
          <div class="feature-card"><span class="feature-icon">🧹</span><span>Bot ve ilgisiz yorumları filtrelerim</span></div>
          <div class="feature-card"><span class="feature-icon">💬</span><span>Ürün hakkında soru sorabilirsiniz</span></div>
        </div>
      </div>
    </div>
  `;
  chatMessages.appendChild(div);
}

function showProductPanel(product, filteredReviews) {
  productPanel.classList.remove('hidden');

  const stats = filteredReviews?.stats || {};
  const sentiment = stats.sentimentBreakdown || { positive: 0, neutral: 0, negative: 0 };
  const total = sentiment.positive + sentiment.neutral + sentiment.negative || 1;
  const posW = (sentiment.positive / total * 100).toFixed(0);
  const neuW = (sentiment.neutral / total * 100).toFixed(0);
  const negW = (sentiment.negative / total * 100).toFixed(0);

  const starsHtml = '⭐'.repeat(Math.round(product.rating || 0));

  let featuresHtml = '';
  if (product.features && Object.keys(product.features).length > 0) {
    featuresHtml = `<div class="features-section"><h4>📋 Özellikler</h4>`;
    for (const [key, value] of Object.entries(product.features).slice(0, 10)) {
      featuresHtml += `<div class="feature-item"><span class="feature-key">${escapeHtml(key)}</span><span class="feature-val">${escapeHtml(value)}</span></div>`;
    }
    featuresHtml += `</div>`;
  }

  productPanelContent.innerHTML = `
    <div class="product-card">
      ${product.imageUrl ? `<img class="product-image" src="${product.imageUrl}" alt="${escapeHtml(product.name)}" onerror="this.style.display='none'">` : ''}
      <div class="product-name">${escapeHtml(product.name)}</div>
      <div class="product-price-row">
        <span class="product-price">${product.price ? product.price.toLocaleString('tr-TR') + ' TL' : 'Fiyat bulunamadı'}</span>
        ${product.originalPrice ? `<span class="product-original-price">${product.originalPrice.toLocaleString('tr-TR')} TL</span>` : ''}
        ${product.discount > 0 ? `<span class="product-discount">%${product.discount}</span>` : ''}
      </div>
      <div class="product-rating">
        <span class="rating-stars">${starsHtml || '☆'}</span>
        <span class="rating-score">${product.rating || '?'}</span>
        <span class="rating-count">(${product.reviewCount || 0} yorum)</span>
      </div>
    </div>

    <div class="sentiment-bar-container">
      <h4>📊 Yorum Dağılımı (Filtrelenmiş)</h4>
      <div class="sentiment-bar">
        <div class="sentiment-positive" style="width:${posW}%"></div>
        <div class="sentiment-neutral" style="width:${neuW}%"></div>
        <div class="sentiment-negative" style="width:${negW}%"></div>
      </div>
      <div class="sentiment-labels">
        <span class="sentiment-label"><span class="sentiment-dot" style="background:var(--success)"></span> Pozitif ${posW}%</span>
        <span class="sentiment-label"><span class="sentiment-dot" style="background:var(--warning)"></span> Nötr ${neuW}%</span>
        <span class="sentiment-label"><span class="sentiment-dot" style="background:var(--danger)"></span> Negatif ${negW}%</span>
      </div>
    </div>

    ${stats.total ? `
    <div class="sentiment-bar-container">
      <h4>🧹 Filtre İstatistikleri</h4>
      <div class="feature-item"><span class="feature-key">Toplam Yorum</span><span class="feature-val">${stats.total}</span></div>
      <div class="feature-item"><span class="feature-key">Kaliteli Yorum</span><span class="feature-val" style="color:var(--success)">${stats.kept}</span></div>
      <div class="feature-item"><span class="feature-key">Bot Yorum</span><span class="feature-val" style="color:var(--danger)">${stats.botRemoved}</span></div>
      <div class="feature-item"><span class="feature-key">İlgisiz Yorum</span><span class="feature-val" style="color:var(--warning)">${stats.irrelevantRemoved}</span></div>
    </div>` : ''}

    ${featuresHtml}

    <a href="${product.url}" class="site-link" target="_blank">🌐 ${product.site || 'Site'}'da Görüntüle</a>
  `;
}

function closeProductPanel() {
  productPanel.classList.add('hidden');
}

function addHistoryItem(data) {
  const emptyState = historyList.querySelector('.history-empty');
  if (emptyState) emptyState.remove();

  const div = document.createElement('div');
  div.className = 'history-item';
  div.innerHTML = `
    <div class="history-item-name">${escapeHtml(data.product.name)}</div>
    <div class="history-item-meta">
      <span class="site-badge ${data.product.site?.toLowerCase() || ''}">${data.product.site || '?'}</span>
      <span>${data.product.price ? data.product.price.toLocaleString('tr-TR') + ' TL' : ''}</span>
    </div>
  `;

  div.addEventListener('click', () => {
    // Sağ paneli aç
    showProductPanel(data.product, data.filteredReviews);

    // Aktif öğeyi işaretle
    document.querySelectorAll('.history-item').forEach(el => el.classList.remove('active'));
    div.classList.add('active');

    // Chat'i temizle ve eski analizi göster
    chatMessages.innerHTML = '';
    addWelcomeMessage();

    // Kullanıcının gönderdiği linki göster
    addMessage('user', data.url);

    // AI analiz sonucunu göster
    if (data.analysis) {
      addMessage('bot', data.analysis);
    }

    // Ürün bağlamını ayarla (takip soruları için)
    currentProduct = data.product;

    scrollToBottom();
  });

  historyList.prepend(div);
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ---- Init ----
(async () => {
  const hasKey = await electronAPI.checkApiKey();
  if (!hasKey) {
    apiKeyModal.classList.remove('hidden');
  }
})();
