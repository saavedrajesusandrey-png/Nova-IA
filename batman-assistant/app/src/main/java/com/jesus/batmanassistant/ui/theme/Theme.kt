package com.jesus.batmanassistant.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

/** Paleta del proyecto: casi negro con acento amarillo táctico sutil. */
object BatmanColors {
    val Background = Color(0xFF070709)
    val Card = Color(0xFF121217)
    val Accent = Color(0xFFF5C518)
    val AccentDim = Color(0xFF8A7220)
    val TextPrimary = Color(0xFFEDEDF2)
    val TextSecondary = Color(0xFF8B8B97)
    val Border = Color(0xFF22222B)
    val Success = Color(0xFF5FD08A)
    val Danger = Color(0xFFE06C6C)
}

private val BatmanScheme = darkColorScheme(
    primary = BatmanColors.Accent,
    onPrimary = Color(0xFF141414),
    secondary = BatmanColors.AccentDim,
    background = BatmanColors.Background,
    onBackground = BatmanColors.TextPrimary,
    surface = BatmanColors.Card,
    onSurface = BatmanColors.TextPrimary,
    surfaceVariant = BatmanColors.Card,
    onSurfaceVariant = BatmanColors.TextSecondary,
    outline = BatmanColors.Border,
    error = BatmanColors.Danger
)

/** Tema oscuro obligatorio para toda la UI de configuración. */
@Composable
fun BatmanTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = BatmanScheme, content = content)
}
