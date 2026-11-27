# ZeroTrust Redact

Aplicación web en **Next.js + TypeScript** para la detección y censura local (*client-side*) de información personal identificable (PII) en archivos PDF e imágenes, sin transmitir el contenido original del documento hacia servidores externos.

## Arquitectura Técnica

- **Procesamiento local (`public/pdf-worker.js`):** Utiliza Web Workers junto con `pdf-lib`, `pdfjs-dist` y `tesseract.js` para rasterizar y ofuscar patrones sensibles (cédulas, correos, números de tarjeta y fechas) directamente en la memoria del navegador.
- **Verificación de integridad:** Calcula el hash `SHA-256` en cliente mediante `window.crypto.subtle` y genera un reporte local en PDF de los elementos redactados.
- **Gestión de uso y licencias:** Endpoints Next.js App Router (`/api/process-document`, `/api/usage`, `/api/checkout`) respaldados por Supabase y pasarelas de pago configurables mediante variables de entorno (`.env.example`).

## Ejecución en local

```bash
cp .env.example .env.local
npm install
npm run dev
```

Abre `http://localhost:3000` en tu navegador.

## Autor

**Damian Fabricio Macancela Caguana** — Estudiante de Ciberseguridad (ITSA) y Derecho (UTPL).

## Licencia

Distribuido bajo licencia MIT. Ver [LICENSE](LICENSE).
