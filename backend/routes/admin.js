const express = require('express');
const router = express.Router();
const { getDB } = require('../utils/db');
const { requireAdmin } = require('../middleware/auth');

// Dashboard overview stats
router.get('/stats', requireAdmin, async (req, res) => {
  try {
    const db = getDB();
    
    const [
      totalDocuments,
      readyDocuments,
      totalChunks,
      totalQueries,
      recentQueries
    ] = await Promise.all([
      db.collection('documents').countDocuments(),
      db.collection('documents').countDocuments({ status: 'ready' }),
      db.collection('chunks').countDocuments(),
      db.collection('query_logs').countDocuments(),
      db.collection('query_logs').countDocuments({
        timestamp: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      })
    ]);

    res.json({
      totalDocuments,
      readyDocuments,
      totalChunks,
      totalQueries,
      recentQueries,
      timestamp: new Date()
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Top accessed documents
router.get('/top-documents', requireAdmin, async (req, res) => {
  try {
    const db = getDB();
    const limit = parseInt(req.query.limit) || 10;
    
    const topDocs = await db.collection('query_logs').aggregate([
      { $unwind: '$documentsRetrieved' },
      {
        $group: {
          _id: {
            documentId: '$documentsRetrieved.documentId',
            filename: '$documentsRetrieved.filename'
          },
          accessCount: { $sum: 1 },
          lastAccessed: { $max: '$timestamp' }
        }
      },
      { $sort: { accessCount: -1 } },
      { $limit: limit },
      {
        $project: {
          documentId: '$_id.documentId',
          filename: '$_id.filename',
          accessCount: 1,
          lastAccessed: 1,
          _id: 0
        }
      }
    ]).toArray();

    res.json(topDocs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Query frequency over time (last 7 days)
router.get('/query-trend', requireAdmin, async (req, res) => {
  try {
    const db = getDB();
    const days = parseInt(req.query.days) || 7;
    
    const trend = await db.collection('query_logs').aggregate([
      {
        $match: {
          timestamp: { $gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) }
        }
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$timestamp' }
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } },
      { $project: { date: '$_id', count: 1, _id: 0 } }
    ]).toArray();

    res.json(trend);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Recent queries
router.get('/recent-queries', requireAdmin, async (req, res) => {
  try {
    const db = getDB();
    const limit = parseInt(req.query.limit) || 20;
    
    const queries = await db.collection('query_logs')
      .find({})
      .sort({ timestamp: -1 })
      .limit(limit)
      .project({ query: 1, timestamp: 1, documentsRetrieved: 1, sessionId: 1 })
      .toArray();
    
    res.json(queries);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Top pages accessed
router.get('/top-pages', requireAdmin, async (req, res) => {
  try {
    const db = getDB();
    
    const topPages = await db.collection('query_logs').aggregate([
      { $unwind: '$documentsRetrieved' },
      {
        $group: {
          _id: {
            filename: '$documentsRetrieved.filename',
            pageNumber: '$documentsRetrieved.pageNumber'
          },
          accessCount: { $sum: 1 }
        }
      },
      { $sort: { accessCount: -1 } },
      { $limit: 15 },
      {
        $project: {
          filename: '$_id.filename',
          pageNumber: '$_id.pageNumber',
          accessCount: 1,
          _id: 0
        }
      }
    ]).toArray();

    res.json(topPages);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// All documents with stats
router.get('/documents', requireAdmin, async (req, res) => {
  try {
    const db = getDB();
    
    const documents = await db.collection('documents')
      .find({})
      .sort({ uploadedAt: -1 })
      .project({ embedding: 0 })
      .toArray();
    
    res.json(documents);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
