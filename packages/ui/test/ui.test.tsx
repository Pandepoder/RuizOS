import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  Alerta,
  AnilloOcupacion,
  AreaTexto,
  BarraProgreso,
  Boton,
  BotonCopiar,
  Campo,
  ContadorAnimado,
  CuentaRegresiva,
  EncabezadoSeccion,
  Entrada,
  Esqueleto,
  FondoCrossfade,
  GaleriaInmueble,
  GraficaBarras,
  GraficaColumnasSvg,
  Insignia,
  InsigniaLogoDesarrollo,
  LOGOS_DESARROLLOS,
  LineaTiempoPasos,
  LogoEnmarcadoRuiz,
  LogotipoRuiz,
  logoDeDesarrollo,
  MapaLotes,
  MedidorPassword,
  ProgresoScroll,
  RevelarScroll,
  Seleccion,
  SelloSeguridad,
  Tarjeta,
  VisorImagenLightbox,
  type LoteEnMapa,
  type MapaParaDibujar,
} from '../src'

const MAPA_BASE: MapaParaDibujar = {
  viewBox: [0, 0, 400, 300],
  figuras: [
    { id: 'f_deco_vialidad', d: 'M0 200 L400 200' },
    { id: 'f_lote_a1', d: 'M10 10 H90 V90 H10 Z' },
    { id: 'f_lote_a2', d: 'M100 10 H180 V90 H100 Z' },
    { id: 'f_lote_b1', d: 'M200 10 H280 V90 H200 Z' },
  ],
  textos: [{ x: 50, y: 50, texto: 'A-1', tamano: 10 }],
}

const LOTES_BASE: LoteEnMapa[] = [
  {
    loteId: 1,
    figura: 'f_lote_a1',
    estado: 'disponible',
    etiqueta: 'Lote A-1 · Disponible · 160 m²',
    clave: 'A-1',
    manzana: 'A',
    tipo: 'Habitacional',
    superficieM2: '160.00',
    precioCentavos: 48_000_000,
    precioM2Centavos: 300_000,
    apartadoCentavos: 200_000,
    href: '#lote-1',
  },
  {
    loteId: 2,
    figura: 'f_lote_a2',
    estado: 'apartado',
    etiqueta: 'Lote A-2 · Apartado',
    clave: 'A-2',
    manzana: 'A',
    tipo: 'Habitacional',
    superficieM2: '160.00',
    precioCentavos: 48_000_000,
  },
  {
    loteId: 3,
    figura: 'f_lote_b1',
    estado: 'vendido',
    etiqueta: 'Lote B-1 · Vendido',
    clave: 'B-1',
    manzana: 'B',
    tipo: 'Comercial',
    superficieM2: '200.00',
    precioCentavos: 60_000_000,
  },
]

