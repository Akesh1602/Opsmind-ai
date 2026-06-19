# 🧠 OpsMind AI — Enterprise SOP Neural Brain

> **Context-Aware Corporate Knowledge Assistant**  
> Eliminate wasted employee time navigating siloed documents. Get instant, cited answers from your knowledge base.

---

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- MongoDB Atlas account (free tier works)
- Google AI Studio API key (free tier available)

### 1. Setup Backend

```bash
cd backend
npm install
cp .env.example .env
```

Edit `.env` with your credentials:
```env
GOOGLE_API_KEY=your_google_api_key
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/opsmind
```

### 2. Create MongoDB Vector Search Index

After your first run, go to MongoDB Atlas → your cluster → **Search Indexes** and create:

```json
{
  "fields": [
    {
      "numDimensions": 768,
      "path": "embedding",
      "similarity": "cosine",
      "type": "vector"
    }
  ]
}
```
- **Collection**: `opsmind.chunks`
- **Index name**: `vector_index`

### 3. Start the Application

```bash
cd backend
npm start
```

Visit: **http://localhost:5000**

---

## 🔑 Default Credentials

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@company.com | admin123 |
| Employee | any@email.com | any4+chars |

> ⚠️ Change credentials in `.env` before production!

---

## 🏗️ Architecture

```
opsmind/
├── backend/
│   ├── server.js              # Express app entry point
│   ├── routes/
│   │   ├── upload.js          # PDF ingestion pipeline
│   │   ├── chat.js            # RAG + SSE streaming
│   │   ├── admin.js           # Analytics endpoints
│   │   └── auth.js            # Login/logout
│   ├── middleware/
│   │   └── auth.js            # Session management
│   └── utils/
│       ├── db.js              # MongoDB connection
│       ├── embeddings.js      # Google AI embeddings & chat
│       └── pdfProcessor.js    # PDF parsing & chunking
└── frontend/
    ├── index.html             # Main SPA
    ├── css/main.css           # Glassmorphism dark theme
    └── js/app.js              # Application logic
```

---

## ✨ Features

### 🔍 RAG Pipeline
1. **Upload** → PDF parsed with pdf-parse
2. **Chunk** → 1000-char chunks with 200-char overlap, sentence-boundary aware
3. **Embed** → Google `text-embedding-004` (768 dimensions)
4. **Store** → MongoDB Atlas Vector Search
5. **Query** → `$vectorSearch` aggregation, top-5 semantic results
6. **Generate** → Gemini 1.5 Flash with context + hallucination guardrail

### 📚 Precision Citation Engine
Every AI response includes **Reference Cards** showing:
- Source document filename
- Specific page number
- Relevance score

### 🛡️ Hallucination Guardrail
If the answer isn't in indexed documents, the AI **explicitly states**:
> "I don't have information about that in the current knowledge base."

### 📊 Admin Knowledge Graph
- Total documents & vector chunks
- Top accessed documents
- Most referenced pages
- Query frequency trends
- Recent query log

### 💬 Chat with Memory
- Server-Sent Events (SSE) streaming
- Session history persisted in MongoDB
- Contextual follow-up questions

---

## 🔧 Configuration

### Chunking Parameters (upload.js)
```js
chunkSize: 1000,   // characters per chunk
overlap: 200       // character overlap between chunks
```

### Retrieval Parameters (chat.js)
```js
topK: 5            // number of chunks retrieved per query
historyLength: 6   // messages of conversation history
```

### Model Selection (embeddings.js)
```js
// Embedding model (768 dimensions)
model: 'text-embedding-004'

// Generation model  
model: 'gemini-1.5-flash'
```

---

## 🚢 Deployment

### Render (Backend)
1. Connect GitHub repo
2. Set environment variables
3. Build command: `cd backend && npm install`
4. Start command: `cd backend && node server.js`

### Vercel (Frontend only)
If deploying frontend separately, update `API_BASE` in `app.js`:
```js
const API_BASE = 'https://your-backend.onrender.com/api';
```

---

## 🗺️ Week-by-Week Roadmap Status

| Week | Feature | Status |
|------|---------|--------|
| Week 1 | Knowledge Ingestion Layer (PDF parse, chunk, embed, store) | ✅ Complete |
| Week 2 | Retrieval Engine ($vectorSearch, LangChain-style prompt) | ✅ Complete |
| Week 3 | Chat Interface (SSE streaming, Reference Cards, hallucination guard) | ✅ Complete |
| Week 4 | Chat history, RBAC, Admin dashboard, Deploy | ✅ Complete |

---

## 📦 Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js, Express |
| Database | MongoDB Atlas |
| Vector Search | MongoDB $vectorSearch |
| Embeddings | Google text-embedding-004 |
| Chat Model | Gemini 1.5 Flash |
| PDF Parsing | pdf-parse |
| File Upload | Multer |
| Frontend | HTML5, CSS3 (Glassmorphism), Vanilla JS |
| Streaming | Server-Sent Events (SSE) |

---

## ⚠️ Important Notes

1. **Vector Index Required**: The `$vectorSearch` operator requires a Vector Search index created in MongoDB Atlas. Without it, queries will fall back to empty results.

2. **API Rate Limits**: Google AI free tier has rate limits. The system processes embeddings in batches of 5 with delays to respect these limits.

3. **PDF Quality**: Text-based PDFs work best. Scanned PDFs without OCR will produce poor results.

4. **Memory**: Large PDFs (100+ pages) may take 2-5 minutes to fully process due to embedding generation.

---

## 🛟 Troubleshooting

**"No relevant documents found"**
- Ensure Vector Search index is created in MongoDB Atlas with name `vector_index`
- Check that documents show "Indexed" status in Knowledge Base

**"Connection error" in chat**
- Verify backend is running on port 5000
- Check `GOOGLE_API_KEY` is valid

**Slow document processing**
- Normal for large PDFs; the system respects API rate limits
- Monitor progress in Knowledge Base panel

---

*Built for Infotact Solutions AI Innovation Lab*
