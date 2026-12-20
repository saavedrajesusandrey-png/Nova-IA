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
import android.view.MotionEvent
import android.view.View
import com.jesus.batmanassistant.R
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlin.math.sin

/** Estado visual del círculo flotante. */
enum class CircleMode { IDLE, SPEAKING, LISTENING }

/**
 * Círculo flotante en la parte inferior de la pantalla (se dibuja sobre
 * cualquier app mediante WindowManager + TYPE_APPLICATION_OVERLAY).
 *
 * - Sin «recuadro»: la vista mide **todo el espacio de las ondas**, así que
 *   nunca se recortan contra los bordes de la ventana.
 * - Los toques **fuera** del círculo no se consumen (`ACTION_DOWN` → false):
 *   la ventana es invisible y deja pasar el dedo a la app de abajo.
 * - Emblema de murciélago **blanco** (logo_bat.png) sobre el disco negro.
 * - Onda radial animada reactiva al volumen de la voz ([setLevel]).
 */
class BatCircleView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyle: Int = 0
) : View(context, attrs, defStyle) {

    /** Se invoca al tocar el botón "×". */
    var onClose: (() -> Unit)? = null

    /** Se invoca al tocar el centro del círculo (prueba rápida). */
    var onTrigger: (() -> Unit)? = null

    private val density = resources.displayMetrics.density
    private fun dp(v: Float): Float = v * density

    private val circleSize = dp(96f)
    private val bottomInset = dp(34f)   // deja el círculo sobre el borde inferior
    private val wavePad = dp(46f)       // margen para que las ondas NO se recorten

    private var mode = CircleMode.IDLE
    private var level = 0f          // nivel suavizado 0..1 (se dibuja)
    private var levelTarget = 0f    // objetivo externo (voz)
    private var phase = 0f          // fase de la onda

    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val ripplePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val haloPaint = Paint(Paint.ANTI_ALIAS_FLAG)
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

    private val closeRect = RectF()
    private val srcRect = Rect()
    private var shader: Shader? = null

    // ------------------------------------------------------------ animación
    private val frameCallback = object : Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos: Long) {
            if (!isAttachedToWindow) return

            val target = when (mode) {
                CircleMode.IDLE -> 0.06f
                CircleMode.SPEAKING ->
                    0.45f + 0.40f * (0.5f + 0.5f * sin(phase * 7.0).toFloat())
                CircleMode.LISTENING -> levelTarget
            }
            level += (target - level) * 0.18f
            if (mode == CircleMode.LISTENING) levelTarget *= 0.94f
            phase += 0.016f

            invalidate()
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        Choreographer.getInstance().postFrameCallback(frameCallback)
    }

    override fun onDetachedFromWindow() {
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
        val cx = width / 2f
        val cy = wavePad + circleSize / 2f
        val radius = circleSize / 2f - dp(4f)

        // 0) Halo luminoso tipo Siri (respira según el modo)
        val haloStrength = when (mode) {
            CircleMode.IDLE -> 0.16f + 0.05f * sin(phase * 2.2).toFloat()
            CircleMode.SPEAKING -> 0.55f + 0.25f * sin(phase * 6.0).toFloat()
            CircleMode.LISTENING -> 0.40f + 0.45f * level
        }
        val haloR = radius * (1.75f + 0.10f * sin(phase * 2.2).toFloat())
        val accent = Color.parseColor("#F5C518")
        haloPaint.shader = RadialGradient(
            cx, cy, haloR,
            intArrayOf(
                withAlpha(accent, (haloStrength * 150).toInt()),
                withAlpha(accent, (haloStrength * 45).toInt()),
                Color.TRANSPARENT
            ),
            floatArrayOf(0f, 0.55f, 1f),
            Shader.TileMode.CLAMP
        )
        canvas.drawCircle(cx, cy, haloR, haloPaint)
        haloPaint.shader = null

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
            ripplePaint.color = Color.parseColor("#F5C518")
            ripplePaint.alpha = ((1f - t) * amplitude * 255).toInt().coerceIn(0, 255)
            canvas.drawCircle(cx, cy, rr, ripplePaint)
        }

        // 2) Círculo principal (disco casi negro)
        val r = radius + level * dp(4f)
        if (shader == null) {
            shader = RadialGradient(
                cx - r * 0.3f, cy - r * 0.35f, r * 1.4f,
                intArrayOf(Color.parseColor("#1B1B22"), Color.parseColor("#0A0A0D")),
                null, Shader.TileMode.CLAMP
            )
        }
        fillPaint.shader = shader
        canvas.drawCircle(cx, cy, r, fillPaint)

        borderPaint.color = Color.parseColor("#F5C518")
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

        // 4) Botón de cierre discreto
        val closeR = dp(9f)
        val ccx = cx + r * 0.74f
        val ccy = cy - r * 0.74f
        closeRect.set(ccx - closeR, ccy - closeR, ccx + closeR, ccy + closeR)
        canvas.drawCircle(ccx, ccy, closeR, closeBgPaint)
        canvas.drawLine(ccx - dp(3f), ccy - dp(3f), ccx + dp(3f), ccy + dp(3f), closeIconPaint)
        canvas.drawLine(ccx + dp(3f), ccy - dp(3f), ccx - dp(3f), ccy + dp(3f), closeIconPaint)
    }

    // ------------------------------------------------------------ toques
    private var downX = 0f
    private var downY = 0f

    private fun circleCenterX(): Float = width / 2f
    private fun circleCenterY(): Float = wavePad + circleSize / 2f
    private fun circleRadius(): Float = circleSize / 2f - dp(4f)

    /** Color con opacidad 0..255 (0 = transparente). */
    private fun withAlpha(color: Int, alpha: Int): Int =
        (alpha.coerceIn(0, 255) shl 24) or (color and 0x00FFFFFF)

    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                // Fuera del círculo: NO consumimos el toque → la ventana deja
                // pasar el dedo a la app de abajo (sin bloqueos fantasma).
                if (!insideCircle(event.x, event.y)) return false
                downX = event.x
                downY = event.y
                return true
            }
            MotionEvent.ACTION_UP -> {
                if (hypot(downX - event.x, downY - event.y) > dp(24f)) return true

                val ccx = circleCenterX() + circleRadius() * 0.74f
                val ccy = circleCenterY() - circleRadius() * 0.74f
                if (hypot(event.x - ccx, event.y - ccy) <= dp(12f)) {
                    onClose?.invoke()
                    return true
                }
                if (insideCircle(event.x, event.y)) {
                    onTrigger?.invoke()
                    return true
                }
            }
        }
        return super.onTouchEvent(event)
    }

    private fun insideCircle(x: Float, y: Float): Boolean =
        hypot(x - circleCenterX(), y - circleCenterY()) <= circleRadius() + dp(8f)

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
