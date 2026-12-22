package com.jesus.batmanassistant.voice

import java.util.Calendar
import java.util.Random

/**
 * Saludos del asistente: cortos, variados según la hora y **siempre con la
 * pregunta bien formulada** («¿En qué puedo ayudarle?» / «¿En qué puedo
 * colaborar?»), sin la frase vieja ni presentaciones largas.
 */
object Greetings {

    private val random = Random()

    private val morning = listOf(
        "Buenos días. ¿En qué puedo ayudarle?",
        "Buenos días, señor. ¿En qué puedo colaborar?",
        "Adelante. ¿Qué necesita?"
    )

    private val afternoon = listOf(
        "Buenas tardes. ¿En qué puedo ayudarle?",
        "Aquí estoy. ¿En qué puedo colaborar?",
        "Buenas tardes, señor. ¿Qué necesita?"
    )

    private val night = listOf(
        "Buenas noches. ¿En qué puedo ayudarle?",
        "Estoy escuchando. ¿En qué puedo colaborar?",
        "Buenas noches, señor. ¿Qué necesita?"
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
            "Dígame. ¿En qué puedo ayudarle?",
            "Estoy aquí. ¿Qué necesita?",
            "Adelante. ¿En qué puedo colaborar?"
        )
        return options[random.nextInt(options.size)]
    }
}
