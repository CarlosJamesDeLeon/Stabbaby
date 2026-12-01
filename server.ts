import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";

const PORT = 3000;

const localBlockedDates: Array<{ id?: string; date: string; reason?: string }> = [];
const javaBackendUrl = process.env.JAVA_BACKEND_URL || "http://127.0.0.1:8080";

async function startServer() {
  const app = express();
  
  app.use(express.json());

  app.get("/api/blocked-dates", (req, res) => {
    res.json(localBlockedDates);
  });

  app.post("/api/bookings", async (req, res) => {
    try {
      const response = await fetch(new URL("/api/bookings", javaBackendUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
        signal: AbortSignal.timeout(30000),
      });
      const bookingResponse = await response.json();
      res.status(response.status).json(bookingResponse);
    } catch (err) {
      console.error("Could not reach the Java booking API:", err);
      res.status(502).json({ error: "Booking service unavailable" });
    }
  });

  app.post("/api/contact", async (req, res) => {
    try {
      const contactMsg = {
        ...req.body,
        id: `contact_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        created_at: new Date().toISOString()
      };
      console.log(`[Contact] Received inquiry from ${contactMsg.name || 'Anonymous'} (${contactMsg.contact || 'No contact'}): "${contactMsg.subject || 'general'}"`);
      res.json({ success: true, data: contactMsg });
    } catch (err) {
      console.error("Error handling contact inquiry:", err);
      res.status(500).json({ error: "Failed to process inquiry" });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  server.on("error", (err: any) => {
    if (err.code === "EADDRINUSE") {
      console.warn(`Port ${PORT} is in use; dev server instance running.`);
    } else {
      console.error("Server error event:", err);
    }
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

startServer();
