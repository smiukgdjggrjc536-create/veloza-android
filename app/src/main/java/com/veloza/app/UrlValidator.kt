package com.veloza.app

import java.net.URI

object UrlValidator {
    fun isHttpUrl(value: String): Boolean = try {
        val parsed = URI(value.trim())
        parsed.scheme in listOf("http", "https") && !parsed.host.isNullOrBlank()
    } catch (_: Exception) {
        false
    }
}
