const { GoogleGenerativeAI } = require("@google/generative-ai");

// 1. HARDCODE your key here just for this 1-minute test to rule out .env issues
const API_KEY = "PASTE_YOUR_AI_STUDIO_KEY_HERE";

async function checkEmbeddingKey() {
    // Use the stable v1 API version
    const genAI = new GoogleGenerativeAI(API_KEY);

    // Try the standard embedding model
    const modelName = "text-embedding-004";

    try {
        console.log(`⏳ Testing Embedding Key with model: ${modelName}...`);
        const model = genAI.getGenerativeModel({ model: modelName });

        const result = await model.embedContent("Checking my key.");
        console.log("✅ Success! Your API Key is working perfectly.");
        console.log("📊 Vector Size:", result.embedding.values.length);

    } catch (error) {
        console.log(`❌ ${modelName} failed. Trying gemini-embedding-001...`);

        try {
            const backupModel = genAI.getGenerativeModel({ model: "gemini-embedding-001" });
            const result = await backupModel.embedContent("Checking my key.");
            console.log("✅ Success! Your key works, but use 'gemini-embedding-001' instead.");
        } catch (innerError) {
            console.error("❌ Still failing!");
            console.error("Final Error Message:", innerError.message);
            console.log("\n💡 TIP: Make sure you enabled 'Generative Language API' in your Google Cloud Project settings if you see a permission error.");
        }
    }
}

checkEmbeddingKey();