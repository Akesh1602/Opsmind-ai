const { MongoClient } = require('mongodb');

let db = null;
let client = null;

async function connectDB() {
  if (db) return db;

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is not set');
  }

  client = new MongoClient(uri);
  await client.connect();
  db = client.db(process.env.DB_NAME || 'opsmind');

  console.log('✅ Connected to MongoDB Atlas');

  // Create vector search index if it doesn't exist
  await ensureIndexes(db);

  return db;
}

async function ensureIndexes(db) {
  try {
    const collections = await db.listCollections().toArray();
    const collectionNames = collections.map(c => c.name);

    // Create documents collection if not exists
    if (!collectionNames.includes('documents')) {
      await db.createCollection('documents');
    }

    // Create chats collection if not exists
    if (!collectionNames.includes('chats')) {
      await db.createCollection('chats');
    }

    // Create users collection if not exists
    if (!collectionNames.includes('users')) {
      await db.createCollection('users');
    }

    // Create query_logs collection
    if (!collectionNames.includes('query_logs')) {
      await db.createCollection('query_logs');
    }

    // Create embeddings collection if not exists
    if (!collectionNames.includes('embeddings')) {
      await db.createCollection('embeddings');
    }

    // Regular indexes
    await db.collection('embeddings').createIndex({ documentId: 1 });
    await db.collection('chats').createIndex({ sessionId: 1 });
    await db.collection('query_logs').createIndex({ timestamp: -1 });
    await db.collection('query_logs').createIndex({ documentId: 1 });
    await db.collection('users').createIndex({ email: 1 }, { unique: true });

    console.log('✅ Database indexes ensured');
  } catch (error) {
    console.warn('Index creation warning:', error.message);
  }
}

function getDB() {
  if (!db) {
    throw new Error('Database not connected. Call connectDB() first.');
  }
  return db;
}

async function closeDB() {
  if (client) {
    await client.close();
    db = null;
    client = null;
  }
}

module.exports = { connectDB, getDB, closeDB };
