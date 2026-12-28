package com.jesus.batmanassistant.voice

import android.util.Base64
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.sqrt

/**
 * Huella de voz («voiceprint») 100 % en el dispositivo: convierte un tramo de
 * audio en un vector de [DIM] números que describe **cómo suena** quien habla
 * (la forma de su tracto vocal, no las palabras que dice).
 *
 * Es lo que hace que «Oye Batman» solo responda a **tu voz**:
 *
 *  - **Registro**: solo vos lo creás con el botón «Recordar mi voz» de
 *    Ajustes (5 segundos hablando); hasta entonces, con «solo mi voz»
 *    encendido el asistente no se activa para nadie.
 *  - **Después**: cada intento se compara con la registrada por similitud de
 *    coseno; si habla otra persona y la similitud baja de [MIN_SIMILARITY],
 *    el asistente no se activa (ni vibra ni habla).
 *
 * Cómo se arma (todo offline, sin modelos ni internet):
 * FFT de 512 puntos → 26 bandas mel → 13 coeficientes coseno (sin el de
 * nivel, así importa la **forma** de la voz y no el volumen) → se guarda la
 * media y la desviación de esos coeficientes a lo largo de la frase.
 */
object VoicePrint {

    /** Bandas de energía mel por cuadro. */
    const val BANDS = 26

    /** Coeficientes coseno que se conservan (sin c0: no importa el volumen). */
    const val COEFS = 13

    /** Tamaño final de la huella: media (13) + desviación (13). */
    const val DIM = COEFS * 2

    /** Similitud mínima (coseno) con la voz ya registrada. */
    const val MIN_SIMILARITY = 0.90f

    /**
     * Similitud a partir de la cual la lectura **afina** la huella guardada.
     * Solo las lecturas muy parecidas actualizan el registro: así una voz
     * parecida pero ajena nunca "empuja" la huella hacia ella.
     */
    const val ADAPT_SIMILARITY = 0.93f

    private const val SAMPLE_RATE = 16_000
    private const val FRAME = 512        // 32 ms por cuadro
    private const val HOP = 256          // 16 ms de salto entre cuadros
    private const val MIN_FRAMES = 15    // ~0,24 s de voz para poder comparar
    private const val MIN_PEAK_DB = -50f // sin voz real no se arma huella
    private const val SPAN_DB = 25f      // se ignoran los cuadros 25 dB más bajos
    private const val EPS = 1e-6

    /** Ventana de Hamming (suaviza los bordes de cada cuadro). */
    private val window = FloatArray(FRAME) { i ->
        (0.54 - 0.46 * cos(2.0 * Math.PI * i / (FRAME - 1))).toFloat()
    }

    /** Filtros mel (26 bandas entre 80 Hz y 7600 Hz), calculados una vez. */
    private val filters: Array<FloatArray> by lazy { buildFilters() }

    /** Matriz de la transformada coseno (k = 1..13, se salta el cero). */
    private val dct: Array<FloatArray> = Array(COEFS) { k ->
        FloatArray(BANDS) { n ->
            Math.cos(Math.PI * (k + 1) * (n + 0.5) / BANDS).toFloat()
        }
    }

    // ------------------------------------------------------------ extracción

