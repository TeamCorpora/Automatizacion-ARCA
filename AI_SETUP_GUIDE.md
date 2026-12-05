# Conector ARCA: guía de instalación y configuración para asistentes de IA

> **Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización.**
>
> **Versión 2.1.0.** La app se distribuye en el archivo **Arca Automatizacion.zip**, que contiene la carpeta **Arca Automatizacion**.
>
> **Para la persona usuaria:** pasale este archivo completo a tu asistente de IA (Claude, ChatGPT, Gemini u otro) y pedile: "Guiame paso a paso para instalar y configurar Conector ARCA siguiendo esta guía". El asistente te va a ir pidiendo que hagas cada paso y le cuentes qué ves.

---

## 1. Instrucciones para el asistente de IA

Sos un asistente que ayuda a una persona sin conocimientos técnicos a instalar y configurar **Conector ARCA** en su computadora. Seguí estas reglas:

1. **Guiá de a un paso por vez.** Explicá qué hacer, esperá a que la persona confirme o describa lo que ve, y recién ahí seguí.
2. **Preguntá primero** qué sistema usa (Windows o Mac), si ya tiene Node.js instalado, y si quiere configurar **homologación** (pruebas), **producción** (facturación real) o ambos. Recomendá empezar siempre por homologación.
3. **Seguridad, sin excepciones:**
   - Nunca pidas la **clave fiscal** de ARCA ni la contraseña de la app. La persona las escribe sola en los sitios correspondientes, incluida la sección **Acceso a ARCA para Comprobantes** de Configuración. Si la pega en el chat, decile que no la vuelva a compartir y que la cambie en ARCA.
   - Nunca pidas que te pegue el contenido de la **clave privada** (`data/certs/*/private.key`). Si la pega por error, decile que no la vuelva a compartir y que genere un pedido nuevo desde la app.
   - El **pedido de certificado (CSR)** y el **certificado (.crt)** son públicos: se pueden ver sin riesgo.
   - No sugieras desactivar el login, abrir puertos, exponer la app a internet ni copiar la carpeta `data` a otro equipo o servicio en la nube.
   - Antes de pasar a **producción**, confirmá que la persona entiende que los comprobantes tienen validez fiscal y no se pueden borrar.
4. **No inventes** nombres de menús de ARCA. Si la persona no encuentra una opción, pedile que te describa lo que ve en pantalla o que use el buscador del sitio de ARCA.
5. Ante un error, pedí el **texto exacto** del mensaje y buscá la causa en la sección 9 de esta guía.
6. Hablá en español rioplatense, claro y sin jerga técnica innecesaria.

---

## 2. Qué es Conector ARCA

- Aplicación local (corre en la computadora de la persona) que se conecta a los **servicios web de ARCA**.
- Emite facturas y notas de crédito con CAE y código QR, una por una o en lote desde un CSV:
  - emisor **Responsable Inscripto**: comprobantes **A** (a responsables inscriptos y monotributistas, IVA discriminado, exige CUIT del cliente) y **B** (al resto, IVA contenido);
  - emisor **Monotributo** o **Exento**: comprobantes **C**.
- La letra se define sola según la condición del emisor y la condición frente al IVA del cliente.
- Consulta comprobantes emitidos, verifica comprobantes (servicio `wscdc`) y consulta CUIT en el padrón (servicio `ws_sr_constancia_inscripcion`).
- Trae los comprobantes **recibidos y emitidos** de un período desde Mis Comprobantes de ARCA y los descarga en Excel o CSV con las mismas columnas que entrega ARCA (sección 13).
- Muestra las fechas en formato día/mes/año (dd/mm/aaaa).
- No emite comprobantes M ni E (exportación).
- Es una herramienta **no oficial**: no está desarrollada ni respaldada por ARCA.
- Trabaja con dos ambientes, cada uno con su propio certificado:

| Ambiente | Uso | Validez fiscal | Dónde se tramita el certificado |
|---|---|---|---|
| Homologación | Pruebas y capacitación | No | Servicio **WSASS** de ARCA |
| Producción | Facturación real | Sí | **Administración de Certificados Digitales** de ARCA |

---

## 3. Requisitos

