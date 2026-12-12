# Gastos Familia

PWA sencilla para repartir gastos familiares entre dos personas (cuenta común, pareja separada). HTML + CSS + JavaScript plano, sin build ni frameworks. Backend en Supabase.

## Archivos

- `index.html`, `styles.css`, `app.js`: interfaz y lógica.
- `lib.js`: cálculo de importes, reparto y saldo (en céntimos).
- `config.js`: URL y clave pública de Supabase.
- `manifest.webmanifest`, `sw.js`, `icons/`: instalación como app y caché offline de los estáticos.
- `supabase/01_schema.sql`: tablas, funciones, RLS y bucket `tickets`.

## 1. Crear la base de datos en Supabase

1. Entra en tu proyecto de Supabase y abre **SQL Editor > New query**.
2. Copia el contenido de `supabase/01_schema.sql`, pégalo y pulsa **Run**.
3. Comprueba en **Table Editor** que existen `households`, `household_members`, `children`, `expenses` y `settlements`, y en **Storage** el bucket `tickets` (privado).

## 2. Autenticación

En **Authentication > Providers > Email** la app usa email y contraseña. Si activas *Confirm email*, cada miembro tendrá que confirmar su correo antes de entrar. Para uso familiar puedes desactivarlo.

## 3. Configuración

`config.js` ya contiene la URL del proyecto y la clave **publishable** (`sb_publishable_...`), que es pública por diseño. Nunca pongas la clave `service_role` en el cliente.

## 4. Servir la app

Necesitas HTTPS (o `localhost`) para que funcionen el service worker y la instalación.

- **Local (prueba):** desde la carpeta del proyecto, `python3 -m http.server 8080` y abre `http://localhost:8080`.
- **GitHub Pages:** sube la carpeta al repositorio `app-gastos-familia` (la raíz del repo debe contener `index.html`). Luego **Settings > Pages > Deploy from a branch > main / (root)**. La app quedará en `https://<tu-usuario>.github.io/app-gastos-familia/`.

En la tablet, ábrela con Chrome y usa **Añadir a pantalla de inicio** (o *Instalar app*).

## 5. Primer uso

1. La primera persona se registra, elige **Crear hogar** y entra en **Ajustes**, donde verá el **código de invitación**.
2. La segunda persona se registra y, en la pantalla de hogar, escribe ese código en **Unirme con código**.
3. Los nombres de los hijos y el nombre del hogar se editan en **Ajustes**.

## Notas de mantenimiento

- Si cambias archivos y quieres forzar la actualización en los dispositivos, sube el nombre de `CACHE` en `sw.js` (p. ej. `gastos-familia-v2`).
- Un gasto reparte según `split_pct` (30, 50 o 70) entre `split_member` y el otro miembro. Las liquidaciones suman al saldo del que paga y restan al que recibe.


> Pasos completos, con el orden de los SQL y la configuración de Supabase, Google y la app: **[PASOS.md](PASOS.md)**.
