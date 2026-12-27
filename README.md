# finanzas

App de finanzas personales (`index.html`) que se sincroniza con una hoja de Google mediante Apps Script.

La letra (`letra-*.woff2`), el ícono (`icon-*.png`) y `manifest.webmanifest` van en archivos aparte. `sw.js` guarda la letra, `icon-180.png` y el manifiesto para que la app abra sin internet; si cambias alguno, sube el número de `CACHE`.

## Movimiento

Las animaciones están en `index.html`: el bloque CSS `v8: movimiento` y el módulo `MOV`. Solo adornan lo ya dibujado (no cambian datos ni cálculos) y se apagan con «Reducir movimiento» del teléfono.

## Inicio y Registrar

- **Inicio**: la cifra del día con su gráfica, *Lo que sigue* (avisos de bancos, atrasados y próximos pagos en una lista) y un renglón por tema. Los saldos a fin de mes están en Cuentas; el desglose del mes, plegado bajo la gráfica.
- Cuatro pantallas: Inicio, Movimientos (Historial, Próximos y Análisis), Plan y Cuentas. **Ajustes** se abre con el engrane.
- **Plan** muestra la prioridad y qué hacer; ruta, reparto, salud y datos van plegados con `plg`, que recuerda cuáles dejaste abiertos.
- **Registrar** usa `formRapido`; editar un movimiento o revisar un aviso sigue usando `formMov`. Los dos comparten `ajustarBorr`, `calcMov` y `movDeBorr`: un campo nuevo va en ambos formularios.
- `repetidos(tipo)` arma «lo de siempre»: conceptos registrados dos veces o más en 120 días; sin fijos, mensualidades ni ajustes.
- El teclado propio sale solo en pantallas táctiles.

## Listas y ventanas (bloque CSS `v12`)

- **Historial**: cada día es un bloque; su total sale solo si hubo más de un movimiento.
- **Próximos**: un renglón por pago; `cuandoPago` dice «Atrasado», «Mañana» o «En 3 días».
- **Análisis**: tocar una columna de *Evolución* equivale a tocar el nombre de ese mes.
- **Ventana inferior**: se baja arrastrando la rayita o el título (`ARR`) y hace lo mismo que la X.

## Cuánto puedes gastar hoy

`M.gastoDiario(mes)` es la única cuenta de «al día» de la app: la usan Inicio, Presupuesto y el widget. Toma el menor entre lo que dejan tus ingresos y lo que falta para tu tope general, lo divide entre los días que quedan y estima cómo cerraría el mes a tu ritmo (desde el día 5).

Color: ámbar solo avisa, rojo solo marca problemas; el gasto variable usa `--vari` (gris). Las listas van sin centavos (`dinL`); el monto exacto está al abrir cada movimiento.

## Plan financiero (Plan › Mi plan · Metas · Presupuesto)

- **Saldos reales**: en vez de exigir que registres cada gasto, puedes escribir el saldo que ves en tu banco (débito, efectivo, tarjetas, préstamos). La diferencia se guarda como un movimiento con `fuente: 'ajuste'`:
  - si falta dinero o hay más deuda en una tarjeta → categoría *Gasto no registrado* (cuenta como gasto variable, o solo corrige el saldo si así lo eliges);
  - en los demás casos → *Ajuste de saldo* (solo corrige, no cuenta como ingreso ni como gasto).
- **Plan**: con ingreso, gastos fijos, gasto variable (incluido lo no registrado), deudas, tasas y fondo de emergencia, la app simula mes a mes y reparte el margen en cascada: colchón → deudas caras (avalancha o bola de nieve) → fondo de emergencia → metas → inversión. Si las deudas comprometen mucho el ingreso, casi todo el margen va a ellas.
- **Metas** (casa, auto, anillo, boda…): con costo, fecha y lo ya ahorrado calcula el aporte mensual, si es viable con tu plan y la fecha estimada.

### Datos nuevos en la hoja

No se agregaron hojas ni columnas. Todo vive en la hoja `ajustes`, como texto JSON:

- `plan_cfg`: mes típico escrito a mano, fondo de emergencia, estrategia de deudas, tasas por cuenta y fechas en que se verificó cada saldo.
- `plan_metas`: lista de metas.

Los ajustes de saldo son movimientos normales en `movs` (columnas existentes: `fuente`, `categoria`, `notas`).

Si tu Apps Script solo guarda ajustes que ya conoce, la app lo detecta: conserva el plan en el dispositivo y muestra un aviso en Plan. En ese caso hay que permitir `plan_cfg` y `plan_metas` en el script.

## Avisos de bancos (registro automático)

`apps-script/Avisos.gs` lee los correos de los bancos cada 10 minutos, recibe los SMS que manda un atajo del iPhone y los anota en la pestaña `Avisos`. Nunca escribe en `Movimientos`. La app los muestra en Inicio › *Lo que sigue*; al aceptar uno crea el movimiento (`id` que empieza con `av-`), confirma el pago planeado que coincide o reconoce que ya estaba registrado.

- Instalación paso a paso: `apps-script/GUIA.md`.
- Para agregar un banco o corregir un formato: listas `AV_CORREO` y `AV_SMS` de `Avisos.gs`.
- A qué cuenta corresponde cada banco se guarda en `ajustes`, como `avisos_cfg`.
- El atajo de SMS usa su propia clave (`CLAVE_SMS`), que solo sirve para mandar avisos.
- Sin `Avisos.gs`, la app funciona igual que antes.

## Widget para iPhone (`widget/finanzas-widget.js`)

Widget para la app [Scriptable](https://scriptable.app) que muestra un consejo para hoy (qué hacer, qué evitar y cuánto falta), no solo saldos. Usa el mismo motor que la app (`M.consejos`), así ambos dicen lo mismo.

1. Instala Scriptable, crea un script nuevo, pega el archivo y llámalo "Finanzas".
2. Ábrelo una vez y escribe la URL `/exec` de tu script, tu clave y la dirección donde abres la app. Se guardan en el llavero del iPhone.
3. Agrega un widget de Scriptable (chico, mediano o grande) y elige el script "Finanzas".

Solo lee (pide `datos` por POST, como la app); no cambia nada en tu hoja. Se actualiza cada 30 minutos y, sin señal, muestra la última copia.
