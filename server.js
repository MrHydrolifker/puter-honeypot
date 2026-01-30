import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fetch from "node-fetch";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

/* ===============================
   CONFIG
================================ */
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.SECRET_API_KEY; // ✅ FIXED
const GUVI_ENDPOINT =
  "https://hackathon.guvi.in/api/updateHoneyPotFinalResult";

/* ===============================
   STARTUP DEBUG (SAFE)
================================ */
console.log("🔐 Loaded SECRET_API_KEY:", API_KEY ? "YES" : "NO");

/* ===============================
   IN-MEMORY SESSION STORE
================================ */
const sessions = new Map();

/* ===============================
   API KEY AUTH (DEBUGGED)
================================ */
app.use((req, res, next) => {
  const key = req.headers["x-api-key"];

  console.log("➡️ Incoming x-api-key:", key);
  console.log("➡️ Expected key:", API_KEY);

  if (!key || key !== API_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
});

/* ===============================
   AGENTIC HONEYPOT BRAIN
================================ */
function honeypotAgent(messageText) {
  const text = messageText.toLowerCase();

  let scamScore = 0;
  let keywords = [];

  if (text.includes("bank")) {
    scamScore += 0.3;
    keywords.push("bank");
  }
  if (text.includes("blocked") || text.includes("suspended")) {
    scamScore += 0.3;
    keywords.push("account blocked");
  }
  if (text.includes("urgent") || text.includes("immediately")) {
    scamScore += 0.4;
    keywords.push("urgency");
  }

  const reply =
    scamScore >= 0.5
      ? "Oh my god, really? I have my rent payment due today! How do I fix this? Please tell me what I need to do to unblock it right away."
      : "That sounds serious. Can you explain what happened?";

  return {
    scamDetected: scamScore >= 0.6,
    reply,
    keywords
  };
}

/* ===============================
   FINAL CALLBACK TO GUVI
================================ */
async function sendFinalCallback(session) {
  try {
    await fetch(GUVI_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: session.sessionId,
        scamDetected: session.scamDetected,
        totalMessagesExchanged: session.history.length,
        extractedIntelligence: {
          suspiciousKeywords: session.keywords
        },
        agentNotes: "Detected urgency-based bank scam"
      })
    });

    console.log("✅ GUVI final callback sent:", session.sessionId);
  } catch (err) {
    console.error("❌ GUVI callback error:", err.message);
  }
}

/* ===============================
   MAIN ANALYZE ENDPOINT
================================ */
app.post("/analyze", async (req, res) => {
  try {
    const {
      sessionId,
      message,
      conversationHistory = [],
      metadata
    } = req.body;

    if (!sessionId || !message?.text || !message?.sender) {
      return res.status(400).json({ error: "Invalid request format" });
    }

    if (!sessions.has(sessionId)) {
      sessions.set(sessionId, {
        sessionId,
        history: [...conversationHistory],
        scamDetected: false,
        keywords: [],
        callbackSent: false
      });
    }

    const session = sessions.get(sessionId);
    session.history.push(message);

    const aiResult = honeypotAgent(message.text);

    session.scamDetected ||= aiResult.scamDetected;
    session.keywords.push(...aiResult.keywords);

    if (session.scamDetected && !session.callbackSent) {
      await sendFinalCallback(session);
      session.callbackSent = true;
    }

    return res.json({
      status: "success",
      reply: aiResult.reply
    });
  } catch (err) {
    console.error("❌ Server error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ===============================
   START SERVER
================================ */
app.listen(PORT, () => {
  console.log(`🔥 Agentic Honeypot running on port ${PORT}`);
});
