package com.jesus.batmanassistant.overlay

import android.content.Context
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import kotlin.math.hypot
import kotlin.math.roundToInt

/**
 * Ventana de toques del círculo (pequeña, del tamaño del propio círculo).
 *
 * Se usa junto a [BatCircleView] (que va en una ventana FLAG_NOT_TOUCHABLE):
 * así el dibujo puede ser grande —para que las ondas no se recorten— mientras
 * que **el área que intercepta toques es mínima** y la app de abajo sigue
 * siendo usable en todo lo demás.
 *
 * La alineación está garantizada por [CircleSpec]: ambas ventanas usan
 * Gravity.BOTTOM + CENTER_HORIZONTAL, la visual deja el círculo a
 * `BOTTOM_INSET + CIRCLE/2` del borde inferior, y esta ventana se eleva
 * `BOTTOM_INSET` con `LayoutParams.y`, quedando el centro en el mismo punto.
 */
class CircleTouchView @JvmOverloads constructor(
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

    private val circleSize = dp(CircleSpec.CIRCLE_DP)
    private val radius = circleSize / 2f - dp(4f)

    private var downX = 0f
    private var downY = 0f

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        // Cuadrado exacto del círculo: la ventana no tapa nada más.
        val w = circleSize.roundToInt()
        setMeasuredDimension(w, w)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                // Fuera del círculo: no consumimos → el toque sigue de largo
                // hacia la app de abajo.
                if (!insideCircle(event.x, event.y)) return false
                downX = event.x
                downY = event.y
                return true
            }
            MotionEvent.ACTION_UP -> {
                // Ignora si hubo arrastre (scroll de la app de abajo)
                if (hypot(downX - event.x, downY - event.y) > dp(24f)) return true

                val cx = width / 2f
                val cy = height / 2f
                val off = radius * CircleSpec.CLOSE_FACTOR
                val ccx = cx + off
                val ccy = cy - off
                if (hypot(event.x - ccx, event.y - ccy) <= dp(13f)) {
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
        hypot(x - width / 2f, y - height / 2f) <= radius + dp(8f)
}
