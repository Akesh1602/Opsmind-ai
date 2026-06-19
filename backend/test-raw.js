const { GoogleGenAI } = require('@google/genai');

// Replace with your actual API Key
const API_KEY = "YOUR_NEW_API_KEY";
const ai = new GoogleGenAI({ apiKey: API_KEY });

async function checkLatestGemini() {
    console.log("🔍 Fetching latest available models from Google...\n");

    try {
        // 1. List all models available to your key
        const models = await ai.models.list();

        console.log("✅ Models found on your account:");
        models.forEach(m => {
            // Look for models with 'embedContent' capability
            if (m.supportedGenerationMethods.includes('embedContent')) {
                console.log(` - 📦 ${m.name.split('/')[1]} (Embedding Model)`);
            } else {
                console.log(` - 🤖 ${m.name.split('/')[1]}`);
            }
        });

        console.log("\n🚀 Testing the newest 2026 Multimodal Embedding...");

        // 2. Test the specific model released this week
        const testModel = "gemini-embedding-2-preview";
        const result = await ai.models.embedContent({
            model: testModel,
            contents: [{ text: "Verifying March 2026 API Status" }],
            outputDimensionality: 768 // Matching your DB requirement
        });

        console.log(`✅ SUCCESS! ${testModel} is active.`);
        console.log("📊 Vector Dimensions:", result.embeddings[0].values.length);

    } catch (error) {
        console.error("❌ ERROR DETECTED");
        console.error("Message:", error.message);

        if (error.message.includes("400") || error.message.includes("API key not valid")) {
            console.log("\n💡 REASON: Your API key is likely restricted or was leaked in chat.");
            console.log("FIX: Go to AI Studio, create a NEW key in a NEW project, and wait 5 minutes.");
        }
    }
}

checkLatestGemini();