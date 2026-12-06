# Report Hub

Aplicación web para recopilar los **informes mensuales de servicio** de una congregación y administrarlos desde un panel.

- **Formulario público** (`/`): cada persona envía su informe del mes anterior. Guarda borrador automático, tiene modo de texto grande y recordatorios por notificación push.
- **Panel de administración** (`/admin`, con login): ver, filtrar, editar y exportar informes a Excel, ver quiénes faltan por enviar, registrar asistencia a reuniones y enviar recordatorios push.
- **Super administrador**: gestión de cuentas de admin y borrado masivo de informes.

## Tecnologías

Vite · React 18 · TypeScript · Tailwind CSS · shadcn/ui · Supabase (Postgres, Auth, Realtime, Edge Functions) · Web Push (VAPID) · Vercel

## Requisitos

- Node.js 18+ y npm
- Un proyecto de [Supabase](https://supabase.com)
- (Opcional) Supabase CLI: se puede usar con `npx supabase ...`

## Puesta en marcha local

```sh
git clone https://github.com/Leonidas-cyber/report-hub.git
cd report-hub
npm install
cp .env.example .env   # y completa los valores (ver abajo)
npm run dev
```

### Variables de entorno (`.env`)

| Variable | Descripción |
| --- | --- |
| `VITE_SUPABASE_URL` | URL del proyecto Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Clave pública (anon) de Supabase |
| `VITE_VAPID_PUBLIC_KEY` | (Opcional) Clave pública VAPID. Si falta, se obtiene de la función `get-vapid-public-key` |

> Nunca subas el archivo `.env` al repositorio.

### Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm run lint` | ESLint |
| `npm test` | Pruebas (Vitest) |
| `npx tsc -p tsconfig.app.json --noEmit` | Revisión de tipos |

## Base de datos (Supabase)

Las migraciones están en `supabase/migrations/` y deben aplicarse **en orden de nombre**:

```sh
npx supabase login
npx supabase link --project-ref <TU_PROJECT_REF>
npx supabase db push
```

Después de la primera migración, agrega los correos autorizados a ser administradores:

```sql
INSERT INTO public.admin_allowed_emails (email) VALUES ('tu_correo@dominio.com');
```

El primer admin que se registre se promueve a super administrador.

### Orden especial de las migraciones de seguridad (2026-12-06)

Estas dos migraciones se aplican en momentos distintos:

1. `20261206000100_push_rpcs_and_attendance_lockdown.sql`: crea las funciones RPC de suscripción push y restringe `attendance_records` a administradores. Es compatible con el frontend anterior.
2. `20261206000200_push_subscriptions_lockdown.sql`: cierra `push_subscriptions`. Aplícala **solo después** de desplegar el frontend que usa las RPC; si no, las suscripciones push nuevas fallarán.

Si usas `supabase db push`, aplica primero la 1, despliega y luego la 2 (por ejemplo, manteniendo la 2 fuera de la carpeta hasta ese momento).

## Notificaciones push

1. Genera claves VAPID: `npx web-push generate-vapid-keys`
2. En Supabase → Edge Functions → Secrets agrega `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`.
3. Despliega las funciones:

```sh
npx supabase functions deploy send-push-notification
npx supabase functions deploy get-vapid-public-key
```

Guía detallada en [`docs/PUSH_NOTIFICATIONS_SETUP.md`](docs/PUSH_NOTIFICATIONS_SETUP.md).

La función `send-push-notification` solo permite **broadcast a administradores autenticados**. El modo prueba (`testMode`) requiere el `endpoint` de la suscripción a probar.

## Despliegue

El proyecto incluye `vercel.json` (rewrite a `index.html` para el router). En Vercel:

1. Importa el repositorio.
2. Define `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (y opcionalmente `VITE_VAPID_PUBLIC_KEY`).
3. Cada `git push` a la rama principal despliega automáticamente.

## Estructura

```
src/
  pages/          Index (formulario), Admin, Login, ResetPassword, About
  components/     UI, tablas/tarjetas de informes, asistencia, panel super admin
  hooks/          useServiceReports, useSuperintendents
  utils/          pushNotifications, notifications, exportExcel
  contexts/       AuthContext
  integrations/   Cliente y tipos de Supabase
supabase/
  migrations/     Esquema, RLS y funciones SQL
  functions/      send-push-notification, get-vapid-public-key
public/           Service worker (sw.js), manifest e íconos
```

## Seguridad: puntos a tener en cuenta

- Los informes se insertan públicamente (política RLS de inserción abierta, necesaria para el formulario); lectura, edición y borrado son solo para administradores.
- `push_subscriptions` y `attendance_records` no son accesibles públicamente (ver migraciones de 2026-12-06).
- No expongas la clave `service_role` ni `VAPID_PRIVATE_KEY` en el frontend.
