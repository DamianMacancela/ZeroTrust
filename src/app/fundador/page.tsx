import Link from 'next/link';
import { ShieldCheck, ArrowLeft, Award, Lock } from 'lucide-react';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: "Sobre el Autor | ZeroTrust Redact",
  description: "Proyecto desarrollado por Damian Fabricio Macancela Caguana, estudiante de Ciberseguridad (ITSA) y Derecho (UTPL).",
  keywords: ["ZeroTrust Redact", "ciberseguridad", "LOPDP Ecuador", "Zero-Data", "ITSA", "UTPL"],
};

export default function FounderPage() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans">
      <nav className="border-b border-slate-200 bg-white/95 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <div className="bg-slate-950 p-2.5 rounded-lg shadow-sm border border-slate-800">
              <ShieldCheck className="h-6 w-6 text-white" />
            </div>
            <div>
              <span className="block font-bold text-xl tracking-tight text-slate-900 leading-none">ZeroTrust</span>
            </div>
          </Link>
        </div>
      </nav>

      <main className="max-w-4xl mx-auto px-4 py-16">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-blue-600 mb-8 hover:text-blue-800 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Volver al inicio
        </Link>

        <div className="bg-white rounded-3xl p-8 md:p-12 shadow-sm border border-slate-200 mb-12">
          <div className="flex flex-col md:flex-row gap-10 items-start">
            <div className="w-full md:w-1/3">
              <div className="aspect-square bg-slate-100 rounded-2xl border-4 border-white shadow-lg overflow-hidden flex items-center justify-center relative">
                <div className="absolute inset-0 bg-gradient-to-tr from-slate-800 to-slate-900 flex items-center justify-center">
                  <span className="text-6xl font-black text-white/20">DM</span>
                </div>
              </div>
            </div>
            <div className="w-full md:w-2/3">
              <h1 className="text-3xl font-black mb-2">Damian Fabricio Macancela Caguana</h1>
              <h2 className="text-lg text-blue-600 font-bold mb-6">Estudiante de Ciberseguridad (ITSA) &amp; Derecho (UTPL)</h2>

              <div className="prose prose-slate prose-lg max-w-none space-y-4 text-slate-600 text-base">
                <p>
                  <strong>ZeroTrust Redact</strong> nació como un proyecto técnico-jurídico para resolver un problema común: muchas personas y oficinas suben documentos con cédulas, cuentas o historiales médicos a servicios web gratuitos que procesan los archivos en servidores externos.
                </p>
                <p>
                  El objetivo de esta aplicación es ejecutar el análisis y censura directamente en el navegador del usuario mediante Web Workers, evitando enviar el contenido del archivo original a la red y generando un resumen local con hash SHA-256 de verificación.
                </p>
              </div>

              <div className="flex flex-wrap gap-4 mt-8">
                <a href="https://damianmacancela.github.io" target="_blank" rel="noopener noreferrer" className="bg-slate-950 hover:bg-slate-800 text-white font-bold py-3 px-6 rounded-xl transition-colors text-sm">
                  Ver Portafolio Técnico
                </a>
                <a href="https://github.com/DamianMacancela/ZeroTrust" target="_blank" rel="noopener noreferrer" className="border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold py-3 px-6 rounded-xl transition-colors text-sm">
                  Código en GitHub
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <ShieldCheck className="w-8 h-8 text-blue-600 mb-4" />
            <h3 className="font-bold text-lg mb-2">Procesamiento Local</h3>
            <p className="text-slate-600 text-sm">El documento se analiza y modifica en la memoria local del navegador mediante Web Workers.</p>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <Lock className="w-8 h-8 text-blue-600 mb-4" />
            <h3 className="font-bold text-lg mb-2">Enfoque LOPDP</h3>
            <p className="text-slate-600 text-sm">Diseñado considerando el principio de privacidad desde el diseño y minimización de transferencias.</p>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <Award className="w-8 h-8 text-blue-600 mb-4" />
            <h3 className="font-bold text-lg mb-2">Evidencia Verificable</h3>
            <p className="text-slate-600 text-sm">Generación local de reporte de auditoría en PDF con resumen de elementos censurados y hash SHA-256.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
