package com.jesus.batmanassistant.voice

import java.util.Calendar
import java.util.Random

/**
 * Saludos nuevos, variados e interactivos: cambian según la hora del día y
 * siempre terminan invitando a dar una orden (nada de frases mecánicas).
 */
object Greetings {

    private val random = Random()

    private val morning = listOf(
        "Buenos días, señor Jesús. Dígame, estoy escuchando.",
        "Buenos días. Para servirle, señor Jesús. ¿Qué necesita?",
        "Ya estoy despierto, señor Jesús. Adelante con su orden."
    )

    private val afternoon = listOf(
        "Buenas tardes, señor Jesús. Estoy a sus órdenes. Dígame.",
        "Para servirle, señor Jesús. ¿En qué lo ayudo esta tarde?",
        "Aquí estoy, señor Jesús. ¿Qué necesita?"
    )

    private val night = listOf(
        "Buenas noches, señor Jesús. Estoy escuchando. Dígame.",
        "Buenas noches. Para servirle, señor Jesús. ¿Qué le traigo?",
        "A sus órdenes esta noche, señor Jesús. Adelante."
    )

    /** Saludo al activar el asistente (selección aleatoria por momento del día). */
    fun next(): String {
        val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        val pool = when (hour) {
            in 5..11 -> morning
            in 12..18 -> afternoon
            else -> night
        }
        return pool[random.nextInt(pool.size)]
    }

    /** Respuesta corta y variada cuando el usuario saluda. */
    fun reply(): String {
        val options = listOf(
            "A sus órdenes, señor Jesús. ¿Qué necesita?",
            "Para servirle. Adelante con su orden.",
            "Estoy aquí, señor Jesús. Dígame."
        )
        return options[random.nextInt(options.size)]
    }
}
