package com.veloza.app

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL

data class BackendOption(val id: String, val label: String, val mimeType: String, val estimatedBytes: Long?)
data class BackendJob(val jobId: String, val status: String, val options: List<BackendOption>, val errorCode: String?)

object BackendApi {
    const val DEFAULT_BASE_URL = "https://veloza-backend.manikmia13151555.workers.dev"
    @Volatile private var configuredBaseUrl: String = DEFAULT_BASE_URL
    @Volatile private var configuredApiKey: String = ""

    fun initialize(context: android.content.Context) {
        configuredBaseUrl = context.applicationContext
            .getSharedPreferences("veloza_engine_connection", android.content.Context.MODE_PRIVATE)
            .getString("server_base_url", DEFAULT_BASE_URL)
            ?.trim()?.trimEnd('/')
            ?.takeIf { runCatching { URI(it).scheme == "https" && !URI(it).host.isNullOrBlank() }.getOrDefault(false) }
            ?: DEFAULT_BASE_URL
        configuredApiKey = context.applicationContext
            .getSharedPreferences("veloza_engine_connection", android.content.Context.MODE_PRIVATE)
            .let { loadApiKey(context.applicationContext) }
    }

    fun setBaseUrl(context: android.content.Context, rawUrl: String) {
        val normalized = rawUrl.trim().trimEnd('/')
        val parsed = URI(normalized)
        require(parsed.scheme == "https" && !parsed.host.isNullOrBlank() && parsed.userInfo == null) {
            "একটি বৈধ HTTPS server URL দিন।"
        }
        context.applicationContext.getSharedPreferences("veloza_engine_connection", android.content.Context.MODE_PRIVATE)
            .edit().putString("server_base_url", normalized).apply()
        configuredBaseUrl = normalized
    }

    fun setApiKey(context: android.content.Context, rawKey: String) {
        val key = rawKey.trim()
        require(key.isEmpty() || key.length in 16..256) { "Enter a valid API key or leave it blank." }
        storeApiKey(context.applicationContext, key)
        configuredApiKey = key
    }

    private const val API_KEY_ALIAS = "VELOZA_BACKEND_API_KEY_V1"

    private fun getOrCreateApiKeySecret(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(API_KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                API_KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    private fun storeApiKey(context: android.content.Context, key: String) {
        val prefs = context.getSharedPreferences("veloza_engine_connection", android.content.Context.MODE_PRIVATE)
        if (key.isBlank()) {
            prefs.edit().remove("api_key_cipher").remove("api_key_iv").apply()
            return
        }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateApiKeySecret())
        val encrypted = cipher.doFinal(key.toByteArray(Charsets.UTF_8))
        prefs.edit()
            .putString("api_key_cipher", Base64.encodeToString(encrypted, Base64.NO_WRAP))
            .putString("api_key_iv", Base64.encodeToString(cipher.iv, Base64.NO_WRAP))
            .apply()
    }

    private fun loadApiKey(context: android.content.Context): String = runCatching {
        val prefs = context.getSharedPreferences("veloza_engine_connection", android.content.Context.MODE_PRIVATE)
        val encrypted = prefs.getString("api_key_cipher", null) ?: return ""
        val iv = prefs.getString("api_key_iv", null) ?: return ""
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val secret = store.getKey(API_KEY_ALIAS, null) as? SecretKey ?: return ""
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, secret, GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
        String(cipher.doFinal(Base64.decode(encrypted, Base64.NO_WRAP)), Charsets.UTF_8)
    }.getOrDefault("")

    fun apiKey(): String = configuredApiKey

    fun baseUrl(): String = configuredBaseUrl

    suspend fun findProviderSource(videoUrl: String): String? = withContext(Dispatchers.IO) {
        val host = runCatching { URI(videoUrl).host?.lowercase() }.getOrNull()
            ?: return@withContext null
        val data = request("/v1/providers", "GET", null)
        val providers = data.optJSONArray("providers") ?: JSONArray()
        for (i in 0 until providers.length()) {
            val provider = providers.optJSONObject(i) ?: continue
            if (!provider.optBoolean("enabled")) continue
            val hosts = provider.optString("urlHosts")
                .split(",")
                .map { it.trim().lowercase() }
                .filter { it.isNotBlank() }
            if (hosts.any { host == it || host.endsWith(".$it") }) {
                return@withContext provider.optString("source").takeIf { it.isNotBlank() }
            }
        }
        null
    }

    suspend fun checkConnection(): JSONObject = withContext(Dispatchers.IO) {
        request("/v1/providers", "GET", null)
    }

    suspend fun createJob(source: String, videoUrl: String): BackendJob = withContext(Dispatchers.IO) {
        parseJob(request("/v1/jobs", "POST", JSONObject().put("source", source).put("url", videoUrl)))
    }

    suspend fun selectOption(jobId: String, optionId: String): String = withContext(Dispatchers.IO) {
        val result = request("/v1/jobs/$jobId/select", "POST", JSONObject().put("optionId", optionId))
        result.optString("downloadUrl").takeIf { it.startsWith("https://") }
            ?: throw IllegalStateException("সার্ভার নিরাপদ download link দেয়নি।")
    }

    suspend fun getJob(jobId: String): BackendJob = withContext(Dispatchers.IO) {
        parseJob(request("/v1/jobs/$jobId", "GET", null))
    }

    suspend fun cancelJob(jobId: String): String = withContext(Dispatchers.IO) {
        request("/v1/jobs/$jobId/cancel", "POST", JSONObject()).optString("status", "cancelled")
    }

    private fun request(path: String, method: String, body: JSONObject?): JSONObject {
        val connection = (URL(configuredBaseUrl + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 12000
            readTimeout = 15000
            instanceFollowRedirects = false
            setRequestProperty("Accept", "application/json")
            if (configuredApiKey.isNotBlank()) setRequestProperty("X-VELOZA-API-KEY", configuredApiKey)
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }
        try {
            if (body != null) connection.outputStream.use {
                it.write(body.toString().toByteArray(Charsets.UTF_8))
            }
            val code = connection.responseCode
            val responseText = (if (code in 200..299) connection.inputStream else connection.errorStream)
                ?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = runCatching { JSONObject(responseText) }
                .getOrElse { throw IllegalStateException("সার্ভার থেকে সঠিক response পাওয়া যায়নি।") }
            if (code !in 200..299) {
                throw IllegalStateException(json.optString("error").ifBlank { "HTTP_$code" })
            }
            return json
        } finally {
            connection.disconnect()
        }
    }

    private fun parseJob(json: JSONObject): BackendJob {
        val array = json.optJSONArray("options") ?: JSONArray()
        val options = buildList {
            for (i in 0 until array.length()) {
                val item = array.optJSONObject(i) ?: continue
                val id = item.optString("id")
                val label = item.optString("label")
                if (id.isNotBlank() && label.isNotBlank()) {
                    add(
                        BackendOption(
                            id,
                            label,
                            item.optString("mimeType", "application/octet-stream"),
                            if (item.has("estimatedBytes") && !item.isNull("estimatedBytes")) item.optLong("estimatedBytes") else null
                        )
                    )
                }
            }
        }
        return BackendJob(
            json.optString("jobId"),
            json.optString("status", "unknown"),
            options,
            json.optString("errorCode").takeIf { it.isNotBlank() }
        )
    }
}
