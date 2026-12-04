<div align="center">

# Jaragua Gym

### Sistema de gestión para gimnasios de pequeña escala

Control de clientes, cobros, facturación, inventario y cierre de caja en una aplicación web local, ligera y sin dependencias de servicios externos.

<br>

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-3-003B57?style=flat-square&logo=sqlite&logoColor=white)
![Bootstrap](https://img.shields.io/badge/Bootstrap-5.3-7952B3?style=flat-square&logo=bootstrap&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![License](https://img.shields.io/badge/Licencia-MIT-informational?style=flat-square)

<br>

<img src="docs/screenshots/LoginJG.png" alt="Pantalla de acceso de Jaragua Gym" width="90%">

</div>

---

## Tabla de contenido

1. [Contexto y problema](#contexto-y-problema)
2. [Solución](#solución)
3. [Funcionalidades](#funcionalidades)
4. [Reglas de negocio](#reglas-de-negocio)
5. [Arquitectura](#arquitectura)
6. [Modelo de datos](#modelo-de-datos)
7. [Stack tecnológico](#stack-tecnológico)
8. [Seguridad](#seguridad)
9. [Instalación y ejecución](#instalación-y-ejecución)
10. [Configuración](#configuración)
11. [Estructura del proyecto](#estructura-del-proyecto)
12. [Capturas](#capturas)
13. [Hoja de ruta](#hoja-de-ruta)
14. [Licencia](#licencia)

---

## Contexto y problema

Este proyecto nace de una necesidad real: la operación diaria de un gimnasio de la provincia Bahoruco, República Dominicana, que hoy se administra de forma completamente manual.

| Proceso | Situación actual | Consecuencia |
|---|---|---|
| Facturación | Facturas escritas a mano | Errores de monto, duplicados y comprobantes ilegibles o extraviados |
| Registro de clientes | Libretas y apuntes sueltos | Información dispersa, difícil de consultar y de corregir |
| Vencimiento de mensualidades | Se detecta cuando el cliente ya no está al día | Ingresos no cobrados a tiempo y seguimiento reactivo |
| Inventario de productos | Conteo visual | Sin control de existencias ni de ventas por producto |
| Ganancias y gastos | Cuentas calculadas manualmente al final del día | Cuadres inexactos y ausencia de historial confiable |
| Trazabilidad | No existe | No se puede determinar quién registró qué movimiento ni cuándo |

El problema de fondo no es la falta de herramientas sofisticadas, sino la ausencia de una solución adecuada al contexto: costo mínimo, operación local, sin necesidad de conexión permanente y utilizable por personal sin formación técnica.

## Solución

Jaragua Gym centraliza la operación en una aplicación web que se ejecuta en la propia computadora del establecimiento. Los datos permanecen en una base SQLite local, con respaldos automáticos, y el sistema no requiere servicios en la nube ni conexión a internet para funcionar.

Principios de diseño:

- **Operación local.** Sin dependencia de terceros ni costos recurrentes.
- **Simplicidad para el usuario final.** Flujos cortos: registrar cliente, cobrar, imprimir factura, cerrar caja.
- **Integridad de la información.** Transacciones, restricciones en base de datos y borrado lógico en lugar de eliminación.
- **Trazabilidad.** Cada acción sensible queda registrada con usuario y fecha.
- **Mantenibilidad.** Arquitectura por capas, sin proceso de compilación del frontend más allá de la hoja de estilos.

## Funcionalidades

| Módulo | Descripción |
|---|---|
| Clientes | Alta, edición y archivo de clientes. Mensualidades y pases diarios se gestionan en secciones separadas, con búsqueda. |
| Pagos y facturas | Cobro con monto asignado automáticamente según el tipo de cliente, método de pago (efectivo o transferencia) y factura imprimible. |
| Vencimientos | El panel principal lista las mensualidades que vencen hoy o en los próximos cinco días. |
| Productos e inventario | Catálogo con precio y existencias. Cada venta descuenta stock dentro de una transacción. Resumen de unidades vendidas por categoría y día. |
| Caja y gastos | Registro de gastos por método de pago y cierre diario que calcula el efectivo esperado y las transferencias netas. |
| Panel de resumen | Ingresos por mensualidades y pases, ventas de productos, gastos y resultado del mes. |
| Usuarios y roles | Perfiles de administrador y operador con permisos diferenciados. |
| Bitácora | Registro de inicios y cierres de sesión y de acciones sensibles, visible solo para administradores. |
| Respaldos | Copia automática de la base de datos al iniciar y al cerrar el sistema; se conservan las 15 más recientes. |

### Roles

| Capacidad | Administrador | Operador |
|---|:---:|:---:|
| Registrar clientes, pagos, ventas y gastos | Sí | Sí |
| Consultar información | Sí | Sí |
| Editar y archivar clientes y productos | Sí | No |
| Cerrar caja del día | Sí | No |
| Gestionar usuarios | Sí | No |
| Consultar la bitácora | Sí | No |

## Reglas de negocio

- **Mensualidad:** RD$800 por un período de 30 días.
- **Pase diario:** RD$75.
- Si la mensualidad se paga antes de vencer, el nuevo período se suma a la fecha de vencimiento vigente. Si ya venció, se cuentan 30 días desde la fecha del nuevo pago.
- Cada ingreso registra su método de pago: efectivo o transferencia.
- El cierre diario descuenta los gastos en efectivo del efectivo esperado y los gastos por transferencia de las transferencias netas.
- Un día cerrado no admite nuevos pagos, ventas ni gastos para esa fecha.
- Clientes y productos se archivan; nunca se eliminan físicamente, de modo que el historial se conserva.

## Arquitectura

Aplicación monolítica en capas, con renderizado de vistas en el servidor.

```mermaid
flowchart LR
    A[Navegador] -->|HTTP| B[Express]
    B --> C[Middleware<br/>sesión, CSRF, roles]
    C --> D[Controladores]
    D --> E[Servicios<br/>dashboard, bitácora]
    D --> F[(SQLite)]
    E --> F
    D --> G[Vistas EJS]
    G --> A
```

| Capa | Responsabilidad |
|---|---|
| Rutas | Mapean cada URL a su controlador y aplican los requisitos de autenticación y rol. |
| Middleware | Sesión persistente, protección CSRF, control de acceso y variables comunes de las vistas. |
| Controladores | Validan la entrada, orquestan la operación y eligen la vista de respuesta. |
| Servicios | Lógica reutilizable: indicadores del panel y registro de auditoría. |
| Acceso a datos | `better-sqlite3` con consultas parametrizadas y transacciones. |
| Vistas | Plantillas EJS con parciales compartidos. |



## Stack tecnológico

<p>
  <img src="https://skillicons.dev/icons?i=nodejs,express,sqlite,html,css,js,bootstrap,tailwind,vscode&perline=9" alt="Tecnologías utilizadas">
</p>

| Tecnología | Uso en el proyecto |
|---|---|
| Node.js 20+ | Entorno de ejecución |
| Express 4 | Servidor HTTP, enrutamiento y middleware |
| SQLite (`better-sqlite3`) | Persistencia local, transacciones y respaldos |
| EJS | Plantillas renderizadas en el servidor |
| Bootstrap 5 | Componentes de interfaz: tablas, formularios y utilidades |
| Tailwind CSS 3 | Maquetación y utilidades, con prefijo `tw-` para convivir con Bootstrap |
| Bootstrap Icons | Iconografía de la interfaz |
| Inter y Manrope | Tipografía, servida localmente |
| JavaScript (vanilla) | Interacciones, modales de confirmación y validaciones del cliente |
| `bcryptjs`, `express-session`, Helmet | Autenticación, sesiones y cabeceras de seguridad |

Todas las librerías de interfaz se instalan con npm y se sirven desde el propio servidor: la aplicación no utiliza CDN y funciona sin conexión a internet.

## Seguridad

- Contraseñas almacenadas con hash bcrypt (12 rondas).
- Sesiones en el servidor, persistidas en SQLite; cookies `HttpOnly` y `SameSite=Lax`, con `Secure` activo en producción.
- Token CSRF obligatorio en todas las peticiones `POST`.
- Cabeceras de seguridad con Helmet y Content Security Policy restrictiva (solo recursos del mismo origen).
- Consultas parametrizadas y validación de entradas.
- Control de acceso por rol en el servidor.
- Cierre de sesión con confirmación previa, destrucción de la sesión en el servidor y registro en la bitácora.
- Bitácora de acciones sensibles.

Alcance: el sistema está diseñado para uso local en la computadora del establecimiento. Para exponerlo en red o en internet se requiere HTTPS, un cortafuegos, una política de respaldos verificada y una revisión de seguridad adicional.

## Instalación y ejecución

Requisitos: Node.js 20 o superior y npm.

```powershell
# 1. Clonar el repositorio
git clone https://github.com/endricxd/jaragua-gym.git
cd jaragua-gym

# 2. Instalar dependencias (incluye las librerías de interfaz)
npm install

# 3. Crear el archivo de entorno
Copy-Item .env.example .env
# Edite .env y establezca SESSION_SECRET con una cadena aleatoria de 32 o más caracteres

# 4. Crear el primer administrador
npm run init-admin

# 5. Iniciar el sistema (compila los estilos y arranca el servidor)
npm start
```

Abra `http://localhost:3000` en el navegador.


### Scripts disponibles

| Comando | Descripción |
|---|---|
| `npm start` | Compila Tailwind e inicia el servidor |
| `npm run dev` | Inicia el servidor con recarga automática |
| `npm run watch:css` | Recompila los estilos al detectar cambios |
| `npm run build:css` | Compila y minifica Tailwind |
| `npm run init-admin` | Crea el primer usuario administrador |

## Configuración

Variables definidas en `.env` (ver `.env.example`):

| Variable | Descripción | Valor por defecto |
|---|---|---|
| `PORT` | Puerto del servidor | `3000` |
| `SESSION_SECRET` | Clave de firma de sesiones (mínimo 32 caracteres) | Obligatoria |
| `NODE_ENV` | `development` o `production` | `development` |
| `SESSION_MAX_AGE_DAYS` | Duración de la sesión en días | `1` |

Imágenes opcionales en `public/img/`:

| Archivo | Uso |
|---|---|
| `logo.png` | Sustituye las iniciales del logotipo en el acceso, el menú y las facturas |
| `login-bg.jpg` | Fondo del panel izquierdo de la pantalla de acceso |
| `dashboard-hero.jpg` | Fondo del encabezado del panel de resumen |

## Estructura del proyecto

```text
jaragua-gym/
├── data/                  Base de datos SQLite (se genera al ejecutar)
├── backups/               Respaldos automáticos
├── docs/screenshots/      Capturas para la documentación
├── public/
│   ├── css/               Estilos propios y hoja compilada de Tailwind
│   ├── js/                Interacciones del sistema y del acceso
│   └── img/               Logotipo e imágenes opcionales
├── src/
│   ├── config/            Conexión y esquema de la base de datos
│   ├── controllers/       Controladores HTTP
│   ├── middleware/        Sesión, roles, CSRF y variables de vistas
│   ├── routes/            Definición de rutas
│   ├── scripts/           Utilidades (creación del administrador)
│   ├── services/          Indicadores del panel y bitácora
│   ├── styles/            Entrada de Tailwind
│   ├── utils/             Funciones auxiliares de fechas
│   └── server.js          Punto de entrada
├── views/                 Plantillas EJS y parciales
├── tailwind.config.js
└── package.json
```

## Capturas

<div align="center">

| Panel de resumen | Gestión de clientes |
|---|---|
| <img src="docs/screenshots/HomeJG.png" width="100%" alt="Panel de resumen"> | <img src="docs/screenshots/ClientesJG.png" width="100%" alt="Gestión de clientes"> |

| Factura imprimible | Caja y cierre diario |
|---|---|
| <img src="docs/screenshots/factura.png" width="100%" alt="Factura imprimible"> | <img src="docs/screenshots/caja.png" width="100%" alt="Caja y cierre diario"> |

</div>

## Hoja de ruta

- [ ] Reportes descargables en CSV y PDF, y gráficos por día y por mes.
- [ ] Avisos de vencimiento por WhatsApp o correo electrónico.
- [ ] Reapertura de cierres de caja con autorización y registro en bitácora.
- [ ] Edición de precios y ajustes de inventario con motivo obligatorio.
- [ ] Respaldos cifrados y copia programada a unidad externa.
- [ ] Pruebas automatizadas de las reglas de negocio.

## Licencia

Distribuido bajo la licencia MIT. Consulte el archivo `LICENSE` para más información.

---

<div align="center">

Proyecto desarrollado para un gimnasio de la provincia Bahoruco, República Dominicana.

</div>