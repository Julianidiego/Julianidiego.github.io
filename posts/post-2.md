---
title: "Álgebra lineal sin cajas negras: de las matrices de transformación al procesamiento de imágenes y simulación física"
date: "2026-12-07"
category: "Álgebra lineal"
summary: "Matrices, coordenadas homogéneas y operaciones por píxel como un lenguaje unificador para razonar sobre geometría, imágenes y movimiento."
slug: "post-2"
reading_time: "6 min"
---

Una matriz no es solamente una cuadrícula de números que se multiplica por otra. Es una descripción compacta de una transformación lineal: toma un vector de entrada y produce otro vector de salida respetando suma y multiplicación por escalares. Esta interpretación enlaza sistemas de ecuaciones, geometría, procesamiento de imágenes y simulación. También permite abrir una caja negra habitual en software gráfico: observar exactamente cómo una operación cambia las coordenadas.

## Vectores como estados

En el plano, la posición de un punto puede escribirse como un vector columna \(p = [x, y]^T\). Una matriz \(2 \times 2\) transforma ese estado:

```text
[x']   [a  b] [x]
[y'] = [c  d] [y]
             [ ]
```

Los coeficientes determinan qué ocurre con dos vectores base: \([1,0]^T\) y \([0,1]^T\). Las columnas de la matriz son las imágenes de esos vectores. Si la primera columna apunta a la derecha y la segunda hacia arriba, la transformación conserva los ejes. Si rotan, invierten o se inclinan, el plano cambia de orientación o de forma. La matriz deja de ser una lista opaca: sus columnas muestran el destino de una base.

La rotación de ángulo \(\theta\) alrededor del origen puede expresarse como:

```text
[ cos(θ)  -sin(θ)]
[ sin(θ)   cos(θ)]
```

Aplicar esta transformación a un punto gira su posición, pero no la desplaza a un centro arbitrario. Para rotar alrededor de \(c\), se traslada el punto para que \(c\) coincida con el origen, se rota y se deshace la traslación. En coordenadas homogéneas, traslación, escala y rotación pueden representarse con matrices \(3 \times 3\), y una secuencia de operaciones se compone mediante multiplicación matricial. El orden importa: escalar y luego rotar no siempre equivale a rotar y luego escalar.

## Resolver también es transformar

La eliminación de Gauss-Jordan conecta la geometría con la solución de sistemas lineales. Una matriz aumentada representa simultáneamente coeficientes y términos independientes. Intercambiar filas, multiplicar una fila por un escalar no nulo o sumar a una fila un múltiplo de otra conserva el conjunto de soluciones. El objetivo es llevar la parte de coeficientes a una forma escalonada reducida.

Cada operación elemental corresponde a multiplicar por una matriz elemental. Así, un procedimiento que parece una secuencia de trucos algebraicos puede comprenderse como una transformación reversible del sistema. Si aparece una fila \(0 = b\) con \(b \neq 0\), las restricciones son incompatibles. Si quedan variables libres, hay infinitas soluciones. La forma resultante comunica estructura, no solo una respuesta numérica.

Una implementación didáctica debería mostrar pivotes, permutaciones de filas y operaciones intermedias. Si solo presenta el resultado, oculta la condición numérica central: un pivote muy pequeño puede amplificar errores de redondeo. La eliminación con pivoteo parcial suele intercambiar filas para usar un pivote de mayor magnitud en la columna actual. Es una decisión de estabilidad, no un adorno algorítmico.

## Imágenes: una matriz de números con significado espacial

Una imagen en escala de grises puede modelarse como una función discreta \(I(x,y)\), o como una matriz cuyos valores representan intensidad. Una imagen RGB contiene tres canales asociados a cada píxel: rojo, verde y azul. Multiplicar una imagen por una máscara, promediar vecindades o ajustar canales son transformaciones sobre datos organizados espacialmente.

Una conversión sencilla a luminancia combina canales con pesos distintos. Una aproximación común es \(Y = 0.2126R + 0.7152G + 0.0722B\), basada en la contribución perceptual de los canales en un espacio de color definido. No es una media arbitraria ni una conversión universal para todos los espacios de color. En procesamiento de imágenes, indicar espacio de color, rango y tipo numérico evita resultados ambiguos.

Los filtros lineales aplican un kernel a una vecindad local de cada píxel. Un kernel de desenfoque reparte la contribución de los vecinos; uno de detección de bordes enfatiza cambios de intensidad. En el borde de la imagen, faltan vecinos y el sistema debe decidir cómo completar: repetir el píxel límite, reflejar, rellenar con cero o descartar esa región. Esa decisión modifica el resultado y debe ser visible en una herramienta educativa.

## Simulación 2D: estado, transformación y tiempo

El vuelo de un dron en un plano puede describirse con posición, velocidad y orientación. Si se modela la posición como \(p_t\) y la velocidad como \(v_t\), una actualización elemental usa \(p_{t+\Delta t} = p_t + v_t\Delta t\). Para incorporar aceleración \(a_t\), se actualiza primero la velocidad y luego la posición. Esta integración de Euler es sencilla, pero su error depende del tamaño del paso y de la dinámica simulada.

En una simulación visual, conviene separar el estado físico del dibujo. El estado vive en coordenadas del mundo; una transformación convierte esas coordenadas en píxeles de pantalla. La orientación del vehículo puede aplicarse localmente a sus vértices antes de trasladarlos a la posición actual. Así el objeto gira sobre su propio centro y se mueve sin confundir rotación con traslación.

```js
const nextVelocity = velocity.add(acceleration.scale(deltaTime));
const nextPosition = position.add(nextVelocity.scale(deltaTime));
```

La estructura anterior expresa intención, no una implementación numérica completa: habría que definir representación, unidades, límites y estrategia para pasos variables. Si el intervalo entre cuadros aumenta bruscamente, integrar una vez con un \(\Delta t\) grande puede desestabilizar la simulación. Un paso fijo con acumulador suele hacer el comportamiento más reproducible.

## Diseñar una explicación verificable

Un proyecto visual de álgebra debe exponer entradas, unidades y resultado. Para una transformación de coordenadas, debería poder inspeccionarse la matriz; para un filtro, el kernel y su regla de borde; para Gauss-Jordan, el orden de las operaciones; para una trayectoria, el estado por paso. Una gráfica bonita no demuestra que la operación sea correcta.

Pruebas pequeñas ayudan a fijar invariantes: rotar por cero conserva un vector; rotar por un cuarto de vuelta intercambia ejes con signo; una transformación seguida de su inversa recupera el punto dentro de tolerancia; resolver un sistema devuelve valores que satisfacen las ecuaciones originales. Para procesamiento de imágenes, una matriz constante debería permanecer constante bajo un filtro normalizado, salvo efectos definidos en los bordes.

El álgebra lineal es una interfaz entre representaciones. La misma multiplicación puede modelar una transformación geométrica, una combinación de canales o una operación sobre un sistema de ecuaciones. Entender qué representa cada entrada y qué invariantes deben conservarse permite usar bibliotecas numéricas con criterio, en vez de aceptar sus resultados como magia.

### Fuentes para continuar

- Gilbert Strang, *Introduction to Linear Algebra*, Wellesley-Cambridge Press.
- Richard Szeliski, *Computer Vision: Algorithms and Applications*, [edición en línea](https://szeliski.org/Book/).
- Thomas D. Rossing, *Mathematical Techniques for Engineers and Scientists*, para métodos numéricos e integración.
