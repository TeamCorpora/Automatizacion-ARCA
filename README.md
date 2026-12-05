# Arca Automatización (Conector ARCA)

> **Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización.**
>
> Herramienta **no oficial**: no está desarrollada ni respaldada por ARCA.

Aplicación local para Windows y Mac que se conecta con los servicios de **ARCA** (ex AFIP) para emitir comprobantes electrónicos, traer los comprobantes **recibidos y emitidos** de un período y consultar datos del padrón, sin cargar nada a mano en el portal. Se usa también como herramienta de capacitación.

**Versión actual:** 2.1.0

---

## Índice

1. [Qué hace](#1-qué-hace)
2. [Requisitos](#2-requisitos)
3. [Descarga e instalación](#3-descarga-e-instalación)
4. [Primer uso](#4-primer-uso)
5. [Uso diario](#5-uso-diario)
6. [Comprobantes recibidos y emitidos](#6-comprobantes-recibidos-y-emitidos)
7. [Facturación masiva por CSV](#7-facturación-masiva-por-csv)
8. [Seguridad y datos](#8-seguridad-y-datos)
9. [Estructura del proyecto](#9-estructura-del-proyecto)
10. [Desarrollo y variables de entorno](#10-desarrollo-y-variables-de-entorno)
11. [API local](#11-api-local)
12. [Problemas frecuentes](#12-problemas-frecuentes)
13. [Aviso de derechos](#13-aviso-de-derechos)

---

## 1. Qué hace

| Función | Detalle |
|---|---|
| **Facturar** | Facturas, notas de débito y notas de crédito con CAE y código QR, listas para imprimir o guardar en PDF. |
| **Letra automática** | Responsable Inscripto emite **A** (a responsables inscriptos y monotributistas) y **B** (al resto); Monotributo y Exento emiten **C**. |
| **Facturación masiva** | Emisión en lote desde un archivo CSV, con validación previa fila por fila. |
| **Comprobantes ARCA** | Trae los **recibidos**, los **emitidos** o ambos desde Mis Comprobantes y los descarga en **Excel** o **CSV** con las mismas columnas que entrega ARCA. |
| **Emitidos por web service** | Lista los comprobantes emitidos por web service en todos los puntos de venta habilitados. |
| **Verificar** | Constata un comprobante con el servicio `wscdc` de ARCA. |
| **Consultar CUIT** | Datos del padrón con el servicio `ws_sr_constancia_inscripcion`. |
| **Parámetros** | Tablas oficiales de ARCA: tipos de comprobante, condiciones de IVA, monedas y cotizaciones. |
| **Usuarios** | Ingreso con usuario y contraseña, roles de administrador y usuario, y registro de actividad. |
| **Dos ambientes** | **Homologación** (pruebas, sin validez fiscal) y **Producción** (validez fiscal), cada uno con su certificado. |
| **Manual integrado** | Manual de uso dentro de la app, con el paso a paso para obtener y cargar los certificados. |

No emite comprobantes M ni E (exportación).

---

## 2. Requisitos

| Requisito | Detalle |
|---|---|
| Sistema | Windows 10 u 11, o macOS 11 o superior |
| Node.js | Versión 18 o superior (versión **LTS** desde https://nodejs.org) |
| Navegador | Google Chrome o Microsoft Edge |
| Internet | Para comunicarse con ARCA |
| Clave fiscal | Nivel 3, de la persona que tramita los certificados |
| Producción | Punto de venta habilitado para web services |
| Comprobantes recibidos | Servicio **Mis Comprobantes** adherido a la clave fiscal |

---

## 3. Descarga e instalación

### Descarga

En esta página de GitHub: botón verde **Code** > **Download ZIP**. Descomprimir el archivo y dejar la carpeta en un lugar fijo, por ejemplo `Documentos\Arca Automatizacion` (no en Descargas).

### Windows

1. Instalar Node.js LTS con las opciones por defecto.
2. Doble clic en **`install-windows.bat`**. Si aparece "Windows protegió su PC": **Más información** > **Ejecutar de todas formas**.
3. El instalador descarga los componentes, crea el ícono **Conector ARCA** en el escritorio y en el menú Inicio, y abre la app.

### Mac

1. Instalar Node.js LTS.
2. Abrir **Terminal**, escribir `cd ` (con un espacio), arrastrar la carpeta a la ventana y apretar Enter.
3. Ejecutar:

   ```bash
   bash install-mac.command
   ```

4. La app queda en `~/Applications/Conector ARCA.app`. Si macOS bloquea la apertura: **Ajustes del Sistema** > **Privacidad y seguridad** > **Abrir igualmente**.

### Ejecución manual

```bash
npm install --omit=dev
node server.js
```

Después abrir http://localhost:3010 en Chrome o Edge. Se detiene con `Ctrl+C`.

### Guía para asistentes de IA

El archivo **[AI_SETUP_GUIDE.md](AI_SETUP_GUIDE.md)** tiene la guía completa de instalación y configuración pensada para pasársela a un asistente de IA (Claude, ChatGPT, Gemini u otro), que guía a la persona paso a paso.

---

## 4. Primer uso

1. **Crear el usuario administrador.** La contraseña necesita al menos 12 caracteres, con letras y números, y no puede incluir el nombre de usuario.
2. **Configuración > Datos del emisor.** CUIT, razón social, condición frente al IVA y puntos de venta de cada ambiente.
3. **Configuración > Acceso a ARCA para Comprobantes.** CUIT de ingreso, clave fiscal y, si corresponde, el CUIT a consultar. Se carga una sola vez y queda cifrado.
4. **Certificado de homologación.** La app genera la clave privada y el pedido (CSR); el certificado se tramita en el servicio **WSASS** de ARCA y se carga en la app.
5. **Certificado de producción.** Mismo proceso desde **Administración de Certificados Digitales** de ARCA, y autorización del certificado a los servicios en el **Administrador de Relaciones de Clave Fiscal**.
6. **Probar conexión** desde Configuración.

El detalle de cada paso en ARCA está en el manual de la app y en [AI_SETUP_GUIDE.md](AI_SETUP_GUIDE.md).

---

## 5. Uso diario

| Menú | Para qué |
|---|---|
| Inicio | Estado del emisor, de los certificados y de los servicios de ARCA |
| Facturar | Emitir un comprobante con vista previa en vivo |
| Emitidos | Últimos comprobantes autorizados, con reimpresión y anulación por nota de crédito |
| Verificar | Constatar un comprobante con ARCA |
| Facturación masiva | Emitir en lote desde un CSV |
| Consultar CUIT | Datos del padrón |
| Parámetros | Tablas oficiales de ARCA |
| Comprobantes ARCA | Recibidos y emitidos de un período, con descarga en Excel y CSV |
| Configuración | Emisor, ambiente, certificados y acceso a ARCA (solo administradores) |
| Usuarios | Alta, baja, restablecimiento de contraseñas y registro de actividad (solo administradores) |
| Manual de uso | Manual completo dentro de la app |

En producción, cada emisión pide una confirmación explícita, porque el comprobante tiene validez fiscal.

---

## 6. Comprobantes recibidos y emitidos

Menú **Consultas** > **Comprobantes ARCA**.

1. Elegir el período en **Desde** y **Hasta** (dd/mm/aaaa), o con **Este mes**, **Mes anterior** o **Últimos 3 meses**.
2. Tocar **Traer recibidos**, **Traer emitidos** o **Traer recibidos y emitidos**. Una línea de progreso muestra la acción en curso; la descarga se hace mes por mes.
3. Opcional: **Emitidos por web service** suma los emitidos del ambiente actual usando el certificado, sin clave fiscal.
4. Revisar el listado en las pestañas **Recibidos** y **Emitidos**, con buscador y totales de neto gravado, IVA y total (las notas de crédito restan).
5. Descargar con **Excel recibidos**, **Excel emitidos**, **CSV recibidos** o **CSV emitidos**. Los archivos tienen las mismas columnas y el mismo orden que el archivo de Mis Comprobantes de ARCA. El CSV usa separador `;` y decimales con coma.

**Funcionamiento técnico**

- La conexión con ARCA corre en segundo plano con `playwright-core` y el Edge o Chrome instalado en la computadora. No se abre ninguna ventana.
- Mis Comprobantes tiene información hasta el día de ayer; si el período termina hoy, la app lo corta en ayer.
- Los comprobantes hechos en "Comprobantes en línea" aparecen en Mis Comprobantes, pero no en **Emitidos por web service**.
- Si algo falla, quedan una captura y una copia de la página (sin la clave) en `data/logs/`.

---

## 7. Facturación masiva por CSV

Menú **Facturación** > **Facturación masiva**. La pantalla tiene un botón para **descargar la plantilla** con los títulos y ejemplos, y otra plantilla con errores para practicar.

Columnas reconocidas:

| Columna | Detalle |
|---|---|
| `tipo_comprobante` | Opcional; si no se indica, la app define la letra |
| `tipo_documento`, `nro_documento` | CUIT, CUIL, DNI o consumidor final |
| `nombre` | Nombre o razón social del cliente |
| `condicion_iva` | Condición frente al IVA del receptor |
| `concepto` | Productos, servicios o ambos |
| `descripcion`, `importe`, `alicuota_iva` | Detalle e importe; la alícuota aplica a Responsable Inscripto |
| `servicio_desde`, `servicio_hasta`, `vencimiento_pago` | Obligatorias para servicios |
| `cbte_asociado_tipo`, `cbte_asociado_pto_vta`, `cbte_asociado_nro` | Para notas de crédito y débito |

La app valida todo el archivo antes de emitir y muestra los errores por fila.

---

## 8. Seguridad y datos

- El servidor escucha **solo en `127.0.0.1:3010`** y rechaza conexiones desde otros equipos.
- Toda operación requiere sesión iniciada. Las acciones que modifican datos usan protección **CSRF**.
- Las contraseñas de la app se guardan cifradas con **scrypt**. Tras 5 intentos fallidos el usuario se bloquea 5 minutos, y la sesión se cierra tras 30 minutos sin actividad.
- La clave fiscal de ARCA se guarda cifrada con **AES-256-GCM**, se descifra solo dentro del servidor local y no se envía nunca a la interfaz ni queda en el registro de actividad.
- Las claves privadas de los certificados no salen de la carpeta `data/`.

Todo lo privado queda en la carpeta **`data/`**, que **no se sube nunca** al repositorio (está en `.gitignore`):

| Archivo o carpeta | Contenido |
|---|---|
| `data/settings.json` | Datos del emisor y ambiente activo |
| `data/users.json` | Usuarios y contraseñas cifradas |
| `data/certs/` | Clave privada, pedido y certificado de cada ambiente |
| `data/ta/` | Tickets de acceso de ARCA (12 horas) |
| `data/arca-credentials.json` | CUIT y clave fiscal de ARCA, cifrados |
| `data/.secret.key` | Clave interna de cifrado |
| `data/audit.log` | Registro de actividad |
| `data/logs/` | Capturas de diagnóstico |

---

## 9. Estructura del proyecto

```
Automatizacion-ARCA/
├── server.js               Servidor local: WSAA, WSFEv1, WSCDC, padrón, rutas de la API
├── lib/
│   ├── auth.js             Usuarios, sesiones y registro de actividad
│   ├── store.js            Configuración, certificados y tickets por ambiente
│   ├── secrets.js          Cifrado del acceso a ARCA
│   ├── miscomprobantes.js  Descarga y lectura de Mis Comprobantes
│   ├── xlsx.js             Generación de archivos Excel
│   ├── zip.js              Lectura y escritura de ZIP
│   └── notice.js           Aviso de derechos y su verificación
├── public/                 Interfaz (HTML, CSS y JavaScript sin dependencias)
├── assets/                 Íconos de la app
├── install-windows.bat     Instalador para Windows
├── install-mac.command     Instalador para Mac
├── launcher.vbs            Lanzador del ícono en Windows
├── AI_SETUP_GUIDE.md       Guía de instalación para asistentes de IA
└── package.json
```

Dependencias: `node-forge` (certificados y firma), `qrcode-generator` (QR del comprobante) y `playwright-core` (conexión con Mis Comprobantes).

---

## 10. Desarrollo y variables de entorno

```bash
npm install
node server.js
```

| Variable | Uso | Valor por defecto |
|---|---|---|
| `CONECTOR_ARCA_PORT` | Puerto del servidor local | `3010` |
| `CONECTOR_ARCA_DATA` | Carpeta de datos | `./data` |
| `CONECTOR_ARCA_BROWSER` | Ruta de un navegador Chromium para Mis Comprobantes | Edge o Chrome instalado |
| `CONECTOR_ARCA_DEBUG_BROWSER` | `1` muestra la ventana del navegador durante la descarga (diagnóstico) | Desactivado |
| `CONECTOR_ARCA_AUTOCLOSE` | `1` cierra el servidor cuando se cierra la ventana de la app | Lo activa el lanzador |

Para probar sin tocar datos reales, usar una carpeta de datos aparte:

```bash
CONECTOR_ARCA_DATA=/tmp/arca-prueba CONECTOR_ARCA_PORT=3099 node server.js
```

---

## 11. API local

Todas las rutas requieren sesión, salvo las de ingreso. Las rutas `POST` requieren el encabezado `X-CSRF-Token`.

| Ruta | Uso |
|---|---|
| `POST /api/auth/setup`, `/login`, `/logout`, `/password` | Primer usuario, ingreso, salida y cambio de contraseña |
| `GET /api/status` | Estado del emisor, certificados y tickets |
| `GET/POST /api/settings`, `/api/settings/emisor`, `/api/settings/env` | Configuración y ambiente |
| `GET/POST /api/settings/arca` | Acceso a ARCA para Comprobantes (nunca devuelve la clave) |
| `POST /api/certs/csr`, `/api/certs/crt`, `/api/certs/test` | Pedido de certificado, carga y prueba de conexión |
| `POST /api/factura` | Emitir un comprobante |
| `POST /api/lote/validar`, `/api/lote/fila` | Facturación masiva |
| `GET /api/emitidos`, `/api/comprobante` | Comprobantes emitidos |
| `POST /api/verificar` | Constatación de comprobantes |
| `GET /api/padron` | Consulta de CUIT |
| `GET /api/params`, `/api/cotizacion`, `/api/fe-dummy` | Parámetros, cotización y estado de ARCA |
| `POST /api/comprobantes/portal` | Traer recibidos y/o emitidos de Mis Comprobantes |
| `POST /api/comprobantes/webservice` | Traer emitidos por web service |
| `GET /api/comprobantes`, `/api/comprobantes/job` | Resultados y progreso de la descarga |
| `GET /api/comprobantes/export?kind=recibidos\|emitidos&format=xlsx\|csv` | Descarga en formato ARCA |
| `GET/POST /api/users`, `/api/users/reset`, `/api/users/delete`, `GET /api/audit` | Usuarios y actividad |

---

## 12. Problemas frecuentes

| Mensaje | Solución |
|---|---|
| "No se pudo comunicar con el servidor local" | Cerrar la ventana y abrir la app desde el ícono |
| "El puerto 3010 ya está en uso" | Cerrar las otras ventanas de la app y volver a abrir |
| "ARCA rechazó la hora del pedido" | Activar fecha y hora automáticas en la computadora |
| "Falta cargar el CUIT y la clave fiscal de ARCA en Configuración" | Completar **Acceso a ARCA para Comprobantes** |
| "No se encontró el servicio Mis Comprobantes" | Adherirlo en ARCA desde el Administrador de Relaciones de Clave Fiscal |
| "ARCA no habilitó la descarga en este momento" | Esperar unos minutos y reintentar |
| "No se encontró Microsoft Edge ni Google Chrome" | Instalar uno de los dos |
| Las fechas se ven como mes/día/año | Cerrar todas las ventanas de la app y abrirla desde el ícono |
| "La aplicación no puede iniciarse: se modificó o eliminó el aviso de derechos" | Restaurar los archivos originales del repositorio |

La lista completa está en [AI_SETUP_GUIDE.md](AI_SETUP_GUIDE.md).

---

## 13. Aviso de derechos

**Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización.**

El aviso figura en la pantalla de Configuración y en el código. La app lo verifica al iniciar y no arranca si fue eliminado o modificado.

Referencias oficiales de ARCA:

- Certificados para homologación y producción: https://www.arca.gob.ar/ws/documentacion/certificados.asp
- Servicio de autenticación (WSAA): https://www.arca.gob.ar/ws/documentacion/wsaa.asp
- Web services de factura electrónica: https://www.arca.gob.ar/ws/documentacion/ws-factura-electronica.asp
