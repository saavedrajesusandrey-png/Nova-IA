package com.jesus.batmanassistant.overlay

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.util.AttributeSet
import android.view.Choreographer
import android.view.View
import com.jesus.batmanassistant.R
import kotlin.math.roundToInt
import kotlin.math.sin

/** Estado visual del círculo flotante. */
enum class CircleMode { IDLE, SPEAKING, LISTENING }

/**
 * Geometría compartida entre la vista visual ([BatCircleView]) y la ventana
 * de toques ([CircleTouchView]). Ambas usan estas mismas constantes para que
 * el círculo dibujado y el área tocable queden **exactamente alineados**.
 */
object CircleSpec {
    /** Diámetro del círculo (dp). */
    const val CIRCLE_DP = 96f

    /** Elevación del círculo sobre el borde inferior (dp). */
    const val BOTTOM_INSET_DP = 40f

    /** Margen de la ventana visual para que ondas y halo no se recorten (dp). */
    const val WAVE_PAD_DP = 50f

    /** Botón «×»: fracción del radio, medido en cada eje (queda dentro). */
    const val CLOSE_FACTOR = 0.52f

    /** Radio del botón «×» (dp). */
    const val CLOSE_RADIUS_DP = 9f
}

/**
 * Círculo flotante **solo visual** (ventana con FLAG_NOT_TOUCHABLE):
 *
 * - Dibuja halo luminoso tipo Siri, ondas radiales, disco negro y el emblema
 *   blanco. Como la ventana no recibe toques, **nunca bloquea** la app de
 *   abajo; los toques los maneja [CircleTouchView] en una ventana aparte.
 * - La vista mide **todo el área de ondas/halo**: nada se recorta.
 * - El logotipo es `logo_bat.png` (murciélago blanco, dibujado a alta resolución).
 */
