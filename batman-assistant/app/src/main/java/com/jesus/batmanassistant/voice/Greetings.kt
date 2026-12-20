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
        "Buenos días. Dígame.",
        "Buenos días, señor.",
        "Adelante."
    )

    private val afternoon = listOf(
        "Buenas tardes. Dígame.",
        "Aquí estoy.",
        "Adelante, señor."
    )

    private val night = listOf(
        "Buenas noches. Dígame.",
        "Estoy escuchando.",
        "Adelante."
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
            "Dígame.",
            "Estoy aquí.",
            "Adelante."
        )
        return options[random.nextInt(options.size)]
    }

    /** Frase mínima de seguimiento (estilo Siri: «¿algo más?»). */
    fun anythingElse(): String {
        val options = listOf("¿Algo más?", "¿Qué más?", "Dígame.")
        return options[random.nextInt(options.size)]
    }
}
