const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { getDB } = require('../utils/db');
const { parsePDF, createDocumentChunks } = require('../utils/pdfProcessor');
const { generateEmbedding } = require('../utils/embeddings');
const { authenticate } = require('../middleware/auth');

// Configure multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${uuidv4()}-${file.originalname}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  }
});

// Upload and process PDF
router.post('/', authenticate, upload.single('document'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  const db = getDB();
  const documentId = uuidv4();

  // Track progress via SSE would be complex; return immediate response with status polling
  res.json({
    success: true,
    documentId,
    filename: req.file.originalname,
    message: 'File uploaded, processing started...'
  });

  // Process asynchronously
  processDocument(db, req.file, documentId, req.file.originalname).catch(err => {
    console.error('Document processing error:', err);
    db.collection('documents').updateOne(
      { documentId },
      { $set: { status: 'error', error: err.message } }
    );
  });
});

async function processDocument(db, file, documentId, originalName) {
  // Save document record
  await db.collection('documents').insertOne({
    documentId,
    filename: originalName,
    storedFilename: file.filename,
    fileSize: file.size,
    status: 'processing',
    totalChunks: 0,
    processedChunks: 0,
    uploadedAt: new Date(),
    uploadedBy: 'user'
  });

  try {
    console.log(`📄 Processing: ${originalName}`);

    // Parse PDF
    const parsedPDF = await parsePDF(file.path);
    console.log(`  Pages: ${parsedPDF.totalPages}`);

    // Create chunks
    const chunks = createDocumentChunks(
      parsedPDF.pages,
      documentId,
      originalName,
      1000, // chunk size
      200   // overlap
    );

    console.log(`  Chunks created: ${chunks.length}`);

    // Update document with chunk count
    await db.collection('documents').updateOne(
      { documentId },
      { $set: { totalChunks: chunks.length, totalPages: parsedPDF.totalPages } }
    );

    // Generate embeddings and store chunks in batches
    const batchSize = 5;
    let processed = 0;

    for (let i = 0; i < chunks.length; i += batchSize) {
      const batch = chunks.slice(i, i + batchSize);

      // Generate embeddings for batch
      await Promise.all(batch.map(async (chunk, idx) => {
        try {
          const embedding = await generateEmbedding(chunk.text);
          chunk.embedding = embedding;
        } catch (err) {
          console.error(`  Embedding error for chunk ${i + idx}:`, err.message);
          chunk.embedding = null;
        }

        // Delay to respect rate limits
        if (idx < batch.length - 1) {
          await new Promise(r => setTimeout(r, 100));
        }
      }));

      // Filter chunks with valid embeddings
      const validChunks = batch.filter(c => c.embedding !== null);

      if (validChunks.length > 0) {
        await db.collection('embeddings').insertMany(validChunks);
      }

      processed += batch.length;
      await db.collection('documents').updateOne(
        { documentId },
        { $set: { processedChunks: processed } }
      );

      console.log(`  Progress: ${processed}/${chunks.length} chunks`);

      // Delay between batches
      if (i + batchSize < chunks.length) {
        await new Promise(r => setTimeout(r, 500));
      }
    }

    // Mark as complete
    await db.collection('documents').updateOne(
      { documentId },
      { $set: { status: 'ready', completedAt: new Date() } }
    );

    console.log(`✅ Done processing: ${originalName}`);

  } catch (error) {
    throw error;
  }
}

// Get processing status
router.get('/status/:documentId', authenticate, async (req, res) => {
  try {
    const db = getDB();
    const doc = await db.collection('documents').findOne(
      { documentId: req.params.documentId },
      { projection: { embedding: 0 } }
    );

    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const progress = doc.totalChunks > 0
      ? Math.round((doc.processedChunks / doc.totalChunks) * 100)
      : 0;

    res.json({ ...doc, progress });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// List all documents
router.get('/documents', authenticate, async (req, res) => {
  try {
    const db = getDB();
    const docs = await db.collection('documents')
      .find({}, { projection: { embedding: 0 } })
      .sort({ uploadedAt: -1 })
      .toArray();
    res.json(docs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Delete a document and its chunks
router.delete('/documents/:documentId', authenticate, async (req, res) => {
  try {
    const db = getDB();
    const { documentId } = req.params;

    await db.collection('documents').deleteOne({ documentId });
    await db.collection('embeddings').deleteMany({ documentId });

    res.json({ success: true, message: 'Document deleted' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
