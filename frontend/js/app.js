// OpsMind AI — Frontend Application
const API_BASE = '/api';

let authToken = localStorage.getItem('opsmind_token');
let currentUser = JSON.parse(localStorage.getItem('opsmind_user') || 'null');
let currentSessionId = null;
let isStreaming = false;
let documentPollers = {};

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  if (authToken && currentUser) {
    showApp();
  } else {
    document.getElementById('auth-overlay').classList.remove('hidden');
  }
});

// ===== AUTH =====
async function handleLogin() {
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value.trim();
  const errEl = document.getElementById('auth-error');
  const btn = document.getElementById('login-btn');

  if (!email || !password) {
    showAuthError('Please enter email and password.');
    return;
  }

  btn.disabled = true;
  btn.querySelector('span').textContent = 'Signing in...';

  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();

    if (!res.ok) {
      showAuthError(data.error || 'Login failed');
      return;
    }

    authToken = data.token;
    currentUser = data.user;
    localStorage.setItem('opsmind_token', authToken);
    localStorage.setItem('opsmind_user', JSON.stringify(currentUser));

    showApp();
  } catch (err) {
    showAuthError('Connection error. Is the server running?');
  } finally {
    btn.disabled = false;
    btn.querySelector('span').textContent = 'Sign In';
  }
}

function showAuthError(msg) {
  const el = document.getElementById('auth-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

async function handleLogout() {
  try {
    await apiFetch('/auth/logout', { method: 'POST' });
  } catch {}
  localStorage.removeItem('opsmind_token');
  localStorage.removeItem('opsmind_user');
  authToken = null;
  currentUser = null;
  location.reload();
}

function showApp() {
  document.getElementById('auth-overlay').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');

  // Set user info
  const name = currentUser?.name || currentUser?.email?.split('@')[0] || 'User';
  document.getElementById('user-name').textContent = name;
  document.getElementById('user-role').textContent = currentUser?.role === 'admin' ? 'Administrator' : 'Employee';
  document.getElementById('user-avatar').textContent = name[0].toUpperCase();

  // Show admin nav for admins
  if (currentUser?.role === 'admin') {
    document.getElementById('admin-nav-btn').style.display = '';
  }

  // Enter on login inputs
  document.getElementById('login-password')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleLogin();
  });
}

// ===== API HELPER =====
async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${authToken}`,
      ...(options.headers || {})
    }
  });

  if (res.status === 401) {
    localStorage.removeItem('opsmind_token');
    localStorage.removeItem('opsmind_user');
    location.reload();
    return;
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }

  return res.json();
}

// ===== PANEL NAVIGATION =====
function showPanel(name) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  document.getElementById(`panel-${name}`).classList.add('active');

  const navBtns = document.querySelectorAll('.nav-item');
  navBtns.forEach(btn => {
    if (btn.getAttribute('onclick')?.includes(`'${name}'`)) {
      btn.classList.add('active');
    }
  });

  if (name === 'documents') loadDocuments();
  if (name === 'admin') loadAdminData();
}

// ===== CHAT =====
function newChat() {
  currentSessionId = null;
  const msgContainer = document.getElementById('chat-messages');
  msgContainer.innerHTML = `
    <div class="chat-welcome">
      <div class="welcome-icon">
        <svg viewBox="0 0 60 60" fill="none">
          <circle cx="30" cy="30" r="28" stroke="url(#wg2)" stroke-width="2" opacity="0.5"/>
          <path d="M18 30 C18 21 23 15 30 15 C37 15 42 21 42 30" stroke="url(#wg2)" stroke-width="3" stroke-linecap="round"/>
          <circle cx="30" cy="38" r="6" fill="url(#wg2)"/>
          <defs><linearGradient id="wg2" x1="0" y1="0" x2="60" y2="60"><stop offset="0%" stop-color="#7DF9B6"/><stop offset="100%" stop-color="#3BAFDA"/></linearGradient></defs>
        </svg>
      </div>
      <h2>How can I help you today?</h2>
      <p>I have access to your company's knowledge base. Ask me anything about policies, procedures, or guidelines.</p>
      <div class="suggestion-chips">
        <button class="chip" onclick="sendSuggestion(this)">How do I process a refund?</button>
        <button class="chip" onclick="sendSuggestion(this)">What is the sick leave policy?</button>
        <button class="chip" onclick="sendSuggestion(this)">How to onboard a new employee?</button>
        <button class="chip" onclick="sendSuggestion(this)">What are the expense claim procedures?</button>
      </div>
    </div>`;
}

function sendSuggestion(el) {
  document.getElementById('chat-input').value = el.textContent;
  sendMessage();
}

function handleKeyDown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 150) + 'px';
}

async function sendMessage() {
  if (isStreaming) return;

  const input = document.getElementById('chat-input');
  const message = input.value.trim();
  if (!message) return;

  input.value = '';
  input.style.height = 'auto';

  // Remove welcome screen
  const welcome = document.querySelector('.chat-welcome');
  if (welcome) welcome.remove();

  // Add user message
  const msgContainer = document.getElementById('chat-messages');
  appendUserMessage(msgContainer, message);

  // Show typing indicator
  const typingEl = appendTypingIndicator(msgContainer);
  scrollToBottom(msgContainer);

  isStreaming = true;
  document.getElementById('send-btn').disabled = true;

  let aiMessageEl = null;
  let bubbleEl = null;
  let sourcesData = [];

  try {
    const response = await fetch(`${API_BASE}/chat/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({ message, sessionId: currentSessionId })
    });

    if (!response.ok) {
      throw new Error('Failed to connect to chat service');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n\n');
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const jsonStr = line.slice(6).trim();
        if (!jsonStr) continue;

        try {
          const event = JSON.parse(jsonStr);

          if (event.type === 'session') {
            currentSessionId = event.sessionId;
          }

          if (event.type === 'status') {
            if (typingEl) {
              typingEl.querySelector('.typing-status') &&
                (typingEl.querySelector('.typing-status').textContent = event.message);
            }
          }

          if (event.type === 'sources') {
            sourcesData = event.sources || [];
          }

          if (event.type === 'text') {
            // First text chunk - replace typing indicator with AI message
            if (!aiMessageEl) {
              typingEl.remove();
              const result = appendAssistantMessage(msgContainer, '');
              aiMessageEl = result.messageEl;
              bubbleEl = result.bubbleEl;
            }
            bubbleEl.innerHTML = formatMessage(bubbleEl.textContent + event.content);
            scrollToBottom(msgContainer);
          }

          if (event.type === 'done') {
            // Append source cards
            if (sourcesData.length > 0 && bubbleEl) {
              appendSourceCards(bubbleEl, sourcesData);
            }
          }

          if (event.type === 'error') {
            typingEl.remove();
            appendAssistantMessage(msgContainer, `⚠️ Error: ${event.message}`);
          }

        } catch (parseErr) { /* skip malformed */ }
      }
    }

  } catch (err) {
    typingEl?.remove();
    appendAssistantMessage(msgContainer, `⚠️ Connection error: ${err.message}. Please ensure the server is running.`);
  } finally {
    isStreaming = false;
    document.getElementById('send-btn').disabled = false;
    scrollToBottom(msgContainer);
  }
}

