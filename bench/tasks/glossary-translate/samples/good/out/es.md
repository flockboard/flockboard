# Harborline 4.0: llega Tidepool

Hoy lanzamos Harborline 4.0, la mayor actualización desde que presentamos el plan gratuito hace dos años. La novedad principal es Tidepool, una nueva forma de ver cada ejecución de tu espacio de trabajo en un solo lugar.

## Por qué creamos Tidepool

Los equipos nos contaban la misma historia una y otra vez. Un despliegue falla a las 2 de la madrugada, la persona de guardia abre cinco pestañas y nadie sabe qué ejecución cambió qué. Los registros están en una herramienta, el panel en otra y el botón de reversión en otro sitio. Tidepool lo reúne todo.

## Novedades

- **Una línea de tiempo por espacio de trabajo.** Cada ejecución, desde una prueba rápida hasta un despliegue completo en producción, aparece en una única línea de tiempo. Haz clic en una ejecución para ver sus entradas, sus registros y las personas que la aprobaron.
- **Reversión con un clic.** Si una ejecución sale mal, puedes iniciar una reversión directamente desde la línea de tiempo. Harborline mantiene listas las diez últimas ejecuciones correctas, así que una reversión suele terminar en menos de un minuto.
- **Un panel más tranquilo.** El nuevo panel muestra solo lo que necesita atención: ejecuciones fallidas, aprobaciones pendientes y alertas para quien esté de guardia esta semana. Todo lo demás está a un clic.
- **Sincronización más rápida desde la terminal.** `hbl sync` ahora sube solo los archivos que cambiaron, así que sincronizar un espacio de trabajo grande lleva segundos en lugar de minutos.

## Para los equipos de guardia

Mientras creábamos Tidepool trabajamos con ingenieros de guardia de cuarenta empresas. Su petición principal era sencilla: durante un incidente, muéstrame la última ejecución correcta y déjame volver a ella. Eso es exactamente lo que hace el flujo de reversión. Las alertas del panel ahora enlazan directamente con la ejecución que las provocó.

## Precios

Tidepool está incluido en todos los planes, también en el plan gratuito. Los espacios de trabajo del plan gratuito conservan treinta días de historial de ejecuciones; los planes de pago conservan un año completo. Con el tiempo, los equipos del plan gratuito podrán comprar historial adicional sin cambiar de plan.

## Lo que viene

Esta versión es un primer paso. Más adelante abriremos la línea de tiempo de Tidepool a herramientas de terceros mediante una API pública, y planeamos llevar la misma reversión con un clic a las migraciones de bases de datos. Si usas `hbl sync` en tu CI, actualiza la CLI a la versión 4.0 antes del lunes.

## Pruébalo hoy

Harborline 4.0 ya se está desplegando. Abre tu espacio de trabajo, elige Tidepool en la barra lateral y selecciona cualquier ejecución para empezar. ¿Preguntas? Nuestro equipo de soporte y el foro de la comunidad están listos para ayudarte.
