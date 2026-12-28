# ITT GENERADOR

Aplicación web para **ITT INGENIERÍA** que automatiza la elaboración de informes técnicos de campo: el técnico ingresa los datos, actividades e imágenes del servicio (con dictado por voz y compresión automática en el celular), **Gemini** redacta el informe estructurado, el técnico lo revisa/edita y finaliza para generar un **PDF con membrete corporativo** (Playwright), y el encargado gestiona la entrega al cliente.

---

## Estructura del proyecto

- `frontend/`: React + Vite + TypeScript + Tailwind CSS (diseño *mobile-first*, español).
- `backend/`: Node.js + Express + TypeScript + `@google/genai` + Playwright + Zod.
- `supabase/migrations/`: Esquema PostgreSQL, políticas Row Level Security (RLS) y buckets privados.

---

## 1. Requisitos previos

- **Node.js 22+** (probado con Node 24)
- Cuenta y proyecto en **Supabase**
- **API Key de Google AI Studio** (sin Vertex AI ni Google Cloud billing)

---

## 2. Configuración de Supabase (Base de datos, Auth y Storage)

1. Crea un proyecto nuevo en [Supabase](https://supabase.com).
2. Ve al **SQL Editor** y ejecuta en orden:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_and_storage.sql`
   - `supabase/migrations/003_grants_permissions.sql`
   - `supabase/migrations/004_username_login.sql` (permite iniciar sesión con correo o usuario)
   - `supabase/migrations/005_membrete_pdf.sql` (permite adjuntar un membrete corporativo en PDF)
3. **Desactivar el registro abierto (muy importante):**
   - En el panel de Supabase ve a **Authentication → Sign In / Providers** (o **Settings → Auth**).
   - Desactiva **Allow new users to sign up** (registro público apagado).
   - Así, únicamente los administradores podrán crear o invitar usuarios desde el panel de Administración o el script inicial.
4. *(Opcional recomendado)* En **Authentication → Multi-Factor**, confirma que **TOTP** esté habilitado para que los roles `encargado` y `admin` activen 2FA desde `/seguridad`.

---

## 3. Variables de entorno

### Backend (`backend/.env`)
Copia `backend/.env.example` a `backend/.env` y completa los valores:

```env
GEMINI_API_KEY=tu_api_key_de_ai_studio
GEMINI_MODEL=gemini-4-hydrogen
GEMINI_THINKING_LEVEL=LOW
GEMINI_TIMEOUT_MS=60000
SUPABASE_URL=https://tu-proyecto.supabase.co
SUPABASE_SERVICE_ROLE_KEY=tu_service_role_key
FRONTEND_URL=http://localhost:5173
PORT=3001
```

### Frontend (`frontend/.env`)
Copia `frontend/.env.example` a `frontend/.env`:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu_anon_public_key
VITE_API_URL=http://localhost:3001
```

> ⚠️ **Seguridad:** `GEMINI_API_KEY` y `SUPABASE_SERVICE_ROLE_KEY` viven únicamente en `backend/.env`, que está incluido en `.gitignore`.

---

## 4. Instalación y verificación paso a paso

### Instalar dependencias y Playwright
```bash
cd backend
npm install
npx playwright install chromium

cd ../frontend
npm install
```

### Probar primero la conexión con Gemini
Con `GEMINI_API_KEY` configurada en `backend/.env`, ejecuta:
```bash
cd backend
node --env-file=.env scripts/test-gemini.mjs
```
Este script ejecuta una prueba de texto y una prueba multimodal con imagen y muestra diagnósticos claros ante errores `400/403`, `404` (sugiriendo `gemini-3.8-flash`) o `429`.

### Crear el primer usuario Administrador
Con `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` configuradas en `backend/.env`:
```bash
cd backend
npm run seed:admin -- --email admin@ittingenieria.com --password "TuPasswordSegura123" --name "Administrador ITT"
```

### Ejecutar en desarrollo local
En dos terminales:
```bash
# Terminal 1 (Backend)
cd backend
npm run dev

# Terminal 2 (Frontend)
cd frontend
npm run dev
```
Abre `http://localhost:5173`.

---

## 5. Personalizar prompt de Gemini (Gema y ejemplos)

Una vez ingreses como **Administrador**, ve a la pestaña **Prompt de Gemini** en `/administracion` para pegar las instrucciones específicas de tu Gema y 2 o 3 ejemplos de informes ideales como referencia de estilo. Puedes restaurar el valor por defecto en cualquier momento.

---

## 6. Despliegue en producción

- **Backend (Cloud Run):**
  1. Usa `backend/Dockerfile` (incluye Chromium y dependencias de Playwright).
  2. Configura las variables de entorno en Cloud Run (`PORT=8080`, `FRONTEND_URL=https://tu-dominio-frontend`, `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, etc.).
- **Frontend (Vercel o Firebase Hosting):**
  1. Build command: `npm run build` desde `frontend/`, directorio de salida `dist`.
  2. Configura `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y `VITE_API_URL` apuntando a la URL HTTPS de Cloud Run.
  3. Configura reescritura SPA (`/* -> /index.html`).
