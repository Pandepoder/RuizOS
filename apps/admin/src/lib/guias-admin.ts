/**
 * @module admin/lib/guias-admin
 * Catálogo centralizado de tutoriales y guías paso a paso integradas dentro del panel
 * administrativo de RuizOS. Cada guía se asocia automáticamente a sus rutas del panel
 * para mostrar ayuda contextual en 1 clic sin depender de manuales externos.
 */

export interface PasoGuia {
  titulo: string
  descripcion: string
  consejo?: string
}

export interface GuiaProceso {
  id: string
  categoria: 'Desarrollos y planos' | 'Ventas y clientes' | 'Caja y cobranza' | 'Portal y marca' | 'Equipo y seguridad'
  titulo: string
  resumen: string
  duracion: string
  rutaDestino: string
  etiquetaRuta: string
  pasos: PasoGuia[]
  atajos?: string[]
}

export const GUIAS_ADMIN: GuiaProceso[] = [
  {
    id: 'desarrollos',
    categoria: 'Desarrollos y planos',
    titulo: 'Crear y publicar un desarrollo desde cero',
    resumen: 'Da de alta un fraccionamiento nuevo, sube su plano editable y déjalo visible en tu página pública en menos de 5 minutos.',
    duracion: '3 min',
    rutaDestino: '/desarrollos',
    etiquetaRuta: 'Ir a Desarrollos',
    pasos: [
      {
        titulo: 'Llena solo los datos básicos del desarrollo',
        descripcion:
          'En Desarrollos → Nuevo desarrollo escribe el Nombre (la Clave se genera sola, aunque puedes editarla), Ubicación, Monto de apartado y Enganche mínimo.',
        consejo: 'Las reglas de recargo, tolerancia y vigencia ya traen valores recomendados; solo abre "Opciones avanzadas" si quieres cambiarlas.',
      },
      {
        titulo: 'Abre el Editor visual de plano',
        descripcion:
          'Al crear el desarrollo verás el botón "Abrir editor visual de plano". Haz clic para cargar la imagen (JPG/PNG/WebP), PDF de AutoCAD o SVG de tu fraccionamiento.',
      },
      {
        titulo: 'Traza los lotes y créalos en bloque',
        descripcion:
          'Usa "Manzana en cuadrícula" para generar toda una manzana de golpe o "Polígono libre" para lotes irregulares. Luego haz clic en "Guardar plano" y "Crear lotes en el plano".',
        consejo: 'Puedes capturar el precio por metro cuadrado o el precio total directo; el sistema calcula automáticamente el otro.',
      },
      {
        titulo: 'Sube fotografías y revisa el portal público',
        descripcion:
          'Entra a la pestaña "Editorial, simulador y galería" para subir la foto de portada del desarrollo. Si el estado es Activo, ya aparecerá automáticamente en tu portal.',
      },
    ],
  },
  {
    id: 'editor-plano',
    categoria: 'Desarrollos y planos',
    titulo: 'Usar el Editor Visual de Planos (Imagen, PDF o SVG)',
    resumen: 'Convierte cualquier plano de AutoCAD (PDF o imagen) en un mapa interactivo con lotes clicables sin usar Illustrator.',
    duracion: '4 min',
    rutaDestino: '/desarrollos',
    etiquetaRuta: 'Abrir Desarrollos',
    pasos: [
      {
        titulo: 'Sube el plano maestro en imagen o PDF',
        descripcion:
          'Haz clic en "Subir plano (Imagen, PDF o SVG)". Si subes un PDF de varias páginas, arriba podrás elegir la página exacta donde viene la lotificación.',
        consejo: 'Si todavía no tienes dibujo, usa "Crear plano desde cero (lienzo en blanco)" para trazar manzanas en cuadrícula.',
      },
      {
        titulo: 'Traza manzanas completas con "Manzana en cuadrícula"',
        descripcion:
          'Selecciona "Manzana en cuadrícula", haz clic y arrastra un rectángulo cubriendo toda una manzana. Elige la letra de manzana, filas, columnas y lote inicial, y pulsa Generar.',
      },
      {
        titulo: 'Ajusta esquinas o dibuja lotes irregulares',
        descripcion:
          'Cambia a "Seleccionar / Mover" para arrastrar cualquier círculo blanco (esquina) o mover un lote completo. Para terrenos en esquina o con ángulos usa "Polígono libre" y cierra con doble clic o Enter.',
        consejo: 'Baja la opacidad del fondo a 40% o 70% si quieres ver tus trazos con más contraste sobre el plano.',
      },
      {
        titulo: 'Crea los lotes en 1 clic o lígalos a un CSV',
        descripcion:
          'Haz clic en un lote azul ("Sin lote") para darle de alta individualmente, o haz clic en un espacio vacío del plano y usa "Alta rápida en bloque" para crear todos los lotes trazados de una sola vez.',
      },
      {
        titulo: 'Guarda el plano y verifica los colores en vivo',
        descripcion:
          'Pulsa "Guardar plano". A partir de ese momento cada lote se pinta automáticamente en el Admin y en el Portal: verde (disponible), ámbar (apartado), rojo (vendido) y gris (bloqueado).',
      },
    ],
    atajos: [
      'Rueda del ratón: acercar / alejar hacia el cursor',
      'Ctrl + Z / Ctrl + Y: deshacer y rehacer cambios',
      'Enter: cerrar polígono libre · Esc: cancelar trazo',
      'Duplicar figura: copia un lote del mismo tamaño al lado',
    ],
  },
  {
    id: 'lotes-csv',
    categoria: 'Desarrollos y planos',
    titulo: 'Importar o actualizar lotes masivamente desde Excel / CSV',
    resumen: 'Sube cientos de lotes o actualiza precios desde una hoja de cálculo con validación previa sin riesgo.',
    duracion: '3 min',
    rutaDestino: '/lotes/importar',
    etiquetaRuta: 'Ir a Carga masiva CSV',
    pasos: [
      {
        titulo: 'Descarga la plantilla oficial',
        descripcion: 'En Lotes → Carga masiva descarga la plantilla CSV para conservar exactamente los nombres de columna.',
      },
      {
        titulo: 'Valida primero sin importar',
        descripcion:
          'Sube tu archivo dejando desmarcada la casilla "Importar". El sistema te dirá fila por fila si existe algún error de formato o clave duplicada sin modificar la base.',
      },
      {
        titulo: 'Aplica la importación y auto-vincula el plano',
        descripcion:
          'Con el archivo sin errores, marca "Importar" y envía. Si ya trazaste figuras en el editor del desarrollo (ej. A-1, A-2), usa "Auto-vincular figuras del plano" para emparejarlos automáticamente.',
      },
    ],
  },
  {
    id: 'ventas-apartados',
    categoria: 'Ventas y clientes',
    titulo: 'Cotizar, apartar y formalizar la venta de un lote',
    resumen: 'Flujo comercial completo desde la primera cotización PDF hasta el contrato firmado y el plan de mensualidades.',
    duracion: '4 min',
    rutaDestino: '/ventas',
    etiquetaRuta: 'Ir a Ventas',
    pasos: [
      {
        titulo: 'Registra al cliente (o selecciona uno existente)',
        descripcion:
          'En Clientes da de alta los datos básicos del comprador. Los campos confidenciales (CURP, RFC, INE) se guardan cifrados automáticamente.',
      },
      {
        titulo: 'Crea una cotización PDF o un apartado directo',
        descripcion:
          'Usa Cotizador para entregar una corrida financiera con sello oficial, o entra a Ventas / Apartados rápidos para apartar el lote y bloquearlo comercialmente.',
        consejo: 'Ningún apartado ni venta se cancela solo al vencer: siempre queda marcado para revisión manual del personal autorizado.',
      },
      {
        titulo: 'Cobra el enganche y formaliza el plan de pagos',
        descripcion:
          'Una vez cubierto el apartado/enganche en Pagos, entra a la ficha de la venta y pulsa "Formalizar venta" para generar el calendario fijo de mensualidades.',
      },
      {
        titulo: 'Emite el contrato PDF e invita al cliente al portal',
        descripcion:
          'En Contratos genera el contrato oficial del lote (se archiva con huella SHA-256 inmutable). Desde el expediente del cliente envíale su invitación al portal para que consulte su estado de cuenta.',
      },
    ],
  },
  {
    id: 'cobranza-caja',
    categoria: 'Caja y cobranza',
    titulo: 'Registrar pagos en caja, recibos y convenios',
    resumen: 'Cobra apartados, enganches, mensualidades o cargos extra en ventanilla y genera recibos oficiales al instante.',
    duracion: '3 min',
    rutaDestino: '/pagos',
    etiquetaRuta: 'Ir a Pagos',
    pasos: [
      {
        titulo: 'Asegúrate de tener una cuenta bancaria activa',
        descripcion:
          'Antes del primer cobro por transferencia o depósito, da de alta tus cuentas bancarias en Tesorería → Cuentas.',
      },
      {
        titulo: 'Registra el pago sobre la venta del cliente',
        descripcion:
          'Entra a Ventas → selecciona la venta (o ve a Pagos) y captura monto, forma de pago y referencia bancaria. El sistema aplica el pago en el orden legal de recargos, cargos y capital.',
        consejo: 'La referencia bancaria está protegida contra duplicados para evitar capturar dos veces el mismo comprobante.',
      },
      {
        titulo: 'Descarga el recibo PDF o estado de cuenta',
        descripcion:
          'Cada pago aprobado genera automáticamente su recibo PDF descargable y actualiza en vivo el saldo que ve el cliente en su portal.',
      },
      {
        titulo: 'Usa Convenios si el cliente necesita reestructurar atrasos',
        descripcion:
          'En Tesorería → Convenios puedes acordar un calendario de regularización auditado sin perder el historial original de la venta.',
      },
    ],
  },
  {
    id: 'clientes-portal',
    categoria: 'Ventas y clientes',
    titulo: 'Expedientes de clientes, documentos e invitación al portal',
    resumen: 'Administra expedientes seguros, sube identificaciones cifradas y da acceso al portal privado de clientes.',
    duracion: '2 min',
    rutaDestino: '/clientes',
    etiquetaRuta: 'Ir a Clientes',
    pasos: [
      {
        titulo: 'Crea el expediente del cliente',
        descripcion: 'En Clientes captura nombre, correo, teléfono y datos de domicilio o beneficiario.',
      },
      {
        titulo: 'Sube documentos cifrados al expediente',
        descripcion:
          'Dentro de la ficha del cliente puedes adjuntar INE, comprobante de domicilio o anexos. Se cifran automáticamente en reposo (AES-256-GCM).',
      },
      {
        titulo: 'Invita al cliente a su portal',
        descripcion:
          'Pulsa "Invitar al portal" para generar un enlace personal de activación. El cliente definirá su contraseña, aceptará el Aviso de Privacidad y verá sus lotes, pagos y recibos.',
      },
    ],
  },
  {
    id: 'sitio-imagenes',
    categoria: 'Portal y marca',
    titulo: 'Personalizar fotos, textos y correos sin saber programación',
    resumen: 'Cambia las 31 fotos del sitio web en 1 clic, edita WhatsApp, redes sociales, textos y correos automáticos con vista previa en vivo.',
    duracion: '3 min',
    rutaDestino: '/configuracion?tab=imagenes',
    etiquetaRuta: 'Ir a Imágenes del sitio',
    pasos: [
      {
        titulo: 'Cambia cualquier foto de la página en 1 clic',
        descripcion:
          'Entra a Configuración → Imágenes del sitio, filtra por la página (Inicio, Proyectos, Alianzas, Conoce RI, Cert RI o Contacto) y pulsa "Cambiar foto desde mi computadora".',
        consejo: 'Se aplica al instante en tu portal y siempre puedes volver a la foto original con el botón "Restaurar original".',
      },
      {
        titulo: 'Actualiza WhatsApp, redes y textos sin códigos raros',
        descripcion:
          'En "Identidad y contacto" y "Portada, Nosotros y Financiamiento" editas teléfonos, horarios, redes sociales, cifras y pasos en cajitas separadas con botones "+ Agregar" y "Quitar".',
      },
      {
        titulo: 'Personaliza correos usando botones clicables (sin variables)',
        descripcion:
          'En la pestaña "Plantillas de correo" haz clic en los botones de datos automáticos ("+ Nombre del cliente", "+ Monto pagado", "+ Clave del lote") y revisa la vista previa en vivo antes de guardar.',
      },
      {
        titulo: '¿Te equivocaste? Restaura cualquier cambio anterior',
        descripcion:
          'En "Historial y restaurar" quedan guardadas todas las versiones anteriores con fecha y responsable para deshacer un cambio en 1 clic.',
      },
    ],
  },
  {
    id: 'equipo-seguridad',
    categoria: 'Equipo y seguridad',
    titulo: 'Usuarios del equipo, roles, 2FA y respaldos',
    resumen: 'Da acceso seguro a vendedores, caja y contratos con permisos mínimos, doble factor obligatorio y verificación de respaldos.',
    duracion: '3 min',
    rutaDestino: '/usuarios',
    etiquetaRuta: 'Ir a Usuarios',
    pasos: [
      {
        titulo: 'Crea cuentas individuales por rol',
        descripcion:
          'En Gobierno → Usuarios asigna el rol exacto: Vendedor, Vendedor externo, Cobranza / caja, Contratos, Finanzas o Administrador. Nunca compartan contraseñas.',
      },
      {
        titulo: 'Primer acceso con doble factor (2FA) obligatorio',
        descripcion:
          'Al entrar por primera vez, cada miembro del equipo escaneará su QR de autenticador (Google Authenticator / Authy) y cambiará su contraseña temporal.',
      },
      {
        titulo: 'Revisa Bitácora e Integridad',
        descripcion:
          'En Bitácora queda registro inmutable de cada acción relevante, y en Integridad y respaldos puedes monitorear salud de base de datos, respaldos diarios y consistencia financiera.',
      },
    ],
  },
]

