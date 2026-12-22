# Instalación y operaciones

## Supabase

El proyecto conectado es `pgosoyxbuxfrkfjvmflm`. Las migraciones en `supabase/migrations` reflejan las versiones aplicadas en el proyecto. No ejecutarlas a mano: las aplica un workflow de GitHub (ver [Migraciones en producción](#migraciones-en-producción)).

Para una instalación nueva, usar Supabase CLI autenticado, enlazar el proyecto y aplicar las migraciones. El cron contiene la URL de este proyecto: adaptarla al proyecto de destino antes de instalar.

Las funciones `account-admin` y `price-worker` verifican sus propias credenciales. Se despliegan con `verify_jwt=false`; esto es necesario para el cron y las publishable keys modernas. El worker admite una sesión activa de un miembro para actualizaciones manuales, o el secreto interno de cron. La función de cuentas exige un administrador activo o el token de configuración inicial.

Verificar en Authentication que el registro público esté deshabilitado y la contraseña mínima sea de 8 caracteres. El formulario requiere además una mayúscula y un número. `supabase/config.toml` configura este comportamiento para el entorno local; no confirma la configuración remota. La protección de contraseñas filtradas depende del plan de Supabase; no se contrató ningún servicio pago.

## Migraciones en producción

El workflow **Deploy Supabase** (`.github/workflows/deploy-supabase.yml`) corre en cada merge a `main`: aplica las migraciones pendientes y después publica las Edge Functions de `supabase/functions`. **Mergear el PR es la aprobación para modificar la base de producción**: revisar el SQL antes.

Se conserva la versión del nombre del archivo, así que no hace falta renombrarlo después. El resto de `supabase/config.toml`, incluida la sección `[auth]`, no se aplica a producción; SMTP, plantillas de correo y URLs se siguen configurando en el panel. No agregar un bloque `[remotes.*]` con el ID de este proyecto: cambia la configuración que usa el despliegue.

Vercel publica la app en el mismo merge, pero espera el check **Deploy Supabase** (Vercel → Settings → Build and Deployment → Deployment Checks). Si la migración falla, queda publicada la versión anterior.

Para reintentar: GitHub → Actions → Deploy Supabase → **Run workflow** sobre `main`. Siempre usa el último `main` y no repite migraciones ya aplicadas.

Configuración (una vez):

1. Supabase → Account → Access Tokens: token limitado a este proyecto con Project Settings (lectura), Connection Pooling (lectura), Database (lectura y escritura) y Edge Functions (lectura y escritura).
2. GitHub → Settings → Environments → `supabase-production`: permitir solo la rama `main` y guardar el token como secreto `SUPABASE_ACCESS_TOKEN`. Si el token vence, crear otro y reemplazar el secreto.
3. Supabase → Project Settings → Integrations: **Deploy to production** apagado. Con las dos vías activas, una misma migración podría aplicarse a la vez y fallar. Se reemplazó porque a veces no arrancaba después de un merge.

Reglas para cada migración:

- No aplicarla por otra vía (editor SQL, conector o API de Supabase). Quedaría registrada con otra versión y bloquearía las siguientes con "Remote migration versions not found in local migrations directory".
- Su fecha debe ser posterior a la última aplicada. Si otro PR con una fecha más nueva se mergeó antes, actualizar la fecha del archivo antes de mergear; si no, se rechaza.
- No editar un archivo ya aplicado: el cambio no se ejecuta. Crear una migración nueva.
- Debe funcionar con la versión de la app que ya está publicada, porque Vercel y Supabase no terminan al mismo tiempo. Agregar primero; borrar o renombrar columnas y funciones recién en un PR posterior, cuando la app ya no las use.
- Una tabla pública nueva lleva en la misma migración sus permisos explícitos, RLS y políticas: Supabase ya no los agrega solo ([explicit-table-grants.md](explicit-table-grants.md)).
- No puede requerir permisos de superusuario: en producción falla. Los tests de base la aplican con el mismo rol que producción (`postgres`), así que ese error aparece en el PR.

Si una migración falla, el error figura en la corrida de **Deploy Supabase** en la pestaña Actions. Ese archivo se revierte completo y no queda registrado, pero los anteriores del mismo merge sí quedan aplicados. Corregir el mismo archivo en un PR nuevo y mergearlo.

## Primera cuenta e invitaciones

La primera cuenta administradora ya está creada en el proyecto conectado. Su titular debe abrir su enlace privado y elegir una contraseña; la aplicación nunca elige la contraseña.

Para una instalación nueva, el script `npm run admin -- bootstrap correo` necesita `BOOTSTRAP_TOKEN` en el entorno privado. Obtenerlo del secreto `game_journal_setup` de Vault. El comando guarda el enlace en `.bootstrap-link.txt`, excluido de Git. Deja de funcionar una vez que existe un administrador.

Después, Configuración → Invitaciones permite generar enlaces privados de alta o recuperación. Copiar cada enlace solo a su destinatario. Los enlaces expiran: generar otro desde la sesión administradora cuando sea necesario.

Abrir un enlace no lo gasta: `/auth/confirm` muestra la página `/auth/continuar` y el token de un solo uso recién se verifica al tocar **Continuar**. Así las vistas previas de WhatsApp, Telegram o los escáneres de correo no lo invalidan.

## Recuperar contraseña por correo

El login ofrece "¿Olvidaste tu contraseña?" (`/recuperar`), que llama a `resetPasswordForEmail`. La respuesta es la misma exista o no la cuenta. Para que el correo llegue a cualquier dirección hace falta SMTP propio; el servicio incluido de Supabase solo envía a miembros del equipo del proyecto.

Configuración (una vez, en el panel de Supabase):

1. Gmail: activar la verificación en 2 pasos y crear una contraseña de aplicación en https://myaccount.google.com/apppasswords.
2. Authentication → Emails → SMTP Settings: activar SMTP propio. Host `smtp.gmail.com`, puerto `465`, usuario = la dirección de Gmail, contraseña = la contraseña de aplicación, remitente = la misma dirección, nombre `Game Journal`.
3. Authentication → URL Configuration: Site URL = la URL de producción (sin barra final).
4. Authentication → Emails → Templates → Reset Password. Asunto `Recuperá tu contraseña de Game Journal` y cuerpo:

```html
<p>Hola. Pediste elegir una contraseña nueva para Game Journal.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Elegir contraseña nueva</a></p>
<p>El enlace sirve una sola vez y vence en 1 hora. Si no lo pediste, ignorá este correo: tu contraseña no cambia.</p>
```

El enlace debe usar `token_hash` y pasar por `/auth/confirm`; el `{{ .ConfirmationURL }}` predeterminado no funciona con este flujo.

## Google Sheets

Solo la cuenta administradora puede importar. Requiere un proyecto Google Cloud propio:

1. Habilitar Google Picker API y Google Sheets API.
2. Configurar la pantalla de consentimiento y un cliente OAuth de tipo web. Añadir el origen de desarrollo y el origen HTTPS definitivo. Si el consentimiento está en pruebas, añadir las cuentas permitidas.
3. Crear una API key restringida por origen y a las API necesarias.
4. Completar `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_GOOGLE_API_KEY` y `NEXT_PUBLIC_GOOGLE_APP_ID` (número de proyecto).

La conexión Google es separada de la sesión del diario. Solicita solo `drive.file` y usa el token temporal para la selección e importación; no lo guarda. La planilla continúa funcionando y no se escribe en ella.

Se leen Tablas, 2025, 2026 y <2025, conservando los valores originales y las escalas. Las filas se identifican por pestaña y título normalizado; títulos repetidos requieren revisión y los renombrados pueden aparecer como altas. No se fusionan automáticamente títulos parecidos ni ediciones distintas. Los enlaces se agregan sin borrar los añadidos manualmente. Los conflictos se resuelven por campo antes de aplicar una transacción. Una ausencia en Sheets no borra datos de la app.

## Precios y notificaciones

Cron activo cada 3 horas a las 02, 05, 08, 11, 14, 17, 20 y 23 de Argentina. Supabase usa UTC; la expresión actual produce esos mismos intervalos por la diferencia de tres horas.

Credenciales internas en Vault:

- `game_journal_cron`: invoca el worker.
- `game_journal_setup`: permite únicamente el primer administrador.
- `game_journal_vapid_public` y `game_journal_vapid_private`: generadas y guardadas por el worker. La clave privada nunca llega al navegador.

Consultar `public.refresh_runs`, `cron.job_run_details` y los logs de Edge Functions para diagnosticar fallos. Cada oferta conserva el último precio válido y muestra por separado la consulta más reciente y el último éxito.

El worker procesa lotes de 8, con dos peticiones simultáneas, lease, caché de 5 minutos y reintentos. La primera consulta establece la referencia y no avisa. Las posteriores generan alertas solo ante una oferta nueva o un precio inferior en la misma moneda, sujeto al objetivo opcional. El push es best effort y elimina endpoints vencidos.

Para Android, publicar mediante HTTPS, abrir la aplicación y activar las notificaciones voluntariamente. El manifiesto incluye iconos de 192 y 512 píxeles. No hay edición offline.

## Publicación

La app está publicada en Vercel, conectado a este repositorio: cada merge a `main` se publica solo, después del check **Deploy Supabase**, y cada PR tiene su vista previa. Las variables de `.env.example` se configuran en Vercel. La URL HTTPS debe figurar en el OAuth de Google, en las restricciones de la API key y en `NEXT_PUBLIC_APP_URL`.

La service role key solo hace falta para las copias en Google Drive ([improvements-setup.md](improvements-setup.md)) y nunca lleva el prefijo `NEXT_PUBLIC_`. Supabase provee esa credencial al entorno de las Edge Functions.

Para conservar datos, exportar JSON: CSV y Excel sirven para tablas, y JSON conserva el modelo completo.

## Límites

Un cambio en las páginas de las tiendas puede romper la lectura de precios; un error conserva el precio anterior. No hay conversión de moneda ni cálculo de impuestos.
