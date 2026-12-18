package com.jesus.batmanassistant.overlay

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.util.AttributeSet
import android.view.Choreographer
import android.view.MotionEvent
import android.view.View
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlin.math.sin

/** Estado visual del círculo flotante. */
enum class CircleMode { IDLE, SPEAKING, LISTENING }

/**
 * Círculo flotante en la parte inferior de la pantalla (se dibuja sobre
 * cualquier app mediante WindowManager + TYPE_APPLICATION_OVERLAY).
 *
 * - Onda radial animada, reactiva al volumen de la voz ([setLevel] con el RMS
 *   que entrega `SpeechRecognizer.onRmsChanged`) y al ritmo del TTS.
 * - Emblema geométrico de murciélago minimalista en el centro.
 * - Zona de cierre discreta (arriba a la derecha) y toda la zona central
 *   dispara la prueba manual ([onTrigger]).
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

    private var mode = CircleMode.IDLE
    private var level = 0f          // nivel suavizado 0..1 (se dibuja)
    private var levelTarget = 0f    // objetivo externo (voz)
    private var phase = 0f          // fase de la onda

    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val ripplePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val batPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#F5C518")
        style = Paint.Style.FILL
    }
    private val closeBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#121217")
    }
    private val closeIconPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#8B8B97")
        style = Paint.Style.STROKE
        strokeWidth = dp(1.4f)
    }

    private val batPath = Path()
    private val closeRect = RectF()
    private var shader: Shader? = null

    /** Puntos normalizados (-1..1) del murciélago geométrico. */
    private val batPoints = floatArrayOf(
        -1.00f, 0.34f,
        -0.56f, -0.02f,
        -0.78f, -0.46f,
        -0.30f, -0.24f,
        -0.13f, -0.58f,
        0.00f, -0.32f,
        0.13f, -0.58f,
        0.30f, -0.24f,
        0.78f, -0.46f,
        0.56f, -0.02f,
        1.00f, 0.34f,
        0.44f, 0.28f,
        0.00f, 0.56f,
        -0.44f, 0.28f
    )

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
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = circleSize.roundToInt()
        setMeasuredDimension(w, (circleSize + bottomInset).roundToInt())
    }

    // ------------------------------------------------------------ dibujo
    override fun onDraw(canvas: Canvas) {
        val cx = width / 2f
        val cy = (height - bottomInset) / 2f
        val radius = circleSize / 2f - dp(4f)

        // 1) Ondas radiales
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
            val rr = radius + t * dp(26f) + level * dp(10f)
            ripplePaint.strokeWidth = dp(0.6f) + dp(1.6f) * (1f - t)
            ripplePaint.color = Color.parseColor("#F5C518")
            ripplePaint.alpha = ((1f - t) * amplitude * 255).toInt().coerceIn(0, 255)
            canvas.drawCircle(cx, cy, rr, ripplePaint)
        }

        // 2) Círculo principal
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

        // 3) Emblema de murciélago
        buildBat(cx, cy, r * 0.62f)
        batPaint.alpha = if (mode == CircleMode.IDLE) 205 else 255
        canvas.drawPath(batPath, batPaint)

        // 4) Botón de cierre discreto
        val closeR = dp(9f)
        val ccx = cx + r * 0.74f
        val ccy = cy - r * 0.74f
        closeRect.set(ccx - closeR, ccy - closeR, ccx + closeR, ccy + closeR)
        canvas.drawCircle(ccx, ccy, closeR, closeBgPaint)
        canvas.drawLine(ccx - dp(3f), ccy - dp(3f), ccx + dp(3f), ccy + dp(3f), closeIconPaint)
        canvas.drawLine(ccx + dp(3f), ccy - dp(3f), ccx - dp(3f), ccy + dp(3f), closeIconPaint)
    }

    private fun buildBat(cx: Float, cy: Float, scale: Float) {
        batPath.rewind()
        var i = 0
        while (i < batPoints.size) {
            val x = cx + batPoints[i] * scale
            val y = cy + batPoints[i + 1] * scale
            if (i == 0) batPath.moveTo(x, y) else batPath.lineTo(x, y)
            i += 2
        }
        batPath.close()
    }

    // ------------------------------------------------------------ toques
    private var downX = 0f
    private var downY = 0f

    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = event.x
                downY = event.y
                return true
            }
            MotionEvent.ACTION_UP -> {
                // Ignora si hubo arrastre (scroll de la app de abajo)
                if (hypot(downX - event.x, downY - event.y) > dp(24f)) return true

                val cx = width / 2f
                val cy = (height - bottomInset) / 2f
                val radius = circleSize / 2f - dp(4f)

                val ccx = cx + radius * 0.74f
                val ccy = cy - radius * 0.74f
                if (hypot(event.x - ccx, event.y - ccy) <= dp(12f)) {
                    onClose?.invoke()
                    return true
                }
                if (hypot(event.x - cx, event.y - cy) <= radius + dp(8f)) {
                    onTrigger?.invoke()
                    return true
                }
            }
        }
        return super.onTouchEvent(event)
    }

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
