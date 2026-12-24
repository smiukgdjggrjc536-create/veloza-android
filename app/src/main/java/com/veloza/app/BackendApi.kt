package com.veloza.app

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
    private const val BASE_URL = "https://veloza-backend.manikmia13151555.workers.dev"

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

    suspend fun createJob(source: String, videoUrl: String): BackendJob = withContext(Dispatchers.IO) {
        parseJob(request("/v1/jobs", "POST", JSONObject().put("source", source).put("url", videoUrl), readTimeoutMs = 180_000))
    }

    suspend fun selectOption(jobId: String, optionId: String): String = withContext(Dispatchers.IO) {
        val result = request("/v1/jobs/$jobId/select", "POST", JSONObject().put("optionId", optionId), readTimeoutMs = 240_000)
        result.optString("downloadUrl").takeIf { it.startsWith("https://") }
            ?: throw IllegalStateException("The server did not return a secure download link.")
    }

    suspend fun getJob(jobId: String): BackendJob = withContext(Dispatchers.IO) {
        parseJob(request("/v1/jobs/$jobId", "GET", null))
    }

    suspend fun cancelJob(jobId: String): String = withContext(Dispatchers.IO) {
        request("/v1/jobs/$jobId/cancel", "POST", JSONObject()).optString("status", "cancelled")
    }

    private fun request(path: String, method: String, body: JSONObject?, readTimeoutMs: Int = 15_000): JSONObject {
        val connection = (URL(BASE_URL + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 12000
            readTimeout = readTimeoutMs
            instanceFollowRedirects = false
            setRequestProperty("Accept", "application/json")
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
                .getOrElse { throw IllegalStateException("The server returned an invalid response.") }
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
