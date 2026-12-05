/* Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización. */
/* View: manual de uso, navigable, with a table of contents. Content is static and trusted. */
(function () {
  'use strict';
  var App = window.App, h = App.h;

  var S = [];
  function sec(id, title, html) { S.push({ id: id, title: title, html: html }); }

  sec('intro', 'Qué es Conector ARCA', `
<p>Conector ARCA es una aplicación que se instala en tu computadora y se conecta a los servicios web de ARCA con el certificado digital del contribuyente. Sirve para:</p>
<ul>
<li>Emitir facturas y notas de crédito autorizadas por ARCA (con CAE y código QR), una por una o en lote desde un archivo CSV.</li>
<li>Consultar los comprobantes emitidos, verificar (constatar) un comprobante y consultar datos de un CUIT en el padrón.</li>
<li>Traer los comprobantes recibidos y emitidos de un período desde ARCA y descargarlos en Excel o CSV.</li>
<li>Ver las tablas oficiales de ARCA (tipos de comprobante, condiciones de IVA, monedas, cotizaciones).</li>
</ul>
<p>Trabaja con dos ambientes de ARCA, cada uno con su propio certificado:</p>
<div class="tablewrap"><table><thead><tr><th>Ambiente</th><th>Para qué sirve</th><th>Validez fiscal</th></tr></thead><tbody>
<tr><td>Homologación</td><td class="wrap">Probar y capacitar. Los datos del padrón son ficticios.</td><td>No</td></tr>
<tr><td>Producción</td><td class="wrap">Facturar en serio.</td><td>Sí</td></tr></tbody></table></div>
<h3>Qué comprobantes emite</h3>
<div class="tablewrap"><table><thead><tr><th>Condición del emisor</th><th>Cliente</th><th>Comprobante</th></tr></thead><tbody>
<tr><td class="wrap">Responsable Inscripto</td><td class="wrap">Responsable Inscripto o monotributista</td><td>A (IVA discriminado)</td></tr>
<tr><td class="wrap">Responsable Inscripto</td><td class="wrap">Consumidor final, exento y el resto</td><td>B (IVA contenido en el precio)</td></tr>
<tr><td class="wrap">Monotributo o Exento</td><td class="wrap">Cualquier cliente</td><td>C</td></tr></tbody></table></div>
<p>La app elige la letra sola, según la condición del emisor y la condición frente al IVA del cliente, tomando la lista que publica ARCA. No emite comprobantes M ni E (exportación).</p>
<div class="callout"><b>Aviso de derechos.</b> Creado por Gianfranco Cossutta · Grupo Folcrum. Prohibida su comercialización.</div>
<div class="callout"><b>Herramienta no oficial.</b> Conector ARCA no está desarrollada ni respaldada por ARCA. Usa los servicios web públicos que ARCA ofrece para cualquier sistema de facturación.</div>`);

  sec('requisitos', 'Qué necesitás', `
<div class="tablewrap"><table><thead><tr><th>Requisito</th><th>Detalle</th></tr></thead><tbody>
<tr><td>Computadora</td><td class="wrap">Windows 10 u 11, o macOS reciente.</td></tr>
<tr><td>Node.js</td><td class="wrap">Versión 18 o superior (la versión LTS de <code>nodejs.org</code>). Es el motor que ejecuta la app.</td></tr>
<tr><td>Navegador</td><td class="wrap">Google Chrome o Microsoft Edge. La app se abre en una ventana propia.</td></tr>
<tr><td>Internet</td><td class="wrap">Para comunicarse con ARCA.</td></tr>
<tr><td>Clave fiscal</td><td class="wrap">La de la persona que tramita los certificados. El Administrador de Relaciones de ARCA pide clave fiscal con nivel de seguridad 3.</td></tr>
<tr><td>Para producción</td><td class="wrap">Un punto de venta habilitado para web services (ver la sección "Habilitar la factura electrónica").</td></tr></tbody></table></div>`);

  sec('instalar-windows', 'Instalar en Windows', `
<ol>
<li>Instalá Node.js desde <code>nodejs.org</code> (botón LTS) con las opciones por defecto.</li>
<li>Copiá la carpeta de Conector ARCA a un lugar fijo, por ejemplo <code>Documentos\\Conector ARCA</code>. No la dejes en Descargas.</li>
<li>Entrá a la carpeta y hacé doble clic en <code>install-windows.bat</code>. Instala lo necesario y crea el ícono <b>Conector ARCA</b> en el escritorio y en el menú Inicio.</li>
<li>Si Windows muestra "Windows protegió su PC", tocá "Más información" y después "Ejecutar de todas formas".</li>
<li>Desde ahí, abrí siempre la app con el ícono <b>Conector ARCA</b>.</li>
</ol>
<p>Al cerrar la ventana de la app, el servidor interno se detiene solo al rato.</p>`);

  sec('instalar-mac', 'Instalar en Mac', `
<ol>
<li>Instalá Node.js desde <code>nodejs.org</code> (botón LTS).</li>
<li>Copiá la carpeta de Conector ARCA a un lugar fijo, por ejemplo <code>Documentos/Conector ARCA</code>.</li>
<li>Abrí la app Terminal, escribí <code>cd </code> (con un espacio), arrastrá la carpeta a la ventana de Terminal y apretá Enter.</li>
<li>Ejecutá <code>bash install-mac.command</code>. Crea la app <b>Conector ARCA</b> en tu carpeta Aplicaciones personal y la abre.</li>
<li>Si macOS avisa que no puede verificar al desarrollador: abrí Ajustes del Sistema, Privacidad y seguridad, y tocá "Abrir igualmente".</li>
<li>Desde ahí, abrila desde Launchpad o desde Aplicaciones.</li>
</ol>`);

  sec('primer-ingreso', 'Primer ingreso y usuarios', `
<p>La primera vez que se abre, la app pide crear el <b>usuario administrador</b>. La contraseña tiene que:</p>
<ul><li>tener al menos 12 caracteres,</li><li>incluir letras y números,</li><li>no contener el nombre de usuario.</li></ul>
<p>Después de 5 intentos fallidos el usuario queda bloqueado unos minutos. La sesión se cierra sola tras 30 minutos sin uso.</p>
<p>Desde <b>Usuarios</b>, el administrador puede crear más usuarios con dos roles:</p>
<div class="tablewrap"><table><thead><tr><th>Rol</th><th>Puede</th></tr></thead><tbody>
<tr><td>Administrador</td><td class="wrap">Todo: configurar el emisor y los certificados, cambiar de ambiente, crear y eliminar usuarios, ver el registro de actividad.</td></tr>
<tr><td>Operador</td><td class="wrap">Emitir, consultar y verificar comprobantes. No ve la configuración.</td></tr></tbody></table></div>`);

  sec('emisor', 'Configurar el emisor', `
<p>En <b>Configuración</b>, completá los datos del emisor (quien factura):</p>
<div class="tablewrap"><table><thead><tr><th>Campo</th><th>Detalle</th></tr></thead><tbody>
<tr><td>CUIT</td><td class="wrap">Del emisor. La app verifica el dígito verificador.</td></tr>
<tr><td>Razón social</td><td class="wrap">Tal como figura en ARCA. Sale impresa en los comprobantes.</td></tr>
<tr><td>Condición frente al IVA</td><td class="wrap">IVA Responsable Inscripto (emite A y B), Responsable Monotributo o IVA Sujeto Exento (emiten C).</td></tr>
<tr><td>Domicilio, Ingresos Brutos, inicio de actividades</td><td class="wrap">Opcionales. Si los completás, salen en el comprobante impreso.</td></tr>
<tr><td>Punto de venta de homologación</td><td class="wrap">En pruebas sirve cualquier número, por ejemplo 1.</td></tr>
<tr><td>Punto de venta de producción</td><td class="wrap">El que habilites en ARCA para web services.</td></tr></tbody></table></div>`);

  sec('cert-homo', 'Certificado de homologación (pruebas)', `
<p>El certificado de pruebas se tramita en el servicio <b>WSASS</b> de ARCA. Solo sirve para homologación.</p>
<h3>1. Generar el pedido en la app</h3>
<ol>
<li>En <b>Configuración</b>, tarjeta <b>Homologación</b>, escribí un alias (por ejemplo <code>conectorarcahomo</code>) y el CUIT de la persona que va a entrar al WSASS.</li>
<li>Tocá <b>Generar pedido (CSR)</b>. La app crea la clave privada, que queda guardada en tu equipo, y muestra el pedido. Copialo o descargalo.</li>
</ol>
<h3>2. Habilitar el WSASS (una sola vez)</h3>
<ol>
<li>Ingresá a ARCA con tu clave fiscal personal (de persona humana: el WSASS no se puede delegar).</li>
<li>Entrá a <b>Administrador de Relaciones de Clave Fiscal</b> y adherí el servicio <b>WSASS - Autogestión Certificados Homologación</b>.</li>
<li>Cerrá sesión y volvé a ingresar para verlo en tu lista de servicios.</li>
</ol>
<h3>3. Obtener el certificado</h3>
<ol>
<li>En WSASS, elegí <b>Nuevo Certificado</b>.</li>
<li>En "Nombre simbólico del DN" poné el mismo alias que usaste en la app.</li>
<li>Pegá el pedido (CSR) completo, incluidas las líneas <code>-----BEGIN CERTIFICATE REQUEST-----</code> y <code>-----END CERTIFICATE REQUEST-----</code>.</li>
<li>Tocá <b>Crear DN y Obtener Certificado</b>. ARCA muestra el certificado en formato texto, que empieza con <code>-----BEGIN CERTIFICATE-----</code>. Copialo entero.</li>
</ol>
<h3>4. Autorizar los servicios</h3>
<ol>
<li>En WSASS, elegí <b>Crear autorización a servicio</b>.</li>
<li>Elegí tu alias, completá el CUIT representado (el del emisor) y elegí el servicio <code>wsfe</code>. Confirmá.</li>
<li>Repetí para <code>ws_sr_constancia_inscripcion</code> (consulta de CUIT) y <code>wscdc</code> (verificación de comprobantes).</li>
</ol>
<h3>5. Cargar y probar</h3>
<ol>
<li>En la app, paso 3 de la tarjeta, pegá el certificado y tocá <b>Cargar certificado</b>.</li>
<li>Tocá <b>Probar conexión</b>. Cada servicio autorizado tiene que figurar como <b>Correcto</b>.</li>
</ol>
<div class="callout warn">El pedido y el certificado van siempre juntos: si generás un pedido nuevo, el certificado anterior deja de servir en esta app.</div>`);

  sec('cert-prod', 'Certificado de producción', `
<p>El certificado de producción se tramita con la clave fiscal del contribuyente (o de quien lo representa) en los servicios <b>Administración de Certificados Digitales</b> y <b>Administrador de Relaciones de Clave Fiscal</b>.</p>
<h3>1. Generar el pedido en la app</h3>
<p>En <b>Configuración</b>, tarjeta <b>Producción</b>, elegí un alias (por ejemplo <code>conectorarcaprod</code>) y tocá <b>Generar pedido (CSR)</b>. Descargá el archivo <code>.csr</code>.</p>
<h3>2. Obtener el certificado</h3>
<ol>
<li>Ingresá a ARCA con clave fiscal. Si no ves <b>Administración de Certificados Digitales</b>, adherilo desde el Administrador de Relaciones de Clave Fiscal.</li>
<li>Elegí <b>Agregar alias</b>, escribí el mismo alias y subí el archivo <code>.csr</code>.</li>
<li>Entrá al alias recién creado y descargá el certificado.</li>
</ol>
<h3>3. Asociar el certificado al servicio de factura electrónica</h3>
<ol>
<li>Entrá a <b>Administrador de Relaciones de Clave Fiscal</b> y elegí <b>Nueva relación</b>.</li>
<li>Buscá el servicio: ARCA, WebServices, <b>Facturación Electrónica</b>.</li>
<li>En "Representante" elegí el <b>computador fiscal</b> que corresponde a tu alias y confirmá.</li>
<li>Si vas a usar la consulta de CUIT o la verificación de comprobantes, repetí con los servicios web de constancia de inscripción y de constatación de comprobantes.</li>
</ol>
<h3>4. Cargar y probar</h3>
<p>Cargá el certificado en el paso 3 de la tarjeta Producción y tocá <b>Probar conexión</b>.</p>
<div class="callout">Los nombres exactos de los botones en el sitio de ARCA pueden variar con el tiempo. Si no encontrás alguno, buscá el servicio por su nombre en el buscador del sitio de ARCA.</div>`);

  sec('punto-venta', 'Habilitar la factura electrónica (punto de venta)', `
<p>Para facturar en producción por web services hace falta un punto de venta específico, distinto del que usás para facturas en papel o en "Comprobantes en línea".</p>
<ol>
<li>Ingresá a ARCA con clave fiscal y entrá a <b>Administración de puntos de venta y domicilios</b>.</li>
<li>Elegí la empresa o persona y tocá <b>Agregar</b>.</li>
<li>Elegí un número que no hayas usado antes.</li>
<li>En "Sistema" elegí, según la condición del emisor:
<ul><li>Responsable Inscripto: <b>RECE para aplicativo y web services</b>.</li>
<li>Monotributo: <b>Factura Electrónica - Monotributo - Web Services</b>.</li>
<li>Exento en IVA: <b>Facturación Electrónica - Exento en IVA - WebServices</b>.</li></ul></li>
<li>Elegí el domicilio y confirmá.</li>
<li>En la app, cargá ese número en <b>Punto de venta · producción</b> y guardá.</li>
</ol>
<p>En homologación no hace falta este trámite: se puede usar cualquier número.</p>`);

  sec('produccion', 'Pasar a producción', `
<ol>
<li>Verificá que la tarjeta <b>Producción</b> diga <b>Vigente</b> y que la prueba de conexión dé Correcto.</li>
<li>En <b>Configuración</b>, tarjeta <b>Ambiente activo</b>, tocá <b>Cambiar a Producción</b> y confirmá con tu contraseña.</li>
<li>Desde ese momento la app muestra una franja roja arriba, y cada emisión pide una confirmación adicional.</li>
</ol>
<p>Para volver a pruebas, usá <b>Cambiar a Homologación</b>. No se borra nada.</p>`);

  sec('facturar', 'Emitir un comprobante', `
<ol>
<li>Entrá a <b>Facturar</b> y elegí <b>Factura</b>.</li>
<li>Elegí el tipo de documento del cliente. Con CUIT, el botón <b>Buscar</b> completa el nombre y la condición de IVA desde el padrón.</li>
<li>Elegí la <b>condición frente al IVA</b> del cliente: es obligatoria. Si el emisor es Responsable Inscripto, define si sale A o B (se muestra al lado del tipo de comprobante). La A exige el CUIT del cliente.</li>
<li>Elegí el concepto. Para servicios, completá el período y el vencimiento del pago.</li>
<li>Cargá el detalle. Si el emisor es Responsable Inscripto, el precio va <b>sin IVA</b> y cada renglón lleva su alícuota (21 %, 10,5 %, 27 %, 5 %, 2,5 % o 0 %); la app calcula el neto, el IVA por alícuota y el total. La vista previa se actualiza al costado.</li>
<li>Tocá <b>Emitir</b>. ARCA responde con el número, el CAE y su vencimiento, o con los motivos del rechazo.</li>
<li>Con <b>Imprimir o guardar PDF</b> obtenés el comprobante con su código QR.</li>
</ol>`);

  sec('nota-credito', 'Anular con una nota de crédito', `
<p>Un comprobante autorizado no se puede borrar. Para anularlo se emite una <b>nota de crédito</b> asociada, de la misma letra que la factura:</p>
<ol>
<li>En <b>Facturar</b>, elegí <b>Nota de crédito</b>, o tocá <b>Anular con nota de crédito</b> desde el comprobante en Emitidos.</li>
<li>Elegí la factura que se anula. La app completa el cliente y el importe.</li>
<li>Emití la nota de crédito.</li>
</ol>`);

  sec('masiva', 'Facturación masiva (CSV)', `
<ol>
<li>En <b>Facturación masiva</b>, descargá la plantilla. Se abre con Excel.</li>
<li>Completá una fila por comprobante. Para guardar desde Excel usá "CSV UTF-8".</li>
<li>Cargá el archivo. La app valida cada fila antes de enviar nada a ARCA y explica cada error.</li>
<li>Marcá la confirmación y emití. Las filas con errores se omiten.</li>
<li>Al terminar podés descargar el resultado en CSV, las filas con errores para corregirlas, o imprimir todos los comprobantes.</li>
</ol>
<div class="tablewrap"><table><thead><tr><th>Columna</th><th>Obligatoria</th><th>Valores</th></tr></thead><tbody>
<tr><td><code>tipo_documento</code></td><td>Sí</td><td class="wrap">80 CUIT, 86 CUIL, 96 DNI, 99 consumidor final</td></tr>
<tr><td><code>nro_documento</code></td><td>Sí, salvo con 99</td><td class="wrap">Solo números</td></tr>
<tr><td><code>condicion_iva</code></td><td>Sí</td><td class="wrap">Código de ARCA (1, 4, 5, 6…) o su nombre. Con 99 se completa con 5</td></tr>
<tr><td><code>concepto</code></td><td>Sí</td><td class="wrap">1 productos, 2 servicios, 3 ambos</td></tr>
<tr><td><code>importe</code></td><td>Sí</td><td class="wrap">Importe total con IVA incluido, hasta 2 decimales. Para Responsable Inscripto la app separa el neto y el IVA</td></tr>
<tr><td><code>servicio_desde</code>, <code>servicio_hasta</code>, <code>vencimiento_pago</code></td><td>Conceptos 2 y 3</td><td class="wrap">AAAA-MM-DD o DD/MM/AAAA. Vacías: fecha de hoy</td></tr>
<tr><td><code>tipo_comprobante</code></td><td>No</td><td class="wrap">factura (por defecto), nota de credito o nota de debito. La letra se define sola</td></tr>
<tr><td><code>alicuota_iva</code></td><td>Resp. Inscripto</td><td class="wrap">21, 10,5, 27, 5, 2,5 o 0. Vacía: 21</td></tr>
<tr><td><code>cbte_asociado_nro</code></td><td>En notas</td><td class="wrap">Número de la factura que se corrige</td></tr>
<tr><td><code>nombre</code>, <code>descripcion</code></td><td>No</td><td class="wrap">Se muestran en el comprobante</td></tr></tbody></table></div>
<p>Máximo 200 filas por lote. Si se corta la conexión, la app consulta a ARCA si el comprobante quedó autorizado antes de seguir.</p>`);

  sec('consultas', 'Emitidos, verificación y consultas', `
<div class="tablewrap"><table><thead><tr><th>Pantalla</th><th>Para qué sirve</th></tr></thead><tbody>
<tr><td>Emitidos</td><td class="wrap">Lista los últimos comprobantes que ARCA tiene registrados para el CUIT y punto de venta del ambiente activo. Tocá uno para verlo e imprimirlo.</td></tr>
<tr><td>Verificar</td><td class="wrap">Constata con ARCA que un comprobante existe y que sus datos coinciden. Necesita el servicio <code>wscdc</code> autorizado.</td></tr>
<tr><td>Consultar CUIT</td><td class="wrap">Trae razón social, estado, condición de IVA, actividad y domicilio del padrón. Necesita el servicio <code>ws_sr_constancia_inscripcion</code>. En homologación solo responde con CUIT ficticios de prueba.</td></tr>
<tr><td>Parámetros</td><td class="wrap">Tablas oficiales de ARCA y cotización de monedas.</td></tr>
<tr><td>Registro técnico</td><td class="wrap">Los mensajes intercambiados con ARCA en la sesión, con las credenciales ocultas. Útil para diagnosticar problemas.</td></tr></tbody></table></div>`);

  sec('remito', 'Remito y COT', `
<p>Esta pantalla es una <b>simulación</b>. El Código de Operación de Traslado (COT) lo emiten los organismos provinciales (por ejemplo ARBA o ATM Mendoza), no ARCA, y la app no se conecta a esos servicios. Sirve para mostrar cómo sería el circuito.</p>`);

  sec('seguridad', 'Seguridad y buenas prácticas', `
<ul>
<li>La app solo acepta conexiones desde la misma computadora: no se puede abrir desde otro equipo de la red.</li>
<li>La <b>clave privada</b> se genera y queda en la carpeta <code>data/certs</code>. Nunca se envía a ARCA ni a otro lugar. No la compartas ni la subas a internet.</li>
<li>Las contraseñas se guardan cifradas (scrypt). Nadie, ni el administrador, puede verlas.</li>
<li>Cada ingreso, cambio de configuración y comprobante emitido queda en el <b>registro de actividad</b> (Usuarios).</li>
<li>Pasar a producción exige la contraseña del administrador, y cada emisión en producción pide confirmación.</li>
<li>Protegé la cuenta de la computadora con contraseña: quien tenga acceso a la carpeta de la app tiene acceso a la clave privada.</li>
<li>Si compartís la app con otra persona, pasale una copia <b>sin</b> la carpeta <code>data</code>.</li>
</ul>`);

  sec('respaldo', 'Respaldo', `
<p>Hacé una copia de la carpeta <code>data</code> (sobre todo <code>data/certs</code> y <code>data/settings.json</code>) en un medio protegido, por ejemplo un pendrive guardado o un almacenamiento cifrado. Si perdés la clave privada, hay que tramitar un certificado nuevo.</p>`);

  sec('recuperar', 'Recuperar el acceso', `
<p>Si una persona olvidó su contraseña, un administrador le asigna una nueva desde <b>Usuarios</b>.</p>
<p>Si nadie con rol administrador puede ingresar:</p>
<ol>
<li>Cerrá la app.</li>
<li>En la carpeta <code>data</code>, cambiá el nombre del archivo <code>users.json</code> a <code>users.old.json</code>.</li>
<li>Abrí la app: va a pedir crear un administrador nuevo. Los datos del emisor y los certificados se conservan.</li>
</ol>`);

  sec('problemas', 'Problemas frecuentes', `
<div class="tablewrap"><table><thead><tr><th>Mensaje o síntoma</th><th>Causa probable</th><th>Qué hacer</th></tr></thead><tbody>
<tr><td class="wrap">"ARCA ya emitió un ticket de acceso para este servicio…"</td><td class="wrap">ARCA entrega un ticket por servicio cada 12 horas. Se pidió desde otro lugar o se perdió.</td><td class="wrap">Esperar a que venza (hasta 12 horas) o usar otro certificado.</td></tr>
<tr><td class="wrap">"Certificado no emitido por AC de confianza"</td><td class="wrap">Certificado de un ambiente cargado en el otro.</td><td class="wrap">Cargar en homologación el certificado del WSASS y en producción el de Administración de Certificados Digitales.</td></tr>
<tr><td class="wrap">Error de autorización al probar un servicio</td><td class="wrap">Falta autorizar el certificado para ese servicio.</td><td class="wrap">Crear la autorización (WSASS) o la relación (Administrador de Relaciones).</td></tr>
<tr><td class="wrap">ARCA rechaza la hora del pedido</td><td class="wrap">Fecha u hora de la computadora desfasadas.</td><td class="wrap">Activar la hora automática del sistema.</td></tr>
<tr><td class="wrap">Rechazo 10246</td><td class="wrap">Falta la condición frente al IVA del cliente.</td><td class="wrap">Elegirla y volver a emitir.</td></tr>
<tr><td class="wrap">"El comprobante A requiere el CUIT del cliente"</td><td class="wrap">Cliente responsable inscripto o monotributista cargado sin CUIT.</td><td class="wrap">Cargar su CUIT o revisar su condición frente al IVA.</td></tr>
<tr><td class="wrap">Observación 10217 en un comprobante A</td><td class="wrap">Aviso informativo de ARCA sobre el crédito fiscal.</td><td class="wrap">Ninguna: el comprobante queda autorizado.</td></tr>
<tr><td class="wrap">Error sobre el punto de venta en producción</td><td class="wrap">Punto de venta no habilitado para web services.</td><td class="wrap">Ver "Habilitar la factura electrónica".</td></tr>
<tr><td class="wrap">El CUIT no figura en el padrón</td><td class="wrap">En homologación el padrón solo tiene contribuyentes ficticios.</td><td class="wrap">Usar los CUIT de prueba que muestra la pantalla.</td></tr>
<tr><td class="wrap">"No se pudo comunicar con el servidor local"</td><td class="wrap">El servidor interno se detuvo.</td><td class="wrap">Cerrar la ventana y abrir la app de nuevo desde el ícono.</td></tr>
<tr><td class="wrap">El ícono no abre nada</td><td class="wrap">Node.js no está instalado.</td><td class="wrap">Instalar Node.js LTS y volver a ejecutar el instalador.</td></tr></tbody></table></div>`);

  sec('actualizar', 'Actualizar la app', `
<ol>
<li>Cerrá la app.</li>
<li>Reemplazá los archivos de la carpeta por los de la versión nueva, <b>sin tocar la carpeta <code>data</code></b>.</li>
<li>Ejecutá de nuevo el instalador de tu sistema.</li>
</ol>`);

  sec('comprobantes-arca', 'Traer comprobantes recibidos y emitidos', `
<p>La sección <b>Comprobantes ARCA</b> (menú Consultas) trae los comprobantes del período que elijas, sin cargarlos a mano. Hay dos caminos, que se pueden combinar:</p>
<div class="tablewrap"><table><thead><tr><th>Camino</th><th>Qué trae</th><th>Qué necesita</th></tr></thead><tbody>
<tr><td class="wrap">Emitidos por web service</td><td class="wrap">Comprobantes emitidos por web service en todos los puntos de venta habilitados, del ambiente actual.</td><td class="wrap">El certificado ya cargado. No pide clave fiscal.</td></tr>
<tr><td class="wrap">Mis Comprobantes</td><td class="wrap">Recibidos y emitidos tal como figuran en el servicio Mis Comprobantes de ARCA, incluidos los hechos en "Comprobantes en línea".</td><td class="wrap">CUIT y clave fiscal, y el servicio Mis Comprobantes adherido a la clave fiscal.</td></tr>
</tbody></table></div>
<h3>Cómo se usa</h3>
<ol>
<li>Una sola vez, en <b>Configuración</b> > <b>Acceso a ARCA para Comprobantes</b>, cargá el CUIT con el que se ingresa a ARCA, la clave fiscal y, si corresponde, el CUIT a consultar.</li>
<li>En <b>Comprobantes ARCA</b>, elegí el período (o tocá Este mes, Mes anterior o Últimos 3 meses) y tocá <b>Traer recibidos</b>, <b>Traer emitidos</b> o <b>Traer recibidos y emitidos</b>. Debajo de los botones se ve qué está haciendo la app y cuánto falta.</li>
<li>Para sumar los emitidos por web service del ambiente actual, tocá <b>Emitidos por web service</b>.</li>
<li>Revisá el listado en las pestañas Recibidos y Emitidos, con los totales de neto gravado, IVA y total (las notas de crédito restan).</li>
<li>Descargá <b>Excel recibidos</b>, <b>Excel emitidos</b>, <b>CSV recibidos</b> o <b>CSV emitidos</b>, con las mismas columnas que entrega Mis Comprobantes de ARCA.</li>
</ol>
<h3>Cómo funciona</h3>
<p>La app se conecta con ARCA en segundo plano con el CUIT y la clave fiscal, descarga el listado de Mis Comprobantes mes por mes y lo muestra en la tabla. No hace falta abrir el portal.</p>
<div class="callout"><b>Clave fiscal.</b> Queda guardada cifrada en la carpeta data de esta computadora, no se muestra nunca en pantalla y no queda en el registro de actividad. Se puede cambiar o borrar desde Configuración.</div>
<h3>Si no funciona</h3>
<ul>
<li>"No se encontró el servicio Mis Comprobantes": adherilo en ARCA desde Administrador de Relaciones de Clave Fiscal, Adherir servicio, ARCA, Mis Comprobantes.</li>
<li>"No se encontró Microsoft Edge ni Google Chrome": la app necesita uno de los dos instalado en la computadora.</li>
<li>"ARCA no habilitó la descarga en este momento": esperá unos minutos y volvé a intentar.</li>
<li>Si la descarga se detiene, queda un registro en la carpeta data/logs para soporte.</li>
</ul>`);

  App.register('manual', {
    title: 'Manual de uso', nav: 'Manual de uso', icon: 'book', group: 'ayuda',
    sub: 'Instalación, certificados de ARCA, configuración y uso diario',
    render: function (page) {
      var toc = h('ol'), sel = h('select', { 'aria-label': 'Ir a la sección' });
      var doc = h('div', { class: 'doc' });
      S.forEach(function (s, i) {
        toc.appendChild(h('li', null, h('a', { href: '#/manual', 'data-s': s.id, onclick: function (e) { e.preventDefault(); jump(s.id); } }, (i + 1) + '. ' + s.title)));
        sel.appendChild(h('option', { value: s.id }, (i + 1) + '. ' + s.title));
        doc.appendChild(h('section', { class: 'card', id: 'm-' + s.id }, h('h2', null, (i + 1) + '. ' + s.title), h('div', { class: 'stack', html: s.html })));
      });
      sel.addEventListener('change', function () { jump(sel.value); });
      function jump(id) { var el = document.getElementById('m-' + id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); mark(id); }
      function mark(id) { toc.querySelectorAll('a').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-s') === id); }); sel.value = id; }
      var nav = h('nav', { class: 'card toc no-print', 'aria-label': 'Contenido del manual' }, h('b', null, 'Contenido'), toc, sel,
        h('button', { class: 'btn sm', type: 'button', onclick: function () { window.print(); } }, App.ic('print'), 'Imprimir el manual'));
      page.appendChild(h('div', { class: 's12 manual print-me' }, nav, doc));
      var io = new IntersectionObserver(function (entries) { entries.forEach(function (en) { if (en.isIntersecting) mark(en.target.id.slice(2)); }); }, { rootMargin: '-140px 0px -60% 0px' });
      doc.querySelectorAll('section').forEach(function (s) { io.observe(s); });
      var target = App.load('manualTarget', null);
      if (target) { App.save('manualTarget', null); setTimeout(function () { jump(target); }, 50); } else mark(S[0].id);
    }
  });
})();