describe('@ruiz/ui · CSP estricto (sin atributo style= inline)', () => {
  it('renderiza todos los componentes base, gráficas y animaciones sin style inline', () => {
    const imagenes = [
      { src: '/imagenes/desarrollo-residencial.jpg', alt: 'Vista', titulo: 'Desarrollo', subtitulo: 'Subtítulo' },
      { src: '/imagenes/producto-lotes.jpg', alt: 'Lotes', titulo: 'Lotes', subtitulo: 'Medidas' },
    ]
    const html = renderToStaticMarkup(
      <div>
        <LogotipoRuiz subtitulo="Panel" />
        <LogoEnmarcadoRuiz claro />
        <InsigniaLogoDesarrollo logo={LOGOS_DESARROLLOS[0]!} tamano="sm" mostrarNombre />
        <EncabezadoSeccion etiqueta="Operación" titulo="Título" subtitulo="Detalle" />
        <ProgresoScroll />
        <Boton>Guardar cambios</Boton>
        <BotonCopiar texto="012345678901234567" etiqueta="Copiar" />
        <MedidorPassword password="MiClaveSegura#2026" />
        <CuentaRegresiva fechaLimiteIso="2027-01-01T00:00:00.000Z" />
        <ContadorAnimado valor={2500} sufijo="+" />
        <VisorImagenLightbox
          imagenes={imagenes}
          indice={0}
          alCambiarIndice={() => undefined}
          alCerrar={() => undefined}
        />
        <Tarjeta interactiva className="animar-entrada escalon-1">
          Contenido de tarjeta
        </Tarjeta>
        <Alerta tono="aviso">Aviso del sistema</Alerta>
        <Insignia tono="exito" punto>
          Disponible
        </Insignia>
        <BarraProgreso porcentaje={65} etiqueta="Liquidación" detalle="65%" />
        <LineaTiempoPasos
          pasos={[
            { clave: 'apartada', etiqueta: 'Apartada', estado: 'completado' },
            { clave: 'en_enganche', etiqueta: 'Enganche', estado: 'actual' },
            { clave: 'activa', etiqueta: 'Activa', estado: 'pendiente' },
          ]}
        />
        <AnilloOcupacion
          totalTexto="12"
          subtitulo="lotes"
          segmentos={[
            { etiqueta: 'Disponibles', valor: 8, claseRelleno: 'stroke-lote-disponible', clasePunto: 'bg-lote-disponible' },
            { etiqueta: 'Vendidos', valor: 4, textoValor: '$400.00', claseRelleno: 'stroke-lote-vendido', clasePunto: 'bg-lote-vendido' },
          ]}
        />
        <GraficaBarras
          items={[
            { etiqueta: 'Recaudación', valorCentavos: 100_000, textoValor: '$1,000.00', claseBarra: 'fill-exito' },
            { etiqueta: 'Vencido', valorCentavos: 25_000, textoValor: '$250.00', claseBarra: 'fill-peligro' },
          ]}
        />
        <GraficaColumnasSvg
          titulo="Cobranza diaria"
          columnas={[{ etiqueta: '01', valorPrincipal: 50_000, valorSecundario: 20_000, detalle: 'Total' }]}
        />
        <Esqueleto className="h-8 w-32" />
        <FondoCrossfade imagenes={imagenes} />
        <GaleriaInmueble imagenes={imagenes} miniaturas />
        <RevelarScroll direccion="abajo" retardo={100}>
          <p>Sección revelada</p>
        </RevelarScroll>
        <MapaLotes mapa={MAPA_BASE} lotes={LOTES_BASE} titulo="Mapa de prueba" />
      </div>,
    )

    expect(html).not.toContain('style=')
    expect(html).toContain('/marca/ri-monograma-oscuro.png')
    expect(html).toContain('/marca/ri-enmarcado-claro.png')
    expect(html).toContain('/marca/desarrollos/pueblos-de-la-barranca.png')
    expect(logoDeDesarrollo({ clave: 'PBAR', nombre: 'Pueblos de la Barranca' })?.id).toBe('pueblos-de-la-barranca')
    expect(logoDeDesarrollo({ clave: 'M5B', nombre: 'Mirador 5B · Colimilla' })?.id).toBe('el-mirador')
    expect(logoDeDesarrollo({ nombre: 'Colinas del Río' })?.fondo).toBe('oscuro')
    expect(logoDeDesarrollo({ nombre: 'Colinas de Puenteviejo' })?.fondo).toBe('claro')
    expect(html).toContain('$400.00')
    expect(html).not.toContain('>4</span></li>')
  })
})

describe('@ruiz/ui · MapaLotes invariantes CAD y E2E', () => {
  it('conserva exactamente mapa.figuras.length paths en svg[role="group"] con roving tabindex y data-estado (M-45)', () => {
    const html = renderToStaticMarkup(<MapaLotes mapa={MAPA_BASE} lotes={LOTES_BASE} titulo="Plano Jardines" />)

    const matchPaths = html.match(/<path\b/g) ?? []
    expect(matchPaths).toHaveLength(MAPA_BASE.figuras.length)
    // Excepción R4 (M-45): role="img" ocultaba hijos role="button" a lectores de pantalla; ahora usa role="group" + roving tabindex.
    expect(html).toContain('role="group"')
    expect(html).not.toContain('role="img"')
    expect(html).toContain('aria-label="Plano Jardines"')
    expect(html).toContain('aria-label="Lienzo interactivo: Plano Jardines"')
    expect(html).toContain('data-cad-fondo="linea"')
    expect(html).toContain('data-estado="disponible"')
    expect(html).toContain('data-estado="apartado"')
    expect(html).toContain('data-estado="vendido"')
    expect(html).toContain('Plano oscuro')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('≈ ')
    // Roving tabindex: solo 1 lote interactivo tiene tabindex="0" dentro del SVG y los otros 2 tienen tabindex="-1".
    const svgBloque = html.match(/<svg[\s\S]*?<\/svg>/)?.[0] ?? ''
    expect(svgBloque.match(/tabindex="0"/g) ?? []).toHaveLength(1)
    expect(svgBloque.match(/tabindex="-1"/g) ?? []).toHaveLength(2)
  })

  it('muestra barra de manzanas solo cuando hay más de una manzana', () => {
    const htmlMulti = renderToStaticMarkup(<MapaLotes mapa={MAPA_BASE} lotes={LOTES_BASE} titulo="Multi manzana" />)
    expect(htmlMulti).toContain('aria-label="Filtrar lotes por manzana"')
    expect(htmlMulti).toContain('Mz. A')
    expect(htmlMulti).toContain('Mz. B')

    const lotesUnaManzana = LOTES_BASE.map((l) => ({ ...l, manzana: 'A' }))
    const htmlUnica = renderToStaticMarkup(<MapaLotes mapa={MAPA_BASE} lotes={lotesUnaManzana} titulo="Una manzana" />)
    expect(htmlUnica).not.toContain('aria-label="Filtrar lotes por manzana"')
    expect(htmlUnica).not.toContain('Mz. B')
  })
})