    /**
     * Extrae la huella de un tramo de PCM 16 bits mono a 16 kHz.
     * Devuelve `null` si hay muy poco audio o casi no hay voz.
     *
     * @param minFrames cuadros de voz mínimos (por defecto [MIN_FRAMES];
     *        la puerta de voz pide más para no juzgar por migajas de audio).
     */
    fun extract(pcm: ByteArray, minFrames: Int = MIN_FRAMES): FloatArray? {
        val samples = pcm.size / 2
        if (samples < FRAME) return null

        // bytes → muestras con signo
        val audio = FloatArray(samples)
        for (i in 0 until samples) {
            val lo = pcm[i * 2].toInt() and 0xFF
            val hi = pcm[i * 2 + 1].toInt()
            audio[i] = ((hi shl 8) or lo).toShort().toFloat()
        }

        val frames = 1 + (samples - FRAME) / HOP
        if (frames < minFrames) return null

        // Energía de cada cuadro: con ella se descarta el silencio y el ruido
        // de fondo, y solo se compara la parte donde hubo voz.
        val db = FloatArray(frames)
        var peak = Float.NEGATIVE_INFINITY
        for (f in 0 until frames) {
            val off = f * HOP
            var energy = 0.0
            for (i in 0 until FRAME) {
                val s = audio[off + i]
                energy += s * s
            }
            db[f] = (20.0 * log10(sqrt(energy / FRAME) + EPS)).toFloat()
            if (db[f] > peak) peak = db[f]
        }
        if (peak < MIN_PEAK_DB) return null

        // Piso de energía ROBUSTO: si se usa el pico (máximo), un golpe o
        // un pico de TV en la ventana sube el pico y "corta" la voz real,
        // con lo que no quedan cuadros suficientes y la puerta devuelve
        // «sin voz» (falsos negativos del dueño). Se usa el percentil 90
        // como referencia y, si aun así quedan pocos cuadros, se relaja.
        val sorted = db.sorted()
        val p90 = sorted[((sorted.size - 1) * 9) / 10]
        val p75 = sorted[((sorted.size - 1) * 3) / 4]
        val p50 = sorted[sorted.size / 2]

        val sum = FloatArray(COEFS)
        val sumSq = FloatArray(COEFS)
        var used = 0
        for (floor in floatArrayOf(p90 - SPAN_DB, p75 - SPAN_DB, p50)) {
            java.util.Arrays.fill(sum, 0f)
            java.util.Arrays.fill(sumSq, 0f)
            used = accumulate(audio, frames, db, floor, sum, sumSq)
            if (used >= minFrames) break
        }
        if (used < minFrames) return null

        // Media (timbre promedio) + desviación (cómo cambia al hablar)
        val mean = FloatArray(COEFS) { sum[it] / used }
        val deviation = FloatArray(COEFS) {
            val variance = sumSq[it] / used - mean[it] * mean[it]
            if (variance > 0f) sqrt(variance) else 0f
        }
        val unitMean = normalize(mean) ?: return null
        val unitDev = normalize(deviation) ?: FloatArray(COEFS)

        // La media pesa el doble que la desviación: aporta signal sin meter
        // demasiado ruido (la desviación varía más entre una frase y otra).
        val combined = FloatArray(DIM) { i ->
            if (i < COEFS) unitMean[i] else 0.5f * unitDev[i - COEFS]
        }
        return normalize(combined)
    }

    /**
     * Acumula media y suma de cuadrados de los coeficientes de los cuadros
     * con energía ≥ [floor]. Devuelve cuántos cuadros se usaron.
     */
    private fun accumulate(
        audio: FloatArray,
        frames: Int,
        db: FloatArray,
        floor: Float,
        sum: FloatArray,
        sumSq: FloatArray
    ): Int {
        val mel = FloatArray(BANDS)
        val re = FloatArray(FRAME)
        val im = FloatArray(FRAME)
        val scratch = FloatArray(FRAME)
        var used = 0
        for (f in 0 until frames) {
            if (db[f] < floor) continue
            val off = f * HOP

            // Preénfasis + ventana de Hamming
            var prev = if (off > 0) audio[off - 1] else audio[off]
            for (i in 0 until FRAME) {
                val s = audio[off + i]
                scratch[i] = (s - 0.97f * prev) * window[i]
                prev = s
            }
            System.arraycopy(scratch, 0, re, 0, FRAME)
            java.util.Arrays.fill(im, 0f)
            fft(re, im)

            // Energía en cada banda mel (logaritmo: así lo percibe el oído)
            for (m in 0 until BANDS) {
                val w = filters[m]
                var power = 0.0
                for (b in w.indices) {
                    val weight = w[b]
                    if (weight != 0f) {
                        power += weight * (re[b] * re[b] + im[b] * im[b])
                    }
                }
                mel[m] = ln(power + EPS).toFloat()
            }

            // 13 coeficientes coseno: describen la forma de la voz
            for (k in 0 until COEFS) {
                var coefficient = 0f
                val row = dct[k]
                for (n in 0 until BANDS) coefficient += mel[n] * row[n]
                sum[k] += coefficient
                sumSq[k] += coefficient * coefficient
            }
            used++
        }
        return used
    }

    /** Similitud de coseno entre dos huellas (1 = misma voz, 0 = nada que ver). */
    fun similarity(a: FloatArray, b: FloatArray): Float {
        if (a.size != b.size || a.isEmpty()) return 0f
        var dot = 0.0
        for (i in a.indices) dot += a[i] * b[i]
        val na = sqrt(a.fold(0.0) { s, v -> s + v * v })
        val nb = sqrt(b.fold(0.0) { s, v -> s + v * v })
        if (na < EPS || nb < EPS) return 0f
        return (dot / (na * nb)).toFloat()
    }

