# Activar los avisos de tus bancos

Hazlo en la computadora; al final hay un paso en el iPhone. No borres ni reemplaces nada de `Código.gs`: solo se agrega una línea.

## 1. Agregar el lector

1. Abre tu hoja de Google y entra a **Extensiones › Apps Script**.
2. Junto a **Archivos**, toca **+ › Secuencia de comandos** y llámalo `Avisos`.
3. Borra lo que trae, pega el contenido completo de [`Avisos.gs`](Avisos.gs) y guarda.

## 2. Agregar una línea a Código.gs

En `Código.gs`, busca `function doPost(e)`. Debajo de la línea que empieza con `var body = JSON.parse`, pega:

```js
    var av = avisos_(body); if (av) return av;
```

Debe quedar así:

```js
function doPost(e) {
  return responder_(function () {
    var body = JSON.parse(e.postData.contents || '{}');
    var av = avisos_(body); if (av) return av;
    validar_(body.clave);
```

Guarda.

## 3. Probar sin guardar nada

1. Abre `Avisos.gs`, elige **probarAvisos** en la lista de arriba y toca **Ejecutar**.
2. Google pide permisos. Como el script es tuyo y no está verificado, muestra una advertencia: toca **Configuración avanzada › Ir a (nombre del proyecto)** y acepta. El permiso de Gmail que ofrece Google es amplio, pero este script solo lee: no envía, marca ni borra correos.
3. En el registro de abajo salen los movimientos de los últimos 30 días. Compara algunos con tus bancos.

## 4. Activar

1. Elige **activarAvisos** y toca **Ejecutar**. Empieza con los avisos de hoy.
2. Copia la **clave para el atajo de SMS** que aparece en el registro. Es distinta de la clave de tu app.
3. Toca **Implementar › Administrar implementaciones › lápiz › Versión: Nueva versión › Implementar**. No crees una implementación nueva: cambiaría tu URL.

## 5. SMS de DiDi Card en el iPhone

1. Abre **Atajos › Automatización › + › Mensaje**.
2. En **El mensaje contiene** escribe `[DiDi Card]`. Elige **Ejecutar inmediatamente** y toca **Siguiente**.
3. Crea una automatización en blanco y agrega la acción **Obtener contenido de URL**.
4. En URL pega la dirección de tu script, la que termina en `/exec` (la misma que usa la app).
5. Abre las opciones de la acción: **Método: POST** y **Cuerpo de la solicitud: JSON**. Agrega tres campos de **Texto**:

   | Clave | Texto |
   |---|---|
   | `accion` | `sms` |
   | `clave` | la clave del paso 4 |
   | `texto` | la variable **Entrada del atajo** |

6. Guarda. Los nombres pueden variar un poco según tu versión de iOS.

En tu próxima compra con DiDi Card debe aparecer un renglón nuevo en la pestaña `Avisos`.

## Si algo falla

- **La app no muestra avisos:** repite el paso 4.3 y revisa Ajustes (engrane) › Avisos de tus bancos.
- **Un aviso sale como «no se entendió»:** el banco cambió su formato; hay que ajustar `Avisos.gs`.
- **Quieres apagarlo:** ejecuta **desactivarAvisos** y borra la automatización del iPhone.
