const { GoogleGenerativeAI } = require('@google/generative-ai');

let genAI = null;

function getGenAI() {
  if (!genAI) {
    const apiKey = process.env.GOOGLE_API_KEY;
    if (!apiKey) throw new Error('GOOGLE_API_KEY environment variable is not set');
    // Using the latest SDK client
    genAI = new GoogleGenerativeAI(apiKey);
  }
  return genAI;
}

/**
 * Generate embedding for a text string
 * FIXED MARCH 2026: Uses gemini-embedding-001 (text-embedding-004 is retired)
 */
async function generateEmbedding(text) {
  try {
    const ai = getGenAI();
    // Use the 2026 stable model
    const model = ai.getGenerativeModel({ model: 'gemini-embedding-001' });

    const cleanText = text.replace(/\s+/g, ' ').trim().slice(0, 8192);

    // CRITICAL: We force 768 dimensions. 
    // The new model defaults to 3072, which would crash your MongoDB.
    const result = await model.embedContent({
      content: { parts: [{ text: cleanText }] },
      outputDimensionality: 768
    });

    return result.embedding.values;
  } catch (error) {
    console.error("❌ Embedding Error:", error.message);
    // If you see "Key not valid" here, your key was flagged because it was shared.
    throw error;
  }
}

/**
 * Batch generation (Updated for 2026 limits)
 */
async function generateEmbeddingsBatch(texts) {
  const embeddings = [];
  const batchSize = 5;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const batchEmbeddings = await Promise.all(
      batch.map(text => generateEmbedding(text))
    );
    embeddings.push(...batchEmbeddings);

    // Respecting the new 2026 rate limits
    if (i + batchSize < texts.length) {
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  return embeddings;
}

/**
 * Chat Response using 1.5 Flash (Current stable)
 */
async function generateChatResponse(systemPrompt, userMessage, history = []) {
  const ai = getGenAI();
  const model = ai.getGenerativeModel({
    model: 'gemini-1.5-flash',
    systemInstruction: systemPrompt
  });

  const chat = model.startChat({
    history: history.map(msg => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }]
    }))
  });

  const result = await chat.sendMessageStream(userMessage);
  return result.stream;
}

module.exports = { generateEmbedding, generateEmbeddingsBatch, generateChatResponse };