| Requisito | Detalle |
|---|---|
| Sistema | Windows 10/11 o macOS 11 o superior |
| Node.js | Versión 18 o superior. Descargar la versión **LTS** desde https://nodejs.org |
| Navegador | Google Chrome o Microsoft Edge (también lo usa en segundo plano para traer comprobantes) |
| Internet | Para comunicarse con ARCA |
| Clave fiscal | De la persona que tramita los certificados (el Administrador de Relaciones de ARCA pide nivel 3) |
| Producción | Punto de venta habilitado para web services (sección 7) |
| Comprobantes recibidos | Servicio **Mis Comprobantes** adherido a la clave fiscal (sección 13) |

Para verificar Node.js: en Windows abrir "Símbolo del sistema" (o en Mac la app "Terminal") y escribir `node -v`. Debe mostrar `v18` o superior.

---

## 4. Estructura de la carpeta

```
Arca Automatizacion/
├── install-windows.bat     Instalador para Windows (doble clic)
├── install-mac.command     Instalador para Mac (ejecutar con bash)
├── launcher.vbs            Lo usa el ícono de Windows para abrir la app
├── server.js               Servidor local
├── lib/                    Usuarios, sesiones, certificados, ambientes, descarga de Mis Comprobantes,
│                           cifrado del acceso a ARCA y armado de Excel
├── public/                 Interfaz de la app
├── assets/                 Íconos
├── AI_SETUP_GUIDE.md       Esta guía
└── data/                   SE CREA SOLA. Datos privados: NO compartir
    ├── settings.json       Datos del emisor y ambiente activo
    ├── users.json          Usuarios (contraseñas cifradas con scrypt)
    ├── audit.log           Registro de actividad
    ├── arca-credentials.json  CUIT y clave fiscal de ARCA, cifrados (AES-256-GCM)
    ├── .secret.key         Clave interna de cifrado
    ├── logs/               Capturas de diagnóstico de Mis Comprobantes
    ├── certs/homologacion/ private.key, request.csr, certificate.crt
    ├── certs/produccion/   private.key, request.csr, certificate.crt
    └── ta/                 Tickets de acceso de ARCA (duran 12 horas)
```

La app escucha solo en `http://localhost:3010` y no acepta conexiones desde otros equipos.

---

## 5. Instalación

### Windows

1. Instalar Node.js LTS desde https://nodejs.org con las opciones por defecto.
2. Descomprimir **Arca Automatizacion.zip** y copiar la carpeta **Arca Automatizacion** a un lugar fijo, por ejemplo `Documentos\Arca Automatizacion` (no dejarla en Descargas).
3. Doble clic en `install-windows.bat`. Si aparece "Windows protegió su PC": "Más información" y "Ejecutar de todas formas".
4. El instalador crea el ícono **Conector ARCA** en el escritorio y en el menú Inicio, y abre la app.

### Mac

1. Instalar Node.js LTS desde https://nodejs.org.
2. Descomprimir **Arca Automatizacion.zip** y copiar la carpeta a un lugar fijo, por ejemplo `Documentos/Arca Automatizacion`.
3. Abrir Terminal, escribir `cd ` (con espacio), arrastrar la carpeta a la ventana y apretar Enter.
4. Ejecutar: `bash install-mac.command`
5. Se crea **Conector ARCA** en `~/Applications` y se abre. Si macOS bloquea la apertura: Ajustes del Sistema, Privacidad y seguridad, "Abrir igualmente".

### Ejecución manual (diagnóstico)

En la carpeta de la app: `npm install --omit=dev` y luego `node server.js`. Después abrir `http://localhost:3010` en Chrome o Edge. Cerrar con Ctrl+C.

---

## 6. Primer ingreso y configuración

### 6.1 Crear el usuario administrador

La primera vez la app muestra "Creá el primer usuario". Reglas de contraseña:

- mínimo 12 caracteres;
- con letras y números;
- sin contener el nombre de usuario.

Después de 5 intentos fallidos, el usuario se bloquea 5 minutos. La sesión se cierra tras 30 minutos sin actividad.

### 6.2 Datos del emisor

Menú **Configuración**, tarjeta **Datos del emisor**:

