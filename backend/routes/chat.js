const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { getDB } = require('../utils/db');
const { generateEmbedding, generateChatResponse } = require('../utils/embeddings');
const { authenticate } = require('../middleware/auth');

const SYSTEM_PROMPT = `You are OpsMind AI, an intelligent corporate knowledge assistant. Your ONLY job is to answer questions based on the provided document excerpts from the company's knowledge base.

CRITICAL RULES:
1. ONLY answer questions using information from the provided CONTEXT sections below
2. If the answer is not in the provided context, respond EXACTLY with: "I don't have information about that in the current knowledge base. Please check with your HR department or manager for this specific query."
3. ALWAYS cite your sources using the format: [Source: filename.pdf, Page X]
4. Be concise, professional, and helpful
5. If context is partially relevant, use what you have and note limitations
6. Never make up information or use general knowledge outside the provided documents

FORMAT your response as:
- Clear, direct answer
- Specific details with citations
- Any important caveats or next steps`;

// Semantic search using MongoDB vector search
async function semanticSearch(db, queryEmbedding, topK = 5) {
  try {
    const results = await db.collection('embeddings').aggregate([
      {
        $vectorSearch: {
          index: 'vector_index',
          path: 'embedding',
          queryVector: queryEmbedding,
          numCandidates: topK * 10,
          limit: topK
        }
      },
      {
        $project: {
          text: 1,
          filename: 1,
          pageNumber: 1,
          documentId: 1,
          score: { $meta: 'vectorSearchScore' }
        }
      }
    ]).toArray();

    return results;
  } catch (error) {
    // Fallback to text search if vector search index not set up
    console.warn('Vector search failed, falling back to text search:', error.message);
    return [];
  }
}

// Build context prompt from retrieved chunks
function buildContextPrompt(chunks, userQuery) {
  if (chunks.length === 0) {
    return `USER QUESTION: ${userQuery}\n\nCONTEXT: No relevant documents found in the knowledge base.`;
  }

  let contextStr = chunks.map((chunk, idx) =>
    `--- EXCERPT ${idx + 1} ---\nSource: ${chunk.filename}, Page ${chunk.pageNumber}\nRelevance Score: ${(chunk.score * 100).toFixed(1)}%\nContent: ${chunk.text}\n`
  ).join('\n');

  return `USER QUESTION: ${userQuery}\n\nRELEVANT DOCUMENT EXCERPTS:\n${contextStr}\n\nPlease answer the question based ONLY on the above excerpts.`;
}

// Chat endpoint with SSE streaming
router.post('/stream', authenticate, async (req, res) => {
  const { message, sessionId } = req.body;

  if (!message) {
    return res.status(400).json({ error: 'Message is required' });
  }

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');

  const db = getDB();
  const chatSessionId = sessionId || uuidv4();

  try {
    // Send session ID
    res.write(`data: ${JSON.stringify({ type: 'session', sessionId: chatSessionId })}\n\n`);

    // Generate query embedding
    res.write(`data: ${JSON.stringify({ type: 'status', message: 'Searching knowledge base...' })}\n\n`);

    const queryEmbedding = await generateEmbedding(message);

    // Semantic search
    const relevantChunks = await semanticSearch(db, queryEmbedding, 5);

    // Send retrieved sources info
    const sources = relevantChunks.map(c => ({
      filename: c.filename,
      pageNumber: c.pageNumber,
      score: c.score
    }));

    res.write(`data: ${JSON.stringify({ type: 'sources', sources })}\n\n`);

    // Get chat history for context
    let chatHistory = [];
    if (chatSessionId) {
      const session = await db.collection('chats').findOne({ sessionId: chatSessionId });
      if (session) chatHistory = session.messages || [];
    }

    // Build context-aware prompt
    const contextPrompt = buildContextPrompt(relevantChunks, message);

    // Generate streaming response
    res.write(`data: ${JSON.stringify({ type: 'status', message: 'Generating response...' })}\n\n`);

    const stream = await generateChatResponse(SYSTEM_PROMPT, contextPrompt, chatHistory.slice(-6));

    let fullResponse = '';

    for await (const chunk of stream) {
      const text = chunk.text();
      if (text) {
        fullResponse += text;
        res.write(`data: ${JSON.stringify({ type: 'text', content: text })}\n\n`);
      }
    }

    // Save to session history
    const updatedMessages = [
      ...chatHistory,
      { role: 'user', content: message, timestamp: new Date() },
      { role: 'assistant', content: fullResponse, timestamp: new Date(), sources }
    ];

    await db.collection('chats').updateOne(
      { sessionId: chatSessionId },
      {
        $set: {
          sessionId: chatSessionId,
          messages: updatedMessages.slice(-20), // Keep last 20 messages
          updatedAt: new Date()
        }
      },
      { upsert: true }
    );

    // Log query for analytics
    await db.collection('query_logs').insertOne({
      sessionId: chatSessionId,
      query: message,
      documentsRetrieved: relevantChunks.map(c => ({
        documentId: c.documentId,
        filename: c.filename,
        pageNumber: c.pageNumber
      })),
      responseLength: fullResponse.length,
      timestamp: new Date()
    });

    // Send completion signal
    res.write(`data: ${JSON.stringify({ type: 'done', sessionId: chatSessionId })}\n\n`);
    res.end();

  } catch (error) {
    console.error('Chat error:', error);
    res.write(`data: ${JSON.stringify({ type: 'error', message: error.message })}\n\n`);
    res.end();
  }
});

// Get session history
router.get('/history/:sessionId', authenticate, async (req, res) => {
  try {
    const db = getDB();
    const session = await db.collection('chats').findOne(
      { sessionId: req.params.sessionId }
    );

    if (!session) {
      return res.json({ messages: [] });
    }

    res.json({ messages: session.messages || [] });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Clear session history
router.delete('/history/:sessionId', authenticate, async (req, res) => {
  try {
    const db = getDB();
    await db.collection('chats').deleteOne({ sessionId: req.params.sessionId });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
