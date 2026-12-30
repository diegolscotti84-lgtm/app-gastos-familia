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
| 29 | `supabase/29_formas_de_pago.sql` | **Pendiente** (formas de pago y tarjetas configurables en Ajustes) |
| 30 | `supabase/30_lineas_agenda.sql` | **Pendiente** (elegir cuántas líneas tiene cada hijo y los padres en la agenda) |
| 31 | `supabase/31_reparto_a_determinar.sql` | **Pendiente** (reparto "A determinar" en gastos y salidas) |
| 32 | `supabase/32_saldo_inicial.sql` | **Pendiente** (saldo inicial de cada mes en Balance) |
| 33 | `supabase/33_gasto_para_quien.sql` | **Pendiente** (para quién es cada gasto extra: Casa y/o hijos) |
| 34 | `supabase/34_invitacion_por_enlace.sql` | **Pendiente** (invitar a la pareja con un enlace que caduca y sirve una vez) |
| 35 | `supabase/35_nombre_pareja.sql` | **Pendiente** (cambiar el nombre de la pareja desde Ajustes > Familia) |
| 36 | `supabase/36_gasto_validado.sql` | **Pendiente** (casilla de validado en cada gasto extra) |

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
6. **Importante para que el calendario no se desconecte:** pasa la app de *Prueba* a *En producción* (ver apartado 8). En modo prueba Google retira el permiso cada 7 días.

## 4. Ajustes dentro de la app (en el móvil)

Entra en la app y ve a **Ajustes**:

1. **Tu nombre:** escribe el tuyo, por ejemplo Diego.
2. **Tu aportación mensual a la cuenta común:** tú pones 2.001,17 € y tu pareja 1.399,30 €. Cada uno en su propio móvil.
3. **Lectura de tickets (Gemini):** opcional. Pega tu clave de Gemini y pulsa **Guardar clave**. La clave se queda solo en ese móvil.

## 5. Conectar el calendario (en cada móvil)

1. Abre la pestaña **Agenda**.
2. Pulsa **Mensual** y, debajo del calendario, **Conectar calendario**. Elige tu cuenta de Google.
3. Acepta el permiso de lectura. Si Google avisa de que la app no está verificada, pulsa **Avanzado** y luego **Continuar**.

## 6. Actualizar la app

Si no ves un cambio reciente, pulsa **↻ Actualizar** arriba en la app. No cierra tu sesión ni borra tus datos.

## 7. Lectura de tickets para todos (sin clave en cada móvil)

**Cómo funciona.** La foto del ticket se envía a una función de Supabase llamada `leer-ticket`, que la lee con Gemini usando **tu** clave, guardada como secreto en el servidor. Todos los usuarios del hogar (Florencia incluida) usan tu cuenta de Gemini sin tener que hacer nada: no ven la clave ni tienen que pegarla en su móvil. Solo pueden usarla personas con sesión en la app que sean del hogar, y como mucho 40 tickets cada 24 horas por hogar (para que nadie gaste tu cuota). Si un móvil tiene una clave propia guardada en Ajustes, ese móvil sigue usando la suya.

**Coste.** Con el plan gratuito de Gemini no pagas, pero Google puede usar las fotos para mejorar sus productos y hay un límite de peticiones por minuto. Con facturación activada, cada ticket cuesta menos de 1 céntimo. La función de Supabase entra en el plan gratuito (500.000 llamadas al mes).

### Paso 1. Ejecutar el SQL
1. Supabase, menú izquierdo: **SQL Editor**, luego **New query**.
2. Pega todo `supabase/28_tickets_para_todos.sql` y pulsa **Run**. Debe decir "Success".

### Paso 2. Crear la función `leer-ticket`
1. Menú izquierdo: **Edge Functions** (icono de rayo).
2. Arriba a la derecha: **Deploy a new function**, y en el desplegable **Via Editor**.
3. Se abre un editor con un ejemplo (`index.ts`). Abajo, en el campo del nombre de la función, escribe exactamente `leer-ticket`.
4. Borra todo el código de ejemplo. Abre en GitHub `supabase/functions/leer-ticket/index.ts`, pulsa el botón de copiar (Copy raw file) y pégalo en el editor.
5. Pulsa **Deploy function** (abajo a la derecha). Tarda entre 10 y 30 segundos. Al terminar verás la página de la función con su dirección (`https://bxcaajvklzbjohgslbhm.supabase.co/functions/v1/leer-ticket`).

