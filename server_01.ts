import express, { Request, Response } from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import multer from "multer";
// @ts-ignore
//import pdf from "pdf-parse";
import { createRequire } from "module";
import "dotenv/config"; // ¡Importante para que lea tu archivo .env!
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });
const upload = multer({ storage: multer.memoryStorage() });
// Solución para importar pdf-parse en ES Modules
const require = createRequire(import.meta.url);
const pdf = require("pdf-parse");

async function startServer() {
  const app = express();
  const PORT = 5000;

  app.use(express.json());

  // API to generate oficios from PDFs
  app.post("/api/generate-oficios", upload.fields([
    { name: "escritoInicial", maxCount: 1 },
    { name: "autoApertura", maxCount: 1 }
  ]), async (req: Request, res: Response) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const rol = req.body.rol;
      const template = req.body.template;
      const references = req.body.references;

      if (!files || !files.escritoInicial || !files.autoApertura) {
        return res.status(400).json({ error: "Faltan documentos PDF." });
      }

      // 1. Extract text using pdf-parse (simulating local reader like pymupdf)
      const extractText = async (file: Express.Multer.File) => {
        try {
          const data = await pdf(file.buffer);
          return data.text.trim();
        } catch (err) {
          console.error("Error extracting text from PDF:", err);
          return "";
        }
      };

      const textEscrito = await extractText(files.escritoInicial[0]);
      const textAuto = await extractText(files.autoApertura[0]);

      // 2. Prepare parts for Gemini
      // If text is found, we use it. If not, we send the PDF for OCR fallback.
      const preparePart = (file: Express.Multer.File, extractedText: string) => {
        if (extractedText.length > 100) {
          // If we have enough text, we use it to save tokens
          return { text: extractedText };
        } else {
          // Fallback: Send PDF for OCR
          return {
            inlineData: {
              data: file.buffer.toString("base64"),
              mimeType: "application/pdf"
            }
          };
        }
      };

      const escritoPart = preparePart(files.escritoInicial[0], textEscrito);
      const autoPart = preparePart(files.autoApertura[0], textAuto);

      const systemInstruction = `
        Eres un experto abogado procesalista en CABA, Argentina.
        Tu tarea es generar TODOS los oficios judiciales solicitados en un escrito judicial (demanda o contestación) que hayan sido debidamente autorizados en el auto de apertura a prueba, SIN OMITIR NINGUNO. Identifica el fuero del proceso (Civil o Laboral). Si es Civil, reemplaza [FUERO] por 'Civil'. Si es Laboral, reemplaza [FUERO] por 'del Trabajo'.

        REGLAS:
        1. Analiza el "Escrito Inicial" para identificar todos los pedidos de informes (oficios) y su finalidad.
        2. Analiza el "Auto de Apertura a Prueba" para verificar cuáles de esos pedidos fueron autorizados por el juez.
        3. Genera UNICAMENTE los oficios que fueron pedidos Y autorizados.
        4. Utiliza el "Modelo de Oficio" (template) proporcionado.
        5. Utiliza las "Referencias de Juzgados" para completar el domicilio del juzgado interviniente.
        6. El rol del consultante es: ${rol}.
        7. Completa todos los campos entre corchetes [ ] con la información extraída.
        8. Devuelve los oficios en formato Markdown.

        INSTRUCCIONES CRÍTICAS:
        1. IDENTIFICACIÓN DE PARTES: Si el rol es "Demandada", debes incluir los oficios solicitados por la demandada principal Y por todos los codemandados.
        2. ANÁLISIS DEL AUTO DE PRUEBA: Busca específicamente el párrafo que comienza con "Líbrense los oficios solicitados..." o similar. Debes generar un oficio por CADA ENTIDAD mencionada en ese párrafo que corresponda al rol seleccionado.
        3. EXHAUSTIVIDAD: No resumas. Si el juez autorizó 10 oficios diferentes, debes generar 10 oficios diferentes.
        4. CONTENIDO DE LOS INFORMES: Para saber QUÉ preguntar en cada oficio, busca en el "Escrito Inicial" los puntos de prueba informativa ofrecidos para cada entidad. 
      `;

      const prompt = `
        MODELO DE OFICIO:
        ${template}

        REFERENCIAS DE JUZGADOS CABA:
        ${references}

        ESCRIITO INICIAL (Demanda/Contestación):
        (Ver adjunto o texto extraído)

        AUTO DE APERTURA A PRUEBA:
        (Ver adjunto o texto extraído)

        ROL DEL CONSULTANTE: ${rol}

        Por favor, genera todos los oficios correspondientes.
      `;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ 
          parts: [
            { text: prompt },
            escritoPart,
            autoPart
          ] 
        }],
        config: {
          systemInstruction,
        },
      });

      res.json({ result: response.text || "No se pudieron generar los oficios." });
    } catch (error) {
      console.error("Error generating oficios:", error);
      res.status(500).json({ error: "Error en el servidor al procesar los documentos." });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
