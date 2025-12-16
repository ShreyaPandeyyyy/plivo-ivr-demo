require("dotenv").config();
const express = require("express");
const plivo = require("plivo");

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// ✅ Add this so Plivo/ngrok doesn't show the browser warning page
app.use((req, res, next) => {
  res.setHeader("ngrok-skip-browser-warning", "true");
  next();
});

const client = new plivo.Client(
  process.env.PLIVO_AUTH_ID,
  process.env.PLIVO_AUTH_TOKEN
);

const PORT = process.env.PORT || 3000;

// Helper to send XML
function sendXML(res, xml) {
  res.set("Content-Type", "text/xml");
  res.status(200).send(xml);
}

// Health check
app.get("/", (req, res) => {
  res.send("Plivo IVR Demo running ✅");
});

/**
 * OPTIONAL: Trigger outbound call via API
 * POST /call
 * body: { "to": "+91xxxxxxxxxx" }
 */
app.post("/call", async (req, res) => {
  try {
    const to = req.body.to;
    if (!to) {
      return res.status(400).json({ error: "Missing 'to' number" });
    }

    const answerUrl = `${process.env.BASE_URL}/answer`;

    const response = await client.calls.create(
      process.env.PLIVO_FROM_NUMBER,
      to,
      answerUrl,
      { answerMethod: "GET" }
    );

    res.json({ success: true, response });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * LEVEL 1 – Language selection
 */
app.get("/answer", (req, res) => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Speak>Welcome to InspireWorks demo I V R.</Speak>

  <GetDigits action="${process.env.BASE_URL}/level1" method="POST"
             timeout="7" numDigits="1" retries="2">
    <Speak>
      For English press 1.
      Para Español oprima 2.
    </Speak>
  </GetDigits>

  <Speak>No input received. Goodbye.</Speak>
</Response>`;
  sendXML(res, xml);
});

/**
 * Handle language input
 */
app.post("/level1", (req, res) => {
  const digit = (req.body.Digits || "").trim();

  let lang;
  if (digit === "1") lang = "en";
  else if (digit === "2") lang = "es";

  if (!lang) {
    return sendXML(
      res,
      `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Speak>Invalid input. Redirecting to main menu.</Speak>
  <Redirect method="GET">${process.env.BASE_URL}/answer</Redirect>
</Response>`
    );
  }

  const menuText =
    lang === "en"
      ? "Press 1 to play a short audio. Press 2 to connect to a live associate."
      : "Oprima 1 para escuchar audio. Oprima 2 para conectar con un agente.";

  sendXML(
    res,
    `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Speak>${lang === "en" ? "You selected English." : "Ha seleccionado Español."}</Speak>

  <GetDigits action="${process.env.BASE_URL}/level2?lang=${lang}"
             method="POST" timeout="7" numDigits="1" retries="2">
    <Speak>${menuText}</Speak>
  </GetDigits>

  <Speak>Goodbye.</Speak>
</Response>`
  );
});

/**
 * LEVEL 2 – Audio or Forward Call
 */
app.post("/level2", (req, res) => {
  const lang = req.query.lang || "en";
  const digit = (req.body.Digits || "").trim();

  if (digit === "1") {
    return sendXML(
      res,
      `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Speak>${lang === "en" ? "Playing audio now." : "Reproduciendo audio."}</Speak>
  <Play>${process.env.AUDIO_URL}</Play>
  <Speak>${lang === "en" ? "Thank you. Goodbye." : "Gracias. Adiós."}</Speak>
</Response>`
    );
  }

  if (digit === "2") {
    return sendXML(
      res,
      `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Speak>${lang === "en" ? "Connecting you now." : "Conectando ahora."}</Speak>
  <Dial callerId="${process.env.PLIVO_FROM_NUMBER}">
    <Number>${process.env.ASSOCIATE_NUMBER}</Number>
  </Dial>
  <Speak>Call failed. Goodbye.</Speak>
</Response>`
    );
  }

  sendXML(
    res,
    `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Speak>Invalid input. Returning to main menu.</Speak>
  <Redirect method="GET">${process.env.BASE_URL}/answer</Redirect>
</Response>`
  );
});

app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
});