### Paso 3. Guardar tu clave de Gemini como secreto
1. Consigue la clave en https://aistudio.google.com/apikey (botón **Create API key**; si ya la tienes en el móvil, es la misma).
2. En Supabase, menú izquierdo: **Edge Functions**, y dentro, en la columna de la izquierda, **Secrets** (también en **Project Settings**, luego **Edge Functions**). Dirección directa: https://supabase.com/dashboard/project/bxcaajvklzbjohgslbhm/functions/secrets
3. En **Add new secret**: en **Key** escribe `GEMINI_API_KEY` y en **Value** pega tu clave. Pulsa **Save**.
4. Opcional, en el mismo sitio: `TICKETS_POR_DIA` con otro número (por defecto 40) y `GEMINI_MODEL` si quieres fijar un modelo concreto (por ejemplo `gemini-2.5-flash`).
5. Los secretos se aplican al momento: no hace falta volver a desplegar la función.

### Paso 4. Probarla
1. En el móvil, en **Ajustes**, abre **Lectura de tickets**. Si hay una clave guardada, bórrala (deja el campo vacío y pulsa **Guardar clave**) para probar la del servidor. Pulsa **Ver qué modelo usa la app**: debe decir que se usa la del servidor.
2. Ve a **Casa** y pulsa **Subir foto** con un ticket. Debe salir "Ticket leído con el modelo…" y el formulario relleno.
3. Si sale un error:
   - "aún no está activada": la función no se llama `leer-ticket` o no se desplegó.
   - "Falta el secreto GEMINI_API_KEY": revisa el paso 3.
   - Error 401 / "Invalid JWT": en **Edge Functions**, abre `leer-ticket`, pestaña **Details**, desactiva **Verify JWT with legacy secret** (o "Enforce JWT verification") y guarda. Es seguro: la función comprueba ella misma que hay sesión y que eres del hogar.
   - Para ver el detalle: **Edge Functions**, `leer-ticket`, pestaña **Logs**.

### Actualizar la función (versión 153, una vez)
La versión 153 arregla que la lectura se quedara pensando sin terminar y lee solo comercio, fecha, total y tarjeta. Para que el arreglo llegue también a la función del servidor:
1. Supabase, menú izquierdo: **Edge Functions**, abre `leer-ticket` y entra en la pestaña **Code**.
2. Borra todo el código. Abre en GitHub `supabase/functions/leer-ticket/index.ts`, pulsa **Copy raw file** y pégalo.
3. Pulsa **Deploy updates** (abajo a la derecha). Tarda entre 10 y 30 segundos.

## 8. Google Calendar siempre conectado (que no pida permisos cada vez)

**Por qué se desconectaba.** Google da un permiso de solo 1 hora. La app lo guardaba en el móvil y, al caducar, pedía conectar otra vez. Ahora, al conectar, Google da también un permiso largo que se guarda en el servidor (función `google-calendar`) y la app pide sola un permiso nuevo cada hora, sin pantallas.

### Paso 1. Ejecutar el SQL
Supabase, **SQL Editor**, **New query**: pega todo `supabase/42_google_calendar_conexion.sql` y pulsa **Run**. Debe decir "Success".

### Paso 2. Crear la función `google-calendar`
1. Supabase, menú izquierdo: **Edge Functions**, **Deploy a new function**, **Via Editor**.
2. Nombre de la función: exactamente `google-calendar`.
3. Borra el ejemplo y pega todo `supabase/functions/google-calendar/index.ts` (en GitHub, botón Copy raw file). Pulsa **Deploy function**.
4. En la pestaña **Details** de la función, desactiva **Verify JWT with legacy secret** (o "Enforce JWT verification") y guarda, igual que hiciste con `leer-ticket`. Es seguro: la función comprueba ella misma la sesión.