function appendUserMessage(container, text) {
  const el = document.createElement('div');
  el.className = 'message user';
  el.innerHTML = `<div class="bubble">${escapeHTML(text)}</div>`;
  container.appendChild(el);
  return el;
}

function appendAssistantMessage(container, text) {
  const messageEl = document.createElement('div');
  messageEl.className = 'message assistant';

  const bubbleEl = document.createElement('div');
  bubbleEl.className = 'bubble';

  const metaEl = document.createElement('div');
  metaEl.className = 'message-meta';
  metaEl.innerHTML = `<span class="assistant-label">OpsMind AI</span>`;

  bubbleEl.innerHTML = formatMessage(text);
  messageEl.appendChild(metaEl);
  messageEl.appendChild(bubbleEl);
  container.appendChild(messageEl);

  return { messageEl, bubbleEl };
}

function appendTypingIndicator(container) {
  const el = document.createElement('div');
  el.className = 'message assistant';
  el.innerHTML = `
    <div class="message-meta"><span class="assistant-label">OpsMind AI</span></div>
    <div class="typing-indicator">
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
      <span class="typing-status" style="font-size:0.78rem;color:var(--text-muted);margin-left:6px">Thinking...</span>
    </div>`;
  container.appendChild(el);
  return el;
}

function appendSourceCards(bubbleEl, sources) {
  if (!sources || sources.length === 0) return;

  // Deduplicate sources
  const seen = new Set();
  const unique = sources.filter(s => {
    const key = `${s.filename}-${s.pageNumber}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const section = document.createElement('div');
  section.className = 'sources-section';
  section.innerHTML = `
    <div class="sources-label">📚 References</div>
    <div class="source-cards">
      ${unique.map(s => `
        <div class="source-card">
          <svg class="src-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14,2 14,8 20,8"/>
          </svg>
          <span class="src-name">${escapeHTML(s.filename)}</span>
          <span class="src-page">p.${s.pageNumber}</span>
        </div>
      `).join('')}
    </div>`;

  bubbleEl.appendChild(section);
}

function formatMessage(text) {
  if (!text) return '';
  // Basic markdown-like formatting
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`(.*?)`/g, '<code>$1</code>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/^/, '<p>')
    .replace(/$/, '</p>');
}

function escapeHTML(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function scrollToBottom(el) {
  el.scrollTop = el.scrollHeight;
}

// ===== DOCUMENTS =====
async function loadDocuments() {
  const grid = document.getElementById('documents-grid');
  grid.innerHTML = '<div class="loading-state">Loading documents...</div>';

  try {
    const docs = await apiFetch('/upload/documents');

    if (docs.length === 0) {
      grid.innerHTML = '<div class="empty-state">No documents uploaded yet. Upload a PDF to get started.</div>';
      return;
    }

    grid.innerHTML = '';
    docs.forEach(doc => grid.appendChild(createDocCard(doc)));

    // Start polling for processing docs
    docs.filter(d => d.status === 'processing').forEach(doc => {
      startDocumentPolling(doc.documentId);
    });

  } catch (err) {
    grid.innerHTML = `<div class="empty-state">Error loading documents: ${err.message}</div>`;
  }
}

function createDocCard(doc) {
  const el = document.createElement('div');
  el.className = 'doc-card';
  el.id = `doc-${doc.documentId}`;

  const progress = doc.totalChunks > 0
    ? Math.round((doc.processedChunks / doc.totalChunks) * 100)
    : 0;

  const sizeMB = (doc.fileSize / 1024 / 1024).toFixed(1);
  const date = new Date(doc.uploadedAt).toLocaleDateString();

  el.innerHTML = `
    <div class="doc-card-actions">
      <button class="btn-delete" onclick="deleteDocument('${doc.documentId}', this)" title="Delete">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="3,6 5,6 21,6"/><path d="M19,6v14a2,2,0,0,1-2,2H7a2,2,0,0,1-2-2V6m3,0V4a2,2,0,0,1,2-2h4a2,2,0,0,1,2,2v2"/>
        </svg>
      </button>
    </div>
    <div class="doc-card-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
        <polyline points="14,2 14,8 20,8"/>
        <line x1="16" y1="13" x2="8" y2="13"/>
        <line x1="16" y1="17" x2="8" y2="17"/>
        <polyline points="10,9 9,9 8,9"/>
      </svg>
    </div>
    <div class="doc-card-name" title="${escapeHTML(doc.filename)}">${escapeHTML(doc.filename)}</div>
    <div class="doc-card-meta">${sizeMB} MB · ${doc.totalPages || '?'} pages · ${date}</div>
    <div>
      <span class="doc-status ${doc.status}">
        <span class="doc-status-dot"></span>
        ${doc.status === 'ready' ? 'Indexed' : doc.status === 'processing' ? 'Processing' : 'Error'}
      </span>
    </div>
    ${doc.status === 'processing' ? `
      <div class="progress-indicator">
        <div class="progress-mini">
          <div class="progress-mini-fill" style="width:${progress}%"></div>
        </div>
        <div style="font-size:0.72rem;color:var(--text-muted);margin-top:4px">${doc.processedChunks}/${doc.totalChunks} chunks • ${progress}%</div>
      </div>
    ` : ''}
    ${doc.status === 'ready' ? `
      <div style="font-size:0.75rem;color:var(--text-muted);margin-top:8px">${doc.totalChunks} vector chunks indexed</div>
    ` : ''}`;

  return el;
}

function startDocumentPolling(documentId) {
  if (documentPollers[documentId]) return;

  documentPollers[documentId] = setInterval(async () => {
    try {
      const doc = await apiFetch(`/upload/status/${documentId}`);
      const card = document.getElementById(`doc-${documentId}`);

      if (!card) {
        clearInterval(documentPollers[documentId]);
        delete documentPollers[documentId];
        return;
      }

      // Update progress
      const progressFill = card.querySelector('.progress-mini-fill');
      const progressText = card.querySelector('.progress-indicator div:last-child');
      if (progressFill) progressFill.style.width = `${doc.progress}%`;
      if (progressText) progressText.textContent = `${doc.processedChunks}/${doc.totalChunks} chunks • ${doc.progress}%`;

      if (doc.status === 'ready' || doc.status === 'error') {
        clearInterval(documentPollers[documentId]);
        delete documentPollers[documentId];

        // Refresh the card
        const newCard = createDocCard(doc);
        card.replaceWith(newCard);
      }
    } catch (err) {
      clearInterval(documentPollers[documentId]);
      delete documentPollers[documentId];
    }
  }, 3000);
}

async function handleFileUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  event.target.value = '';

  const progressEl = document.getElementById('upload-progress');
  const filenameEl = document.getElementById('upload-filename');
  const percentEl = document.getElementById('upload-percent');
  const fillEl = document.getElementById('progress-fill');
  const statusEl = document.getElementById('upload-status');

  filenameEl.textContent = file.name;
  percentEl.textContent = '0%';
  fillEl.style.width = '0%';
  statusEl.textContent = 'Uploading file...';
  progressEl.classList.remove('hidden');

  try {
    const formData = new FormData();
    formData.append('document', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/upload`);
    xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 50);
        fillEl.style.width = `${pct}%`;
        percentEl.textContent = `${pct}%`;
      }
    };

    const result = await new Promise((resolve, reject) => {
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          reject(new Error(JSON.parse(xhr.responseText)?.error || 'Upload failed'));
        }
      };
      xhr.onerror = () => reject(new Error('Network error'));
      xhr.send(formData);
    });

    fillEl.style.width = '60%';
    percentEl.textContent = '60%';
    statusEl.textContent = 'Parsing PDF and generating embeddings...';

    // Add card immediately
    loadDocuments();

    // Poll for completion
    const docId = result.documentId;
    const pollInterval = setInterval(async () => {
      try {
        const doc = await apiFetch(`/upload/status/${docId}`);
        const pct = 60 + Math.round((doc.progress || 0) * 0.4);
        fillEl.style.width = `${pct}%`;
        percentEl.textContent = `${pct}%`;
        statusEl.textContent = `Processing: ${doc.processedChunks}/${doc.totalChunks} chunks...`;

        if (doc.status === 'ready') {
          clearInterval(pollInterval);
          fillEl.style.width = '100%';
          percentEl.textContent = '100%';
          statusEl.textContent = '✅ Document indexed successfully!';
          setTimeout(() => {
            progressEl.classList.add('hidden');
            loadDocuments();
          }, 2000);
        } else if (doc.status === 'error') {
          clearInterval(pollInterval);
          statusEl.textContent = `❌ Error: ${doc.error || 'Processing failed'}`;
          setTimeout(() => progressEl.classList.add('hidden'), 3000);
        }
      } catch (err) {
        clearInterval(pollInterval);
      }
    }, 3000);

  } catch (err) {
    statusEl.textContent = `❌ ${err.message}`;
    setTimeout(() => progressEl.classList.add('hidden'), 3000);
  }
}