/** Devuelve la guía más relevante para la ruta y pestaña actual del panel administrativo. */
export function guiaParaRuta(pathname: string, tab?: string | null): GuiaProceso {
  if (/^\/desarrollos\/\d+/.test(pathname) && tab === 'mapa') {
    return GUIAS_ADMIN.find((g) => g.id === 'editor-plano')!
  }
  if (pathname.startsWith('/lotes/importar')) {
    return GUIAS_ADMIN.find((g) => g.id === 'lotes-csv')!
  }
  if (pathname.startsWith('/desarrollos') || pathname.startsWith('/lotes')) {
    return GUIAS_ADMIN.find((g) => g.id === 'desarrollos')!
  }
  if (pathname.startsWith('/ventas') || pathname.startsWith('/cotizador') || pathname.startsWith('/contratos') || pathname.startsWith('/prospectos')) {
    return GUIAS_ADMIN.find((g) => g.id === 'ventas-apartados')!
  }
  if (pathname.startsWith('/pagos') || pathname.startsWith('/convenios') || pathname.startsWith('/cuentas-bancarias') || pathname.startsWith('/cargos-extra')) {
    return GUIAS_ADMIN.find((g) => g.id === 'cobranza-caja')!
  }
  if (pathname.startsWith('/clientes') || pathname.startsWith('/soporte')) {
    return GUIAS_ADMIN.find((g) => g.id === 'clientes-portal')!
  }
  if (pathname.startsWith('/configuracion')) {
    return GUIAS_ADMIN.find((g) => g.id === 'sitio-imagenes')!
  }
  if (pathname.startsWith('/usuarios') || pathname.startsWith('/bitacora') || pathname.startsWith('/integridad') || pathname.startsWith('/privacidad') || pathname.startsWith('/mi-cuenta')) {
    return GUIAS_ADMIN.find((g) => g.id === 'equipo-seguridad')!
  }
  return GUIAS_ADMIN[0]!
}