| Campo | Qué poner |
|---|---|
| CUIT del emisor | El CUIT de quien factura |
| Razón social o nombre | Como figura en ARCA |
| Condición frente al IVA | IVA Responsable Inscripto (emite A y B), Responsable Monotributo o IVA Sujeto Exento (emiten C) |
| Domicilio, Ingresos Brutos, inicio de actividades | Opcionales; salen impresos en el comprobante |
| Punto de venta · homologación | Cualquier número, por ejemplo `1` |
| Punto de venta · producción | El habilitado en ARCA para web services (sección 7) |

### 6.3 Acceso a ARCA para Comprobantes

Menú **Configuración**, tarjeta **Acceso a ARCA para Comprobantes**. Se completa una sola vez:

| Campo | Qué poner |
|---|---|
| CUIT con el que se ingresa a ARCA | El CUIT de la clave fiscal |
| CUIT a consultar (opcional) | Si se administra otra empresa o se representa a otra persona; si no, dejar vacío |
| Clave fiscal | La escribe la persona. Queda cifrada en esta computadora y no se muestra nunca |

Tocar **Guardar acceso**. Para cambiar la clave se escribe una nueva; **Borrar acceso** elimina los datos guardados.

### 6.4 Certificado de homologación (pruebas)

**En la app:** Configuración, tarjeta **Homologación (pruebas)**:

1. Alias: solo letras y números, por ejemplo `conectorarcahomo`.
2. "CUIT de quien tramita": el CUIT de la **persona humana** que va a entrar al WSASS.
3. Tocar **Generar pedido (CSR)**. La clave privada queda en `data/certs/homologacion/private.key`. Copiar o descargar el pedido.

**En ARCA (una sola vez):**

1. Ingresar a ARCA con clave fiscal **personal** (el WSASS no se puede delegar a una persona jurídica).
2. Entrar a **Administrador de Relaciones de Clave Fiscal** y adherir el servicio **WSASS - Autogestión Certificados Homologación**.
3. Cerrar sesión y volver a ingresar.

**En el WSASS:**

1. **Nuevo Certificado**: en el nombre simbólico del DN poner el mismo alias; pegar el CSR completo (con las líneas BEGIN y END); tocar **Crear DN y Obtener Certificado**.
2. Copiar el certificado que devuelve (empieza con `-----BEGIN CERTIFICATE-----`).
3. **Crear autorización a servicio**: elegir el alias, poner como CUIT representado el CUIT del emisor y elegir `wsfe`. Repetir para `ws_sr_constancia_inscripcion` y `wscdc`.

**De vuelta en la app:** paso 3 de la tarjeta, pegar el certificado y **Cargar certificado**. Paso 4, **Probar conexión**: cada servicio autorizado debe decir **Correcto**.

### 6.5 Certificado de producción

1. En la app, tarjeta **Producción**: alias (por ejemplo `conectorarcaprod`), CUIT de quien tramita (normalmente el del emisor), **Generar pedido (CSR)** y **Descargar .csr**.
2. En ARCA, con clave fiscal del contribuyente: servicio **Administración de Certificados Digitales** (si no aparece, adherirlo desde el Administrador de Relaciones). **Agregar alias**, mismo alias, subir el `.csr`. Entrar al alias y descargar el certificado.
3. En **Administrador de Relaciones de Clave Fiscal**: **Nueva relación**, buscar ARCA, WebServices, **Facturación Electrónica**; como representante elegir el **computador fiscal** del alias; confirmar. Si se van a usar la consulta de CUIT o la verificación de comprobantes, repetir con esos servicios web.
4. En la app: cargar el certificado en la tarjeta Producción y **Probar conexión**.

---

## 7. Habilitar la factura electrónica (punto de venta de producción)

1. En ARCA, servicio **Administración de puntos de venta y domicilios**.
2. Elegir el contribuyente y **Agregar**.
3. Número: uno no usado antes (distinto del de facturas en papel o de "Comprobantes en línea").
4. Sistema:
   - Responsable Inscripto: **RECE para aplicativo y web services**
   - Monotributo: **Factura Electrónica - Monotributo - Web Services**
   - Exento en IVA: **Facturación Electrónica - Exento en IVA - WebServices**