    /**
     * Actualiza la huella registrada con una lectura nueva del mismo dueño
     * (promedio suave): con el tiempo se vuelve más fiel a tu voz sin dejar
     * entrar la de otros. [weight] es cuánto pesa la lectura nueva.
     */
    fun adapt(stored: FloatArray, fresh: FloatArray, weight: Float): FloatArray {
        if (stored.size != fresh.size) return stored
        val w = weight.coerceIn(0f, 1f)
        val mixed = FloatArray(stored.size) { stored[it] * (1f - w) + fresh[it] * w }
        return normalize(mixed) ?: stored
    }

    // ---------------------------------------------------------- persistencia

    /** Guarda la huella en texto (base64) para meterla en preferencias. */
    fun encode(values: FloatArray): String {
        val buffer = ByteBuffer.allocate(values.size * 4).order(ByteOrder.LITTLE_ENDIAN)
        values.forEach { buffer.putFloat(it) }
        return Base64.encodeToString(buffer.array(), Base64.NO_WRAP)
    }

    /** Lee una huella guardada; devuelve `null` si está vacía o dañada. */
    fun decode(text: String): FloatArray? {
        if (text.isBlank()) return null
        return try {
            val bytes = Base64.decode(text, Base64.DEFAULT)
            if (bytes.size != DIM * 4) return null
            val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            FloatArray(DIM) { buffer.float }
        } catch (t: Throwable) {
            null
        }
    }

    // ------------------------------------------------------------ utilidades

    private fun normalize(values: FloatArray): FloatArray? {
        val norm = sqrt(values.fold(0.0) { s, v -> s + v * v })
        if (norm < EPS) return null
        return FloatArray(values.size) { (values[it] / norm).toFloat() }
    }

    /** FFT radix-2 in-place (512 puntos) sobre arreglos real/imaginario. */
    private fun fft(re: FloatArray, im: FloatArray) {
        val n = re.size
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while (j and bit != 0) {
                j = j xor bit
                bit = bit shr 1
            }
            j = j or bit
            if (i < j) {
                var t = re[i]; re[i] = re[j]; re[j] = t
                t = im[i]; im[i] = im[j]; im[j] = t
            }
        }

        var len = 2
        while (len <= n) {
            val angle = -2.0 * Math.PI / len
            val wRe = Math.cos(angle).toFloat()
            val wIm = Math.sin(angle).toFloat()
            val half = len shr 1
            var start = 0
            while (start < n) {
                var curRe = 1f
                var curIm = 0f
                for (k in 0 until half) {
                    val i1 = start + k
                    val i2 = i1 + half
                    val uRe = re[i1]
                    val uIm = im[i1]
                    val vRe = re[i2] * curRe - im[i2] * curIm
                    val vIm = re[i2] * curIm + im[i2] * curRe
                    re[i1] = uRe + vRe
                    im[i1] = uIm + vIm
                    re[i2] = uRe - vRe
                    im[i2] = uIm - vIm
                    val nextRe = curRe * wRe - curIm * wIm
                    curIm = curRe * wIm + curIm * wRe
                    curRe = nextRe
                }
                start += len
            }
            len = len shl 1
        }
    }

    /** 26 filtros triangulares repartidos en escala mel. */
    private fun buildFilters(): Array<FloatArray> {
        val bins = FRAME / 2 + 1
        val binHz = SAMPLE_RATE.toFloat() / FRAME

        fun toMel(hz: Float): Float =
            (2595.0 * log10(1.0 + hz / 700.0)).toFloat()

        fun toHz(mel: Float): Float =
            (700.0 * (Math.pow(10.0, mel / 2595.0) - 1.0)).toFloat()

        val low = toMel(80f)
        val high = toMel(7600f)
        val points = FloatArray(BANDS + 2) { i -> toHz(low + (high - low) * i / (BANDS + 1)) }

        return Array(BANDS) { m ->
            val b0 = (points[m] / binHz).toInt().coerceIn(0, bins - 1)
            val b1 = (points[m + 1] / binHz).toInt().coerceIn(0, bins - 1)
            val b2 = (points[m + 2] / binHz).toInt().coerceIn(0, bins - 1)
            FloatArray(bins) { b ->
                when {
                    b0 < b1 && b in b0..b1 -> (b - b0).toFloat() / (b1 - b0)
                    b1 < b2 && b in b1..b2 -> (b2 - b).toFloat() / (b2 - b1)
                    else -> 0f
                }
            }
        }
    }
}
