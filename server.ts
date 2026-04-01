import express, { Request, Response } from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import multer from "multer";
import { createRequire } from "module";
import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import { MercadoPagoConfig, Preference } from 'mercadopago'; // IMPORTANTE: Mercado Pago

// Fix para pdf-parse en ES Modules
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");
const pdf = typeof pdfParse === 'function' ? pdfParse : pdfParse.default;

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });
const upload = multer({ storage: multer.memoryStorage() });

// Configuración de Mercado Pago
const client = new MercadoPagoConfig({ 
  accessToken: process.env.MP_ACCESS_TOKEN || "" 
});

async function startServer() {
  const app = express();
  const PORT = 5000; // Usando el puerto 5000

  app.use(express.json());

  // --- ENDPOINT DE MERCADO PAGO ---
  app.post("/api/create-preference", async (req: Request, res: Response): Promise<any> => {
    try {
      const preference = new Preference(client);
      
      // Construimos la URL de retorno de forma más segura
      // Si estamos en local será http://localhost:5000, si es HF será la URL del Space
      const protocol = req.headers['x-forwarded-proto'] || 'http';
      const host = req.headers.host || `localhost:${PORT}`;
      const origin = `${protocol}://${host}`;

      console.log("🔗 Configurando URLs de retorno para:", origin);

      const result = await preference.create({
        body: {
          items: [
            {
              id: "oficios-caba",
              title: "Generación de Oficios Judiciales",
              quantity: 1,
              unit_price: 20000,
              currency_id: "ARS",
            },
          ],
          // Mercado Pago exige que estas URLs sean strings válidos y completos
          back_urls: {
            success: origin,
            failure: origin,
            pending: origin,
          },
          auto_return: "approved",
        },
      });

      console.log("✅ Preferencia creada con éxito ID:", result.id);
      res.json({ id: result.id, init_point: result.init_point });
    } catch (error: any) {
      // Ahora el log va a ser todavía más claro si algo falla
      console.error("❌ Error en Mercado Pago:", error.message || error);
      res.status(500).json({ error: "Error al crear pago" });
    }
  });

  // --- ENDPOINT DE GENERACIÓN DE OFICIOS (GEMINI) ---
  app.post("/api/generate-oficios", upload.fields([
    { name: "escritoInicial", maxCount: 1 },
    { name: "autoApertura", maxCount: 1 }
  ]), async (req: Request, res: Response): Promise<any> => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const { rol, template, references } = req.body;

      if (!files || !files.escritoInicial || !files.autoApertura) {
        return res.status(400).json({ error: "Faltan documentos PDF." });
      }

      const extractText = async (file: Express.Multer.File) => {
        try {
          if (typeof pdf === 'function') {
            const data = await pdf(file.buffer);
            return data.text.trim();
          }
          return "";
        } catch (err) {
          return "";
        }
      };

      const textEscrito = await extractText(files.escritoInicial[0]);
      const textAuto = await extractText(files.autoApertura[0]);

      const preparePart = (file: Express.Multer.File, extractedText: string) => {
        if (extractedText && extractedText.length > 200) {
          return { text: extractedText };
        } else {
          return {
            inlineData: {
              data: file.buffer.toString("base64"),
              mimeType: "application/pdf"
            }
          };
        }
      };

      const systemInstruction = `
        Eres un asistente legal experto en CABA. Tu tarea tiene dos pasos:
        
        PASO 1: Generar una tabla Markdown (CHECKLIST) con: | Entidad | Qué se pide | Juzgado y Autoridades |.
        Debes incluir TODAS las entidades autorizadas en el Auto de Apertura para la parte ${rol} (incluyendo todos los codemandados si corresponde).
        
        PASO 2: Redactar los oficios para CADA entidad de la tabla usando el "Modelo de Oficio" proporcionado.
        
        REGLAS DE REDACCIÓN:
        - Reemplaza [ ] con datos reales. 
        - Si no tienes el domicilio de la entidad, pon una línea de puntos larga para completar.
        - Identifica el fuero (Civil o del Trabajo) y completa [FUERO] correctamente.
        - Usa las "Referencias de Juzgados" para nombres de Jueces y Secretarios.
      `;

      const response = await ai.models.generateContent({
        model: "gemini-2.0-flash",
        contents:[{ 
          parts:[
            { text: `REFERENCIAS: ${references}\n\nMODELO: ${template}\n\nROL: ${rol}` },
            preparePart(files.escritoInicial[0], textEscrito),
            preparePart(files.autoApertura[0], textAuto)
          ] 
        }],
        config: { systemInstruction, temperature: 0.1 }
      });

      res.json({ result: response.text });
    } catch (error: any) {
      console.error("❌ Error en Gemini:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Configuración de Vite / Static
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), "dist")));
    app.get("*", (req, res) => res.sendFile(path.join(process.cwd(), "dist", "index.html")));
  }

  app.listen(PORT, "0.0.0.0", () => console.log(`🚀 Sistema listo en http://localhost:${PORT}`));
}

startServer();