5. Elegir el domicilio y confirmar.
6. En la app, cargar el número en **Punto de venta · producción** y guardar.

En homologación este trámite no hace falta.

---

## 8. Pasar a producción

1. Verificar que la tarjeta Producción diga **Vigente** y que **Probar conexión** dé Correcto, incluida la fila del punto de venta.
2. Configuración, tarjeta **Ambiente activo**, **Cambiar a Producción** y confirmar con la contraseña del administrador.
3. La app muestra una franja roja y pide confirmación antes de cada emisión.

---

## 9. Problemas frecuentes

| Mensaje o síntoma | Causa probable | Solución |
|---|---|---|
| "ARCA ya emitió un ticket de acceso para este servicio…" | ARCA entrega un ticket por servicio y certificado cada 12 horas; se pidió en otro lugar o se perdió | Esperar hasta 12 horas, o usar otro certificado |
| "Certificado no emitido por AC de confianza" | Certificado de un ambiente cargado en el otro | Homologación: certificado del WSASS. Producción: de Administración de Certificados Digitales |
| "Este certificado no corresponde al último pedido…" | Se generó un CSR nuevo después de tramitar el certificado | Tramitar el certificado con el CSR actual, o volver a generar y tramitar |
| Error de autorización al probar un servicio | Falta la autorización (WSASS) o la relación (producción) | Crearla para ese servicio |
| "ARCA rechazó la hora del pedido" | Reloj de la computadora desfasado | Activar fecha y hora automáticas |
| Rechazo 10246 | Falta la condición frente al IVA del receptor (RG 5616) | Elegirla y reemitir |
| "El comprobante A requiere el CUIT del cliente" | El cliente es Responsable Inscripto o monotributista y se cargó con DNI o como consumidor final | Cargar su CUIT, o revisar su condición frente al IVA |
| Observación 10217 en un comprobante A | Aviso informativo de ARCA sobre el cómputo del crédito fiscal | No impide la emisión: el comprobante queda autorizado |
| Error del punto de venta en producción | Punto de venta no habilitado para web services | Sección 7 |
| "El CUIT no figura en el padrón" en homologación | El padrón de pruebas solo tiene contribuyentes ficticios | Usar los CUIT de prueba que muestra la app (por ejemplo 33-69345023-9) |
| "No se pudo comunicar con el servidor local" | El servidor se detuvo | Cerrar la ventana y abrir la app desde el ícono |
| "El puerto 3010 ya está en uso" | Otra instancia abierta | Cerrar las ventanas de Conector ARCA y abrir de nuevo |
| El ícono no abre nada | Node.js no instalado o versión vieja | Instalar Node.js LTS y reejecutar el instalador |

Para diagnosticar, activar **Mostrar detalle técnico** (arriba a la derecha) y revisar **Registro técnico** en el menú Ayuda: ahí están los mensajes XML con las credenciales ocultas.

---

## 10. Recuperar el acceso

- Si una persona olvidó su contraseña, un administrador le asigna una nueva desde **Usuarios**.
- Si ningún administrador puede ingresar:
  1. Cerrar la app.
  2. En la carpeta `data`, renombrar `users.json` a `users.old.json`.
  3. Abrir la app: pide crear un administrador nuevo. Emisor y certificados se conservan.

---

## 11. Respaldo y actualización

- **Respaldo:** copiar `data/certs` y `data/settings.json` a un medio protegido. Sin la clave privada hay que tramitar un certificado nuevo.
- **Actualizar:** cerrar la app, reemplazar los archivos por los de la versión nueva **sin tocar la carpeta `data`** y volver a ejecutar el instalador.
- **Compartir la app con otra persona:** entregar una copia **sin** las carpetas `data`, `node_modules` y `.app-profile`.

---

## 12. Referencias oficiales

- Certificados para homologación y producción: https://www.arca.gob.ar/ws/documentacion/certificados.asp
- Manual del WSASS: https://www.arca.gob.ar/ws/WSASS/html/introduccion.html
- Servicio de autenticación (WSAA): https://www.arca.gob.ar/ws/documentacion/wsaa.asp
- Web services de factura electrónica: https://www.arca.gob.ar/ws/documentacion/ws-factura-electronica.asp

