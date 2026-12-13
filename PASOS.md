# Pasos para poner en marcha Gastos Familia

Todo lo que sigue se hace una sola vez, salvo que se indique lo contrario.

## 1. Ejecutar los SQL en Supabase (en este orden)

Abre Supabase, entra en tu proyecto, pulsa **SQL Editor** (menú izquierdo) y **New query**.
Para cada archivo: abre el archivo en GitHub, copia todo su contenido, pégalo y pulsa **Run**.
Si un archivo ya lo ejecutaste antes, puedes volver a ejecutarlo: no borra datos.

| Orden | Archivo | Estado |
|---|---|---|
| 1 | `supabase/01_schema.sql` | Ejecutado |
| 2 | `supabase/02_fix_permisos.sql` | Ejecutado |
| 3 | `supabase/03_cambios_cuotas_cuenta.sql` | Ejecutado |
| 4 | `supabase/04_seed_deudas_etapa1.sql` | Ejecutado (solo si no lo cargaste ya) |
| 5 | `supabase/05_casa_y_ninos.sql` | Ejecutado |
| 6 | `supabase/06_cuotas_casa.sql` | Ejecutado |
| 7 | `supabase/07_listas.sql` | Ejecutado |
| 8 | `supabase/08_metodos_pago.sql` | **Pendiente** |
| 9 | `supabase/09_supermercado.sql` | **Pendiente** |
| 10 | `supabase/10_extras_para.sql` | **Pendiente** |
| 11 | `supabase/11_listas_habituales.sql` | **Pendiente** |
| 22 | `supabase/22_fecha_pago_y_agenda_semanal.sql` | **Pendiente** (fecha de pago, meses de nómina a nómina y agenda semanal) |
| 12 | `supabase/12_transferencias_coche.sql` | **Pendiente** (confirmar si ya se ejecutó) |
| 13 | `supabase/13_ticket_foto.sql` | **Pendiente** (confirmar si ya se ejecutó) |
| 14 | `supabase/14_categoria_compra.sql` | **Pendiente** (confirmar si ya se ejecutó) |
| 15 | `supabase/15_deudas_historial.sql` | **Pendiente** (diferencias entre vosotros) |
| 16 | `supabase/16_perdon_deudas.sql` | **Pendiente** (perdón de deuda, ejecutar después del 15) |
| 17 a 21 | `supabase/17_...` a `supabase/21_...` | Ajustes de deudas (en orden) |
| 23 | `supabase/23_seguridad_rls.sql` | **Pendiente** (seguridad: cierra la base de datos; ejecutar después del 22; al final debe salir una tabla vacía) |
| 24 | `supabase/24_repartos_y_meses.sql` | **Pendiente** (repartos personalizables y fechas de cada mes; después del 23) |
| 25 | `supabase/25_agenda_pendiente.sql` | **Pendiente** (copiar semana de la agenda con días pendientes de validar) |
| 26 | `supabase/26_mas_hijos.sql` | **Pendiente** (poder añadir más de 3 hijos) |
| 27 | `supabase/27_agenda_semanas_validadas.sql` | **Pendiente** (horarios sin confirmar hasta validar la semana) |
| 28 | `supabase/28_tickets_para_todos.sql` | **Pendiente** (límite diario de lectura de tickets y foto del ticket en pagos de Casa) |

Si sale un error, copia el texto y envíamelo.

## 2. Configurar Supabase (una vez)

1. En Supabase, menú izquierdo: **Authentication**, luego **URL Configuration**.
2. En **Site URL** escribe: `https://diegolscotti84-lgtm.github.io/app-gastos-familia/`
3. En **Redirect URLs** añade esa misma dirección, y pulsa **Save**.
4. **Seguridad (cuando las dos cuentas ya existan):** **Authentication**, luego **Sign In / Providers**: desactiva **Allow new users to sign up** y pulsa **Save**. Así nadie más puede crearse una cuenta. Si un día necesitas otra cuenta, lo vuelves a activar un momento.
5. En **Authentication**, **Attack Protection** (o **Passwords**): activa **Leaked password protection** si tu plan lo permite y usa contraseñas de al menos 10 caracteres.
6. Abre **Advisors**, luego **Security Advisor**, y pulsa **Rerun**: no debe salir ningún aviso rojo.

## 3. Configurar Google Cloud (una vez, y otra vez si cambia el permiso)

Lo usas para el inicio de sesión con Google y para la Agenda.

1. Entra en https://console.cloud.google.com y elige el proyecto de la app.
2. **APIs y servicios**, luego **Biblioteca**: busca **Google Calendar API** y pulsa **Habilitar**.
3. **APIs y servicios**, luego **Pantalla de consentimiento de OAuth**.
4. En **Permisos (scopes)**, deben estar `.../auth/calendar.readonly` y `.../auth/calendar.events` (este último hace falta para el botón "Enviar a Google Calendar" de la agenda semanal). Después, en la app, pulsa **Reconectar** en Agenda > Google Calendar.
5. En **Usuarios de prueba**, añade los dos correos que van a entrar (el tuyo y el de la segunda cuenta).

## 4. Ajustes dentro de la app (en el móvil)

Entra en la app y ve a **Ajustes**:

1. **Tu nombre:** escribe el tuyo, por ejemplo Diego.
2. **Tu aportación mensual a la cuenta común:** tú pones 2.001,17 € y tu pareja 1.399,30 €. Cada uno en su propio móvil.
3. **Lectura de tickets (Gemini):** opcional. Pega tu clave de Gemini y pulsa **Guardar clave**. La clave se queda solo en ese móvil.

## 5. Conectar el calendario (en cada móvil)

1. Abre la pestaña **Agenda**.
2. Pulsa **Conectar calendario** y elige tu cuenta de Google.
3. Acepta el permiso de lectura. Si Google avisa de que la app no está verificada, pulsa **Avanzado** y luego **Continuar**.

## 6. Actualizar la app

Si no ves un cambio reciente, pulsa **↻ Actualizar** arriba en la app. No cierra tu sesión ni borra tus datos.

## 7. Lectura de tickets para todos (sin clave en cada móvil)

La foto del ticket se lee en el servidor de Supabase con una sola clave de Gemini, guardada como secreto. Los móviles no necesitan clave y la clave nunca llega al navegador.

1. Ejecuta `supabase/28_tickets_para_todos.sql` en el SQL Editor.
2. En Supabase, menú izquierdo: **Edge Functions**, luego **Deploy a new function**, luego **Via Editor**.
3. Nombre de la función: `leer-ticket` (exactamente así). Borra el código de ejemplo, pega todo el contenido de `supabase/functions/leer-ticket/index.ts` y pulsa **Deploy function**. Deja activado **Verify JWT** (así solo la usan usuarios con sesión).
4. En **Edge Functions**, luego **Secrets**, añade `GEMINI_API_KEY` con tu clave de Gemini (la de https://aistudio.google.com/apikey) y pulsa **Save**.
5. Opcional: añade `TICKETS_POR_DIA` (por defecto 40 lecturas cada 24 horas por hogar) o `GEMINI_MODEL` para fijar un modelo.

Si en un móvil hay una clave propia guardada en Ajustes, ese móvil sigue usando la suya.
