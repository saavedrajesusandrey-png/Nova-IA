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
        "Buenos días, señor Jesús. Dígame.",
        "Buenos días. Adelante, señor.",
        "Estoy escuchando, señor Jesús."
    )

    private val afternoon = listOf(
        "Buenas tardes, señor Jesús. Dígame.",
        "Aquí estoy. Adelante, señor.",
        "A sus órdenes. ¿Qué necesita?"
    )

    private val night = listOf(
        "Buenas noches, señor Jesús. Dígame.",
        "Estoy escuchando. Adelante, señor.",
        "A sus órdenes esta noche. ¿Qué le traigo?"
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
            "A sus órdenes. ¿Qué necesita?",
            "Estoy aquí. Dígame.",
            "Adelante, señor."
        )
        return options[random.nextInt(options.size)]
    }
}