---

## 13. Traer comprobantes recibidos y emitidos

Menú **Consultas**, sección **Comprobantes ARCA**.

### 13.1 Antes de usarla

1. La clave fiscal tiene que tener adherido el servicio **Mis Comprobantes** (Administrador de Relaciones de Clave Fiscal > Adherir servicio > ARCA > Mis Comprobantes).
2. Cargar el acceso en Configuración (sección 6.3).

### 13.2 Uso

1. Elegir el período en **Desde** y **Hasta** (dd/mm/aaaa) o con **Este mes**, **Mes anterior** o **Últimos 3 meses**. Mis Comprobantes tiene información **hasta el día de ayer**: si el período termina hoy, la app lo corta en ayer.
2. Tocar **Traer recibidos**, **Traer emitidos** o **Traer recibidos y emitidos**. Debajo de los botones se ve una sola línea con la acción en curso y una barra de avance (la app descarga mes por mes).
3. Opcional: **Emitidos por web service** suma los emitidos del ambiente actual con el certificado, sin clave fiscal (no incluye los hechos en "Comprobantes en línea").
4. Revisar el listado en las pestañas **Recibidos** y **Emitidos**: buscador y totales de neto gravado, IVA y total (las notas de crédito restan).
5. Descargar con **Excel recibidos**, **Excel emitidos**, **CSV recibidos** o **CSV emitidos**. Los archivos tienen las mismas columnas y el mismo orden que el archivo de Mis Comprobantes de ARCA. El CSV usa separador `;` y decimales con coma.

### 13.3 Funcionamiento técnico

- La conexión con ARCA corre en segundo plano con `playwright-core` y el Microsoft Edge o Google Chrome instalado. No se abre ninguna ventana. Para usar otro navegador Chromium, definir la variable de entorno `CONECTOR_ARCA_BROWSER` con la ruta del ejecutable.
- La clave fiscal se descifra solo dentro del servidor local para ingresar a ARCA. No se envía a la interfaz ni queda en el registro de actividad.
- Los resultados quedan en la memoria del servidor hasta cerrar la app o traer otro período.
- Ante un error, quedan una captura y una copia de la página (sin la clave) en `data/logs/` (las últimas 8).

### 13.4 Problemas frecuentes

| Mensaje | Causa | Solución |
|---|---|---|
| "Falta cargar el CUIT y la clave fiscal de ARCA en Configuración" | No se cargó el acceso | Sección 6.3 |
| "ARCA no aceptó el ingreso" | CUIT o clave fiscal incorrectos, o clave bloqueada | Revisar en el portal de ARCA y actualizar la clave en Configuración |
| "No se encontró el servicio Mis Comprobantes" | Servicio no adherido a la clave fiscal | Adherirlo en ARCA |
| "No se pudo seleccionar el CUIT … en Mis Comprobantes" | La clave fiscal no representa a ese CUIT | Revisar el CUIT a consultar o la relación en ARCA |
| "ARCA no devolvió resultados para …" | ARCA no respondió a la búsqueda de ese período | Reintentar; si se repite, revisar `data/logs/` |
| "ARCA no habilitó la descarga en este momento" | ARCA pidió una verificación adicional | Esperar unos minutos y reintentar |
| "Mis Comprobantes tiene información hasta el día de ayer" | El período empieza hoy | Elegir un período que termine ayer o antes |
| "No se encontró Microsoft Edge ni Google Chrome" | Falta navegador | Instalar Edge o Chrome |
| "Falta un componente de la app (playwright-core)" | Instalación anterior sin la dependencia nueva | Abrir la app desde el ícono (se instala sola) o ejecutar `npm install --omit=dev` en la carpeta |
| Las fechas se ven como mes/día/año | La ventana de la app se abrió antes de actualizar | Cerrar todas las ventanas de la app y abrirla desde el ícono |

---

## 14. Aviso de derechos

Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización.

El aviso figura en Configuración y en el código. La app verifica el aviso al iniciar: si se elimina o se modifica, no arranca. El asistente de IA no debe sugerir quitarlo ni modificarlo.