describe('@ruiz/ui · controles de formulario, botón y medidor de contraseña', () => {
  it('asocia etiquetas Campo con Entrada, Seleccion y AreaTexto e incluye texto de ayuda', () => {
    const html = renderToStaticMarkup(
      <div>
        <Campo etiqueta="Correo" htmlFor="f_correo" ayuda="Usa tu correo registrado.">
          <Entrada id="f_correo" name="email" type="email" />
        </Campo>
        <Campo etiqueta="Desarrollo" htmlFor="f_dev">
          <Seleccion id="f_dev" name="desarrolloId" defaultValue="1">
            <option value="1">Jardines</option>
          </Seleccion>
        </Campo>
        <Campo etiqueta="Notas" htmlFor="f_notas">
          <AreaTexto id="f_notas" name="notas" />
        </Campo>
        <SelloSeguridad texto="Conexión auditada" />
      </div>,
    )

    expect(html).toContain('for="f_correo"')
    expect(html).toContain('id="f_correo"')
    expect(html).toContain('border-borde-control')
    expect(html).toContain('Usa tu correo registrado.')
    expect(html).toContain('for="f_dev"')
    expect(html).toContain('<select')
    expect(html).toContain('for="f_notas"')
    expect(html).toContain('<textarea')
    expect(html).toContain('Conexión auditada')
  })

  it('Boton con cargando deshabilita el botón y MedidorPassword evalúa longitud, mayúscula y número/símbolo', () => {
    const btnCargando = renderToStaticMarkup(<Boton cargando>Guardando…</Boton>)
    expect(btnCargando).toContain('disabled=""')
    expect(btnCargando).toContain('Guardando…')

    const debil = renderToStaticMarkup(<MedidorPassword password="abc" />)
    expect(debil).toContain('○ 12+ caracteres')
    expect(debil).toContain('○ Mayúscula')
    expect(debil).toContain('○ Número o símbolo')

    const fuerte = renderToStaticMarkup(<MedidorPassword password="ClaveSegura2026!" />)
    expect(fuerte).toContain('✓ 12+ caracteres')
    expect(fuerte).toContain('✓ Mayúscula')
    expect(fuerte).toContain('✓ Número o símbolo')
  })
})

describe('@ruiz/ui · Accesibilidad WCAG 2.1 AA (Oleada 3)', () => {
  it('expone roles, estados ARIA y respaldo no visual sin romper CSP', () => {
    const imagenes = [
      { src: '/imagenes/desarrollo-residencial.jpg', alt: 'Vista principal', titulo: 'Desarrollo', subtitulo: 'Subtítulo' },
      { src: '/imagenes/producto-lotes.jpg', alt: 'Lotes', titulo: 'Lotes', subtitulo: 'Medidas' },
    ]
    const html = renderToStaticMarkup(
      <div>
        <Boton cargando>Procesando</Boton>
        <Alerta tono="error">Error de validación</Alerta>
        <BotonCopiar texto="123456789012345678" etiqueta="Copiar CLABE" />
        <CuentaRegresiva fechaLimiteIso="2027-01-01T00:00:00.000Z" />
        <ContadorAnimado valor={2500} sufijo="+" />
        <VisorImagenLightbox
          imagenes={imagenes}
          indice={0}
          alCambiarIndice={() => undefined}
          alCerrar={() => undefined}
        />
        <MedidorPassword id="medidor_prueba" password="Clave" />
        <BarraProgreso porcentaje={40} etiqueta="Avance de obra" detalle="40% completado" />
        <LineaTiempoPasos
          pasos={[
            { clave: 'p1', etiqueta: 'Paso 1', estado: 'completado' },
            { clave: 'p2', etiqueta: 'Paso 2', estado: 'actual' },
          ]}
        />
        <GraficaColumnasSvg
          titulo="Cobranza mensual"
          columnas={[{ etiqueta: 'Ene', valorPrincipal: 1000, valorSecundario: 200, detalle: 'Enero: $12.00' }]}
        />
        <GaleriaInmueble imagenes={imagenes} autoPlayMs={4000} miniaturas />
        <MapaLotes mapa={MAPA_BASE} lotes={LOTES_BASE} titulo="Mapa accesible" />
      </div>,
    )

    expect(html).not.toContain('style=')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('role="alert"')
    expect(html).toContain('aria-atomic="true"')
    expect(html).toContain('aria-live="polite"')
    expect(html).not.toContain('role="status"')
    expect(html).toContain('role="timer"')
    expect(html).toContain('id="medidor_prueba"')
    expect(html).not.toContain('aria-live="polite"><li')
    expect(html).toContain('aria-valuetext="40% completado"')
    expect(html).toContain('aria-current="step"')
    expect(html).toContain('<ul class="sr-only"><li>Enero: $12.00</li></ul>')
    expect(html).toContain('Pausar presentación')
    expect(html).toContain('aria-current="true"')
    expect(html).toContain('role="region"')
    expect(html).toContain('aria-label="Inspector de lote"')
    expect(html).toContain('aria-hidden="true"')
  })
})
