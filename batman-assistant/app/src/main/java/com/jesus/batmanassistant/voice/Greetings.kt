package com.jesus.batmanassistant.voice

import java.util.Calendar
import java.util.Random

/**
 * Saludos del asistente: cortos, variados según la hora y **siempre con la
 * pregunta bien formulada** («¿En qué puedo ayudarle?» / «¿En qué puedo
 * colaborar?»).
 *
 * Si el usuario cargó su nombre en la app, se dirige a él por su nombre
 * («Buenos días, Jesús»); si no, saluda sin apodo.
 */
object Greetings {

    private val random = Random()

    private val morning = listOf(
        "Buenos días%s. ¿En qué puedo ayudarle?",
        "Buenos días%s. ¿En qué puedo colaborar?",
        "Adelante%s. ¿Qué necesita?"
    )

    private val afternoon = listOf(
        "Buenas tardes%s. ¿En qué puedo ayudarle?",
        "Aquí estoy%s. ¿En qué puedo colaborar?",
        "Buenas tardes%s. ¿Qué necesita?"
    )

    private val night = listOf(
        "Buenas noches%s. ¿En qué puedo ayudarle?",
        "Estoy escuchando%s. ¿En qué puedo colaborar?",
        "Buenas noches%s. ¿Qué necesita?"
    )

    /** Saludo al activar el asistente (aleatorio por momento del día). */
    fun next(name: String = ""): String {
        val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        val pool = when (hour) {
            in 5..11 -> morning
            in 12..18 -> afternoon
            else -> night
        }
        return pool[random.nextInt(pool.size)].replace("%s", address(name))
    }

    /** Respuesta corta y variada cuando el usuario saluda. */
    fun reply(name: String = ""): String {
        val options = listOf(
            "Dígame%s. ¿En qué puedo ayudarle?",
            "Estoy aquí%s. ¿Qué necesita?",
            "Adelante%s. ¿En qué puedo colaborar?"
        )
        return options[random.nextInt(options.size)].replace("%s", address(name))
    }

    /** «, Jesús» si hay nombre; cadena vacía si todavía no lo cargó. */
    private fun address(name: String): String {
        val clean = name.trim()
        return if (clean.isEmpty()) "" else ", $clean"
    }
}