async function deleteDocument(documentId, btn) {
  if (!confirm('Delete this document and all its indexed data?')) return;

  try {
    await apiFetch(`/upload/documents/${documentId}`, { method: 'DELETE' });
    loadDocuments();
  } catch (err) {
    alert('Delete failed: ' + err.message);
  }
}

// ===== ADMIN =====
async function loadAdminData() {
  try {
    const [stats, topDocs, topPages, recentQueries] = await Promise.all([
      apiFetch('/admin/stats'),
      apiFetch('/admin/top-documents'),
      apiFetch('/admin/top-pages'),
      apiFetch('/admin/recent-queries')
    ]);

    // Stats
    document.getElementById('stat-docs').textContent = stats.readyDocuments || 0;
    document.getElementById('stat-chunks').textContent = (stats.totalChunks || 0).toLocaleString();
    document.getElementById('stat-queries').textContent = (stats.totalQueries || 0).toLocaleString();
    document.getElementById('stat-today').textContent = stats.recentQueries || 0;

    // Top documents
    const topDocsList = document.getElementById('top-documents-list');
    if (topDocs.length === 0) {
      topDocsList.innerHTML = '<div class="empty-state" style="padding:12px">No data yet</div>';
    } else {
      topDocsList.innerHTML = topDocs.map((d, i) => `
        <div class="analytics-row">
          <span class="analytics-row-rank">#${i + 1}</span>
          <span class="analytics-row-name" title="${escapeHTML(d.filename)}">${escapeHTML(d.filename)}</span>
          <span class="analytics-row-count">${d.accessCount} queries</span>
        </div>`).join('');
    }

    // Top pages
    const topPagesList = document.getElementById('top-pages-list');
    if (topPages.length === 0) {
      topPagesList.innerHTML = '<div class="empty-state" style="padding:12px">No data yet</div>';
    } else {
      topPagesList.innerHTML = topPages.map((p, i) => `
        <div class="analytics-row">
          <span class="analytics-row-rank">#${i + 1}</span>
          <span class="analytics-row-name">${escapeHTML(p.filename)} · p.${p.pageNumber}</span>
          <span class="analytics-row-count">${p.accessCount}×</span>
        </div>`).join('');
    }

    // Recent queries
    const recentList = document.getElementById('recent-queries-list');
    if (recentQueries.length === 0) {
      recentList.innerHTML = '<div class="empty-state" style="padding:12px">No queries yet</div>';
    } else {
      recentList.innerHTML = recentQueries.map(q => `
        <div class="query-row">
          <span class="query-text">${escapeHTML(q.query)}</span>
          <span class="query-time">${timeAgo(q.timestamp)}</span>
        </div>`).join('');
    }

  } catch (err) {
    console.error('Admin data error:', err);
  }
}

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// Enter key for login
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.getElementById('auth-overlay') && 
      !document.getElementById('auth-overlay').classList.contains('hidden')) {
    handleLogin();
  }
});
