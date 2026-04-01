import { useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import { FileText, Send, Loader2, Scale, Info, CheckCircle2, AlertCircle, Upload, File, CreditCard } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

export default function App() {
  // 1. Inicializamos el estado leyendo desde localStorage para que no se borre al recargar
  const [isPaid, setIsPaid] = useState(() => {
    if (import.meta.env.DEV) return true; 
    return localStorage.getItem("pago_oficios") === "true";
  });

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    
    // Mercado Pago devuelve el estado en 'status' o 'collection_status'
    const paymentStatus = urlParams.get("status") || urlParams.get("collection_status");

    if (paymentStatus === "success" || paymentStatus === "approved") {
      setIsPaid(true);
      localStorage.setItem("pago_oficios", "true"); // Guardamos el éxito del pago
      
      // Limpiamos la URL para que quede estética y no se procese dos veces
      const newUrl = window.location.pathname;
      window.history.replaceState({}, document.title, newUrl);
    }
  }, []);

  // Función opcional para "Cerrar Sesión / Resetear pago" si quisieras
  const resetPayment = () => {
    setIsPaid(false);
    localStorage.removeItem("pago_oficios");
  };

  const handlePayment = async () => {
    try {
      setError(""); // Limpiamos errores previos
      const response = await fetch("/api/create-preference", {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("No se pudo conectar con el servidor de pagos.");
      }

      const data = await response.json();

      // Redirigir al usuario a la página de pago de Mercado Pago
      if (data.init_point) {
        window.location.href = data.init_point;
      } else {
        throw new Error("No se recibió el punto de inicio de pago.");
      }
    } catch (err: any) {
      console.error("Error en el pago:", err);
      setError("Ocurrió un error al intentar procesar el pago. Intente más tarde.");
    }
  };
  
  const [escritoInicial, setEscritoInicial] = useState<File | null>(null);
  const [autoApertura, setAutoApertura] = useState<File | null>(null);
  const [rol, setRol] = useState<"Actora" | "Demandada">("Actora");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [template, setTemplate] = useState("");
  const [references, setReferences] = useState("");

  useEffect(() => {
    // Load template and references from the server
    const loadResources = async () => {
      try {
        const [tempRes, refRes] = await Promise.all([
          fetch("/template.md"),
          fetch("/references.md"),
        ]);
        const tempText = await tempRes.text();
        const refText = await refRes.text();
        setTemplate(tempText);
        setReferences(refText);
      } catch (err) {
        console.error("Error loading resources:", err);
        setError("No se pudieron cargar los modelos de referencia.");
      }
    };
    loadResources();
  }, []);

  const handleGenerate = async () => {
    if (!escritoInicial || !autoApertura) {
      setError("Por favor, suba ambos documentos PDF.");
      return;
    }

    setLoading(true);
    setError("");
    setResult("");

    const formData = new FormData();
    formData.append("escritoInicial", escritoInicial);
    formData.append("autoApertura", autoApertura);
    formData.append("rol", rol);
    formData.append("template", template);
    formData.append("references", references);

    try {
      const response = await fetch("/api/generate-oficios", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || "Error en el servidor");
      }

      const data = await response.json();
      setResult(data.result);
    } catch (err: any) {
      setError(err.message || "Ocurrió un error al generar los oficios. Intente nuevamente.");
    } finally {
      setLoading(false);
    }
  };

  const FileUpload = ({ 
    label, 
    file, 
    setFile, 
    id 
  }: { 
    label: string, 
    file: File | null, 
    setFile: (f: File | null) => void,
    id: string
  }) => (
    <div className="space-y-2">
      <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">
        {label}
      </label>
      <div className="relative group">
        <input
          type="file"
          accept=".pdf"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
          id={id}
        />
        <div className={`w-full h-32 border-2 border-dashed rounded-xl flex flex-col items-center justify-center transition-all ${
          file 
            ? "border-blue-500 bg-blue-50" 
            : "border-gray-200 bg-gray-50 group-hover:border-blue-400 group-hover:bg-white"
        }`}>
          {file ? (
            <div className="flex flex-col items-center gap-2">
              <File className="w-8 h-8 text-blue-600" />
              <span className="text-sm font-medium text-blue-700 truncate max-w-[200px]">
                {file.name}
              </span>
              <button 
                onClick={(e) => { e.stopPropagation(); setFile(null); }}
                className="text-[10px] text-red-500 hover:underline"
              >
                Quitar archivo
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <Upload className="w-8 h-8 text-gray-300 group-hover:text-blue-400" />
              <span className="text-sm text-gray-400 group-hover:text-blue-500">
                Subir PDF
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#212529] font-sans selection:bg-blue-100">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-lg">
              <Scale className="text-white w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-gray-800">
              Legalito Oficios <span className="text-blue-600">CABA</span>
            </h1>
          </div>
          <div className="text-sm text-gray-500 font-medium hidden sm:block">
            Generador Inteligente de Oficios Judiciales
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Input Section */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
              <div className="flex items-center gap-2 mb-4">
                <FileText className="w-5 h-5 text-blue-600" />
                <h2 className="font-semibold text-gray-700">Documentos del Proceso</h2>
              </div>

              <div className="space-y-6">
                <FileUpload 
                  label="Escrito Inicial (Demanda o Contestación)" 
                  file={escritoInicial} 
                  setFile={setEscritoInicial}
                  id="escrito-upload"
                />

                <FileUpload 
                  label="Auto de Apertura a Pruebas" 
                  file={autoApertura} 
                  setFile={setAutoApertura}
                  id="auto-upload"
                />

                <div className="pt-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                    Rol del Consultante
                  </label>
                  <div className="flex gap-4">
                    <button
                      onClick={() => setRol("Actora")}
                      className={`flex-1 py-3 px-4 rounded-xl border-2 transition-all flex items-center justify-center gap-2 font-medium ${
                        rol === "Actora"
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-gray-100 bg-white text-gray-500 hover:border-gray-200"
                      }`}
                    >
                      {rol === "Actora" && <CheckCircle2 className="w-4 h-4" />}
                      Parte Actora
                    </button>
                    <button
                      onClick={() => setRol("Demandada")}
                      className={`flex-1 py-3 px-4 rounded-xl border-2 transition-all flex items-center justify-center gap-2 font-medium ${
                        rol === "Demandada"
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-gray-100 bg-white text-gray-500 hover:border-gray-200"
                      }`}
                    >
                      {rol === "Demandada" && <CheckCircle2 className="w-4 h-4" />}
                      Parte Demandada
                    </button>
                  </div>
                </div>

                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-center gap-2 p-3 bg-red-50 text-red-600 rounded-lg text-sm border border-red-100"
                  >
                    <AlertCircle className="w-4 h-4" />
                    {error}
                  </motion.div>
                )}

                {!isPaid ? (
                  <button
                    onClick={handlePayment}
                    className="w-full py-4 bg-green-600 hover:bg-green-700 text-white rounded-xl font-bold transition-all shadow-lg flex items-center justify-center gap-2"
                  >
                    <CreditCard className="w-5 h-5" />
                    Pagar para Generar ($20.000)
                  </button>
                ) : (
                  <button
                    onClick={handleGenerate}
                    disabled={loading}
                    className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-xl font-bold transition-all shadow-lg flex items-center justify-center gap-2"
                  >
                    {loading ? <Loader2 className="animate-spin" /> : <Send />}
                    Generar Oficios (Pago Aprobado)
                  </button>
                )}
              </div>
            </section>

            <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 flex gap-3">
              <div className="shrink-0">
                <Info className="w-5 h-5 text-blue-600" />
              </div>
              <p className="text-xs text-blue-800 leading-relaxed">
                El sistema utiliza extracción local de texto y OCR de IA como respaldo para procesar documentos escaneados.
              </p>
            </div>
          </div>

          {/* Output Section */}
          <div className="lg:col-span-7">
            <div className="bg-white min-h-[600px] rounded-2xl shadow-sm border border-gray-100 flex flex-col overflow-hidden">
              <div className="bg-gray-50 px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <h3 className="font-semibold text-gray-700">Oficios Generados</h3>
                {result && (
                  <button 
                    onClick={() => window.print()}
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 uppercase tracking-widest"
                  >
                    Imprimir / PDF
                  </button>
                )}
              </div>
              
              <div className="flex-1 p-8 overflow-y-auto">
                <AnimatePresence mode="wait">
                  {!result && !loading && (
                    <motion.div
                      key="empty"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="h-full flex flex-col items-center justify-center text-center space-y-4"
                    >
                      <div className="bg-gray-100 p-6 rounded-full">
                        <FileText className="w-12 h-12 text-gray-300" />
                      </div>
                      <div>
                        <p className="text-gray-500 font-medium">No hay oficios generados aún</p>
                        <p className="text-gray-400 text-sm">Suba los documentos PDF y presione "Generar Oficios"</p>
                      </div>
                    </motion.div>
                  )}

                  {loading && (
                    <motion.div
                      key="loading"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="h-full flex flex-col items-center justify-center text-center space-y-6"
                    >
                      <div className="relative">
                        <div className="w-20 h-20 border-4 border-blue-100 border-t-blue-600 rounded-full animate-spin" />
                        <Scale className="w-8 h-8 text-blue-600 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                      </div>
                      <div className="space-y-2">
                        <p className="text-gray-700 font-semibold text-lg">Procesando Documentos Legales</p>
                        <div className="flex gap-1 justify-center">
                          <motion.div animate={{ opacity: [0, 1, 0] }} transition={{ repeat: Infinity, duration: 1.5, delay: 0 }} className="w-2 h-2 bg-blue-600 rounded-full" />
                          <motion.div animate={{ opacity: [0, 1, 0] }} transition={{ repeat: Infinity, duration: 1.5, delay: 0.2 }} className="w-2 h-2 bg-blue-600 rounded-full" />
                          <motion.div animate={{ opacity: [0, 1, 0] }} transition={{ repeat: Infinity, duration: 1.5, delay: 0.4 }} className="w-2 h-2 bg-blue-600 rounded-full" />
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {result && (
                    <motion.div
                      key="result"
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="prose prose-sm max-w-none prose-blue"
                    >
                      <ReactMarkdown>{result}</ReactMarkdown>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

        </div>
      </main>

      <footer className="max-w-6xl mx-auto px-6 py-8 border-t border-gray-200 mt-12">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-sm text-gray-400">
            &copy; 2026 Legalito Oficios CABA - Herramienta de asistencia legal.
          </p>
          <div className="flex gap-6">
            <a href="#" className="text-xs font-bold text-gray-400 uppercase tracking-widest hover:text-blue-600 transition-colors">Términos</a>
            <a href="#" className="text-xs font-bold text-gray-400 uppercase tracking-widest hover:text-blue-600 transition-colors">Privacidad</a>
            <a href="#" className="text-xs font-bold text-gray-400 uppercase tracking-widest hover:text-blue-600 transition-colors">Soporte</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
