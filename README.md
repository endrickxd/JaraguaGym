<div align="center">

# Jaragua Gym

### Sistema de gestión para gimnasios de pequeña escala

Control de clientes, cobros, facturación, inventario y cierre de caja en una aplicación web ligera, pensada para un gimnasio real de la provincia Bahoruco, República Dominicana.

<br>

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-3-003B57?style=flat-square&logo=sqlite&logoColor=white)
![Bootstrap](https://img.shields.io/badge/Bootstrap-5.3-7952B3?style=flat-square&logo=bootstrap&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)

<br>

<img src="docs/screenshots/LoginJG.png" alt="Pantalla de acceso de Jaragua Gym" width="90%">

</div>

---

## El problema

La operación diaria del gimnasio se administra de forma completamente manual.

| Proceso | Situación actual | Consecuencia |
|---|---|---|
| Facturación | Facturas escritas a mano | Errores de monto, duplicados y comprobantes extraviados |
| Registro de clientes | Libretas y apuntes sueltos | Información dispersa y difícil de consultar |
| Vencimiento de mensualidades | Se detecta cuando el cliente ya no está al día | Ingresos no cobrados a tiempo |
| Inventario de productos | Conteo visual | Sin control de existencias ni de ventas |
| Ganancias y gastos | Cuentas manuales al final del día | Cuadres inexactos y sin historial |
| Trazabilidad | No existe | No se sabe quién registró cada movimiento |

## La solución

Jaragua Gym centraliza la operación en una aplicación web simple y de costo mínimo: clientes con contacto directo por WhatsApp, cobros con factura imprimible, recordatorios de vencimiento, control de productos, gastos, cierre de caja diario y una bitácora de acciones por usuario. Los datos se guardan en una base SQLite con respaldos automáticos.

## Stack tecnológico

<p>
  <img src="https://skillicons.dev/icons?i=nodejs,express,sqlite,html,css,js,bootstrap,tailwind,vscode&perline=9" alt="Tecnologías utilizadas">
</p>

| Tecnología | Uso |
|---|---|
| Node.js y Express | Servidor, rutas y middleware |
| SQLite (`better-sqlite3`) | Persistencia, transacciones y respaldos |
| EJS | Vistas renderizadas en el servidor |
| Bootstrap 5 y Tailwind CSS 3 | Interfaz y maquetación |
| JavaScript | Interacciones y validaciones del cliente |
| `bcryptjs`, `express-session`, Helmet | Autenticación, sesiones y cabeceras de seguridad |

## Capturas

<div align="center">

| Panel de resumen | Gestión de clientes |
|---|---|
| <img src="docs/screenshots/HomeJG.png" width="100%" alt="Panel de resumen"> | <img src="docs/screenshots/ClientesJG.png" width="100%" alt="Gestión de clientes"> |

| Factura imprimible | Caja y cierre diario |
|---|---|
| <img src="docs/screenshots/FacturaJG.png" width="100%" alt="Factura imprimible"> | <img src="docs/screenshots/CajaJG.png" width="100%" alt="Caja y cierre diario"> |

</div>

## Licencia

Distribuido bajo la licencia MIT.