### Paso 3. Guardar los datos de Google como secretos
En **Edge Functions**, **Secrets** (https://supabase.com/dashboard/project/bxcaajvklzbjohgslbhm/functions/secrets) añade:
- `GOOGLE_CLIENT_ID`: el **Client ID** de Google. Lo ves en Supabase, **Authentication**, **Sign In / Providers**, **Google**.
- `GOOGLE_CLIENT_SECRET`: el **Client Secret** del mismo sitio. Si no se puede ver, en Google Cloud ve a **APIs y servicios** (o **Google Auth Platform**), **Clientes** (o **Credenciales**), abre el cliente web de la app, pulsa **Añadir secreto** y copia el nuevo (el antiguo sigue funcionando).

Tienen que ser del mismo cliente que usa Supabase para entrar con Google.

### Paso 4. Pasar la app de Google a producción
1. https://console.cloud.google.com, proyecto de la app, **Google Auth Platform** (antes "Pantalla de consentimiento de OAuth"), **Público** (Audience).
2. En **Estado de publicación** pone *Prueba*: pulsa **Publicar app** y confirma. Debe quedar *En producción*.
3. No hace falta mandar la app a verificar. Al conectar, Google avisará de que la app no está verificada: **Configuración avanzada** y luego **Ir a ... (no seguro)**. Es tu propia app.

Sin este paso funciona, pero Google retira el permiso largo a los 7 días y habría que reconectar una vez por semana.

### Paso 5. Reconectar una última vez (en cada móvil)
**Agenda**, botón **Mensual**, baja hasta el recuadro **Google Calendar** y pulsa **Reconectar** (o **Conectar calendario**), y acepta los permisos. Desde ahí no debería volver a pedirlos. Solo habría que reconectar si quitas el acceso en tu cuenta de Google o cambias la contraseña de Google.

## 9. Tareas (lista de pendientes) en Listas

Para que funcione la lista de **Tareas** (tercer desplegable de **Listas**), ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/43_todo_semanal.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.

## 10. Citas y cumpleaños en la Agenda

Para poder guardar eventos de tipo **Cita** y **Cumpleaños** (los cumpleaños se repiten cada año), ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/44_agenda_citas_cumples.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.

## 11. Categoría Charcutería en la lista de la compra (opcional)

La app (versión 141) ya pasa sola a **Charcutería** el jamón, el jamón cocido y los fiambres que tengas en la lista. Si quieres hacerlo también desde Supabase, ejecuta una vez:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/45_categoria_charcuteria.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.

## 12. Meses concretos en Gastos fijos

Para poder marcar en qué meses se paga cada gasto fijo (desplegable **Meses en que se paga**), ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/46_meses_gastos_fijos.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.

## 13. Tarjeta de crédito que suma a una deuda

Para que los gastos pagados con la tarjeta de crédito (por ejemplo, la ING de Florencia) se sumen a su deuda en vez de restar del balance de la cuenta común, ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/47_tarjeta_credito_deuda.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.

Después, en la app: **Ajustes**, **Formas de pago**, en la tarjeta elige **Suma a la deuda** (la deuda de la tarjeta) y la fecha **desde** la que cuenta, y pulsa **Guardar**.

## 14. Cantidad en la lista de la compra

Para que los botones **- +** al lado de cada producto del supermercado guarden la cantidad (x2, x3… hasta x10), ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/48_cantidad_compra.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.

## 15. Cuentas entre vosotros y cierre de mes

Para poder cerrar el mes en **Balance**, **Cuentas entre vosotros** (el resultado pasa a **Lo que transfiero** del mes siguiente), ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/49_cierre_mes.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.

## 16. Apuntar gastos a nombre de la otra persona

Para poder apuntar un gasto privado (con la tarjeta de la otra persona y 100 % suyo) a su nombre, ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/50_apuntar_gastos_de_la_otra_persona.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.

## 17. Gastos extra personales visibles para los dos

Para que los gastos extra personales (con la tarjeta de una persona y 100 % suyos) los veáis los dos, ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/51_gastos_personales_visibles.sql` y pulsa **Run**. Debe decir "Success".

## 18. Gastos fijos anuales con importe distinto cada mes

Para la frecuencia **Anual** y el importe distinto en cada mes de pago (p. ej. el seguro del hogar en agosto, septiembre y octubre), ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/52_importes_por_mes_y_anual.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.

## 19. Marcar un gasto fijo como "No aplica este mes"

Para poder quitar un gasto fijo solo de un mes, ejecuta una vez el SQL:
Supabase, **SQL Editor**, **New query**: pega todo `supabase/54_no_aplica_este_mes.sql` y pulsa **Run**. Debe decir "Success". No borra datos y se puede ejecutar dos veces.
