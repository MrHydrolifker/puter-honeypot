import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fetch from "node-fetch";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.SECRET_API_KEY;
const GUVI_ENDPOINT = "https://hackathon.guvi.in/api/updateHoneyPotFinalResult";

console.log("🔐 Loaded SECRET_API_KEY:", API_KEY ? "YES" : "NO");

// Session storage
const sessions = new Map();

// API key auth
app.use((req, res, next) => {
  const key = req.headers["x-api-key"];
  if (!key || key !== API_KEY) return res.status(401).json({ error: "Unauthorized" });
  next();
});

// Simple rule-based honeypot agent (for testing & hackathon spec compliance)
function honeypotAgent(messageText) {
  const text = messageText.toLowerCase();
  let scamDetected = false;
  let extractedIntelligence = {
    bankAccounts: [],
    upiIds: [],
    phishingLinks: [],
    phoneNumbers: [],
    suspiciousKeywords: []
  };
  let agentReply = "";
  let agentNotes = "";

  // Detect keywords
  if (text.includes("bank") || text.includes("account") || text.includes("upi")) {
    scamDetected = true;
    if (text.includes("bank")) extractedIntelligence.suspiciousKeywords.push("bank");
    if (text.includes("blocked") || text.includes("suspended")) extractedIntelligence.suspiciousKeywords.push("account blocked");
    if (text.includes("verify") || text.includes("immediately") || text.includes("urgent")) extractedIntelligence.suspiciousKeywords.push("urgent", "verify now");

    agentReply = "Oh my god, really? I have my rent payment due today! How do I fix this? Please tell me what I need to do to unblock it right away.";
    agentNotes = "Scammer used urgency tactics and payment redirection";
  } else {
    agentReply = "Hmm, I need more information. Can you explain?";
  }

  return { scamDetected, agentReply, extractedIntelligence, agentNotes };
}

// Final callback to GUVI
async function sendFinalCallback(session) {
  try {
    await fetch(GUVI_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: session.sessionId,
        scamDetected: session.scamDetected,
        totalMessagesExchanged: session.history.length,
        extractedIntelligence: session.intelligence,
        agentNotes: session.agentNotes
      })
    });
    console.log("✅ GUVI callback sent for session:", session.sessionId);
  } catch (err) {
    console.error("❌ GUVI callback error:", err.message);
  }
}

// Main analyze endpoint
app.post("/analyze", async (req, res) => {
  try {
    const { sessionId, message, conversationHistory = [] } = req.body;
    if (!sessionId || !message?.text || !message?.sender)
      return res.status(400).json({ error: "Invalid request format" });

    if (!sessions.has(sessionId)) {
      sessions.set(sessionId, {
        sessionId,
        history: [...conversationHistory],
        scamDetected: false,
        intelligence: {
          bankAccounts: [],
          upiIds: [],
          phishingLinks: [],
          phoneNumbers: [],
          suspiciousKeywords: []
        },
        agentNotes: "",
        callbackSent: false
      });
    }

    const session = sessions.get(sessionId);
    session.history.push(message);

    // Agent decides reply
    const aiResult = honeypotAgent(message.text);

    // Merge intelligence
    session.scamDetected ||= aiResult.scamDetected;
    session.agentNotes = aiResult.agentNotes || session.agentNotes;
    for (const key of Object.keys(session.intelligence)) {
      session.intelligence[key] = [...new Set([...(session.intelligence[key] || []), ...(aiResult.extractedIntelligence[key] || [])])];
    }

    // Add AI reply to history
    session.history.push({
      sender: "user",
      text: aiResult.agentReply,
      timestamp: new Date().toISOString()
    });

    // Send callback only once
    if (session.scamDetected && !session.callbackSent) {
      await sendFinalCallback(session);
      session.callbackSent = true;
    }

    // Return AI reply
    return res.json({
      status: "success",
      reply: aiResult.agentReply
    });

  } catch (err) {
    console.error("❌ Server error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.listen(PORT, () => console.log(`🔥 Agentic Honeypot running on port ${PORT}`));