class BatCircleView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyle: Int = 0
) : View(context, attrs, defStyle) {

    private val density = resources.displayMetrics.density
    private fun dp(v: Float): Float = v * density

    private val circleSize = dp(CircleSpec.CIRCLE_DP)
    private val bottomInset = dp(CircleSpec.BOTTOM_INSET_DP)
    private val wavePad = dp(CircleSpec.WAVE_PAD_DP)

    private var mode = CircleMode.IDLE
    private var level = 0f          // nivel suavizado 0..1 (se dibuja)
    private var levelTarget = 0f    // objetivo externo (voz)
    private var phase = 0f          // fase de la animación

    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val ripplePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val haloPaint = Paint(Paint.ANTI_ALIAS_FLAG)

    /** Pinturas del botón «×»: creadas una sola vez (no por cada cuadro). */
    private val closeBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#121217")
    }
    private val closeIconPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#8B8B97")
        style = Paint.Style.STROKE
        strokeWidth = dp(1.4f)
    }

    /** Logo blanco (murciélago) cargado una sola vez. */
    private val batBitmap: Bitmap? = try {
        BitmapFactory.decodeResource(resources, R.drawable.logo_bat)
    } catch (_: Throwable) {
        null
    }
    private val batPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { isFilterBitmap = true }

    private val srcRect = Rect()

    /** Shader del halo: se construye una sola vez (sin asignaciones por frame). */
    private var haloShader: Shader? = null
    private var mainShader: Shader? = null

    // ------------------------------------------------------------ animación
    private var lastFrameNanos = 0L

    /**
     * true mientras el bucle de cuadros está encendido. Con el círculo
     * oculto (modo discreto + reposo) el bucle se corta para no gastar
     * batería dibujando algo que nadie ve, y se reanuda solo en [onDraw]
     * en cuanto vuelve a verse.
     */
    private var animating = false

    private val frameCallback = object : Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos: Long) {
            if (!isAttachedToWindow || visibility != VISIBLE) {
                // Oculto o desprendido: se corta el bucle (sin cuadros que
                // nadie va a ver) y se limpia el reloj para reanudar suave.
                animating = false
                lastFrameNanos = 0L
                return
            }

            // Delta real entre cuadros: en pantallas de 90/120 Hz la animación
            // debe ir al mismo ritmo que en 60 Hz (si no, se duplica de velocidad).
            val dt = if (lastFrameNanos == 0L) {
                0.016f
            } else {
                ((frameTimeNanos - lastFrameNanos) / 1_000_000_000f).coerceIn(0f, 0.05f)
            }
            lastFrameNanos = frameTimeNanos

            val target = when (mode) {
                CircleMode.IDLE -> 0.06f
                CircleMode.SPEAKING ->
                    0.45f + 0.40f * (0.5f + 0.5f * sin(phase * 7.0).toFloat())
                CircleMode.LISTENING -> levelTarget
            }
            level += (target - level) * (1f - Math.pow(0.82, (dt * 60.0)).toFloat())
            if (mode == CircleMode.LISTENING) levelTarget *= Math.pow(0.94, (dt * 60.0)).toFloat()
            phase += dt

            invalidate()
            animating = true
            if (mode == CircleMode.IDLE) {
                // Reposo: la respiración es lenta → un cuadro cada 120 ms
                // alcanza para que se vea suave. Con el círculo visible todo
                // el día, dibujar a 60 fps gastaba batería y GPU por nada.
                Choreographer.getInstance().postFrameCallbackDelayed(this, 120)
            } else {
                Choreographer.getInstance().postFrameCallback(this)
            }
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        animating = true
        Choreographer.getInstance().postFrameCallback(frameCallback)
    }

    override fun onDetachedFromWindow() {
        animating = false
        Choreographer.getInstance().removeFrameCallback(frameCallback)
        super.onDetachedFromWindow()
    }

    // ------------------------------------------------------------ medidas
    // La ventana mide TODO el área de las ondas (círculo + margen): así el
    // WindowManager no recorta nada y no se ve ningún recuadro.
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = (circleSize + wavePad * 2).roundToInt()
        val h = (wavePad + circleSize + bottomInset).roundToInt()
        setMeasuredDimension(w, h)
    }

    // ------------------------------------------------------------ dibujo
    override fun onDraw(canvas: Canvas) {
        // Se pinta → el círculo está a la vista: si el bucle de animación
        // quedó cortado (estaba oculto), se reanuda acá, sin tocar nada más.
        if (!animating && isAttachedToWindow) {
            animating = true
            lastFrameNanos = 0L
            Choreographer.getInstance().postFrameCallback(frameCallback)
        }

        val cx = width / 2f
        val cy = wavePad + circleSize / 2f
        val radius = circleSize / 2f - dp(4f)
        val accent = Color.parseColor("#F5C518")

        // 0) Halo luminoso tipo Siri: radio fijo (se crea una sola vez) y
        //    respira cambiando solo la opacidad → cero asignaciones por frame.
        val haloR = radius * 1.85f
        if (haloShader == null) {
            haloShader = RadialGradient(
                cx, cy, haloR,
                intArrayOf(
                    withAlpha(accent, 190),
                    withAlpha(accent, 70),
                    Color.TRANSPARENT
                ),
                floatArrayOf(0f, 0.55f, 1f),
                Shader.TileMode.CLAMP
            )
        }
        val haloStrength = when (mode) {
            CircleMode.IDLE -> 0.18f + 0.06f * sin(phase * 2.2).toFloat()
            CircleMode.SPEAKING -> 0.62f + 0.26f * sin(phase * 6.0).toFloat()
            CircleMode.LISTENING -> 0.45f + 0.45f * level
        }
        haloPaint.shader = haloShader
        haloPaint.alpha = (haloStrength.coerceIn(0f, 1f) * 255).toInt()
        canvas.drawCircle(cx, cy, haloR, haloPaint)
        haloPaint.alpha = 255

        // 1) Ondas radiales (caben completas dentro del margen)
        val amplitude = when (mode) {
            CircleMode.IDLE -> 0.10f
            CircleMode.SPEAKING -> 0.55f
            CircleMode.LISTENING -> 0.28f + level * 0.6f
        }
        val speed = when (mode) {
            CircleMode.IDLE -> 0.35f
            CircleMode.SPEAKING -> 1.5f
            CircleMode.LISTENING -> 1.1f
        }
        for (i in 0 until 3) {
            val t = (phase * speed + i / 3f) % 1f
            val rr = radius + t * dp(30f) + level * dp(8f)
            ripplePaint.strokeWidth = dp(0.6f) + dp(1.6f) * (1f - t)
            ripplePaint.color = accent
            ripplePaint.alpha = ((1f - t) * amplitude * 255).toInt().coerceIn(0, 255)
            canvas.drawCircle(cx, cy, rr, ripplePaint)
        }

        // 2) Círculo principal (disco casi negro)
        val r = radius + level * dp(4f)
        if (mainShader == null) {
            // Se construye con el radio base (constante): así el brillo queda
            // idéntico en todos los frames y no se crea un shader por cuadro.
            mainShader = RadialGradient(
                cx - radius * 0.3f, cy - radius * 0.35f, radius * 1.4f,
                intArrayOf(Color.parseColor("#1B1B22"), Color.parseColor("#0A0A0D")),
                null, Shader.TileMode.CLAMP
            )
        }
        fillPaint.shader = mainShader
        canvas.drawCircle(cx, cy, r, fillPaint)

        borderPaint.color = accent
        borderPaint.alpha = when (mode) {
            CircleMode.IDLE -> 95
            CircleMode.SPEAKING -> 235
            CircleMode.LISTENING -> (150 + level * 90).toInt().coerceIn(0, 255)
        }
        borderPaint.strokeWidth = dp(2f)
        canvas.drawCircle(cx, cy, r, borderPaint)

        // 3) Emblema blanco (logo realista)
        val bmp = batBitmap
        if (bmp != null && !bmp.isRecycled) {
            val bw = r * 1.24f
            val bh = bw * bmp.height / bmp.width
            srcRect.set(0, 0, bmp.width, bmp.height)
            batPaint.alpha = if (mode == CircleMode.IDLE) 225 else 255
            canvas.drawBitmap(
                bmp, srcRect,
                RectF(cx - bw / 2f, cy - bh / 2f, cx + bw / 2f, cy + bh / 2f),
                batPaint
            )
        }

        // 4) Botón de cierre «×» (dentro del círculo, para que la ventana de
        //    toques pueda ser pequeña y no tape nada de la app de abajo)
        val closeR = dp(CircleSpec.CLOSE_RADIUS_DP)
        val off = r * CircleSpec.CLOSE_FACTOR
        val ccx = cx + off
        val ccy = cy - off
        canvas.drawCircle(ccx, ccy, closeR, closeBgPaint)
        canvas.drawLine(ccx - dp(3f), ccy - dp(3f), ccx + dp(3f), ccy + dp(3f), closeIconPaint)
        canvas.drawLine(ccx + dp(3f), ccy - dp(3f), ccx - dp(3f), ccy + dp(3f), closeIconPaint)
    }

    /** Color con opacidad 0..255 (0 = transparente). */
    private fun withAlpha(color: Int, alpha: Int): Int =
        (alpha.coerceIn(0, 255) shl 24) or (color and 0x00FFFFFF)

    // ------------------------------------------------------------ API
    fun setMode(newMode: CircleMode) {
        if (mode == newMode) return
        mode = newMode
        if (newMode != CircleMode.LISTENING) levelTarget = 0f
        invalidate()
    }

    /** Nivel de voz 0..1 (se usa solo en modo LISTENING). */
    fun setLevel(value: Float) {
        levelTarget = value.coerceIn(0f, 1f)
    }

    fun currentMode(): CircleMode = mode
}
