package com.veloza.app

/**
 * Contracts for a future real download engine. Implementations must report measured
 * transfer data; callers must never manufacture progress or speed values.
 */
data class DownloadTransferSnapshot(
    val bytesTransferred: Long,
    val totalBytes: Long?,
    val bytesPerSecond: Long?,
    val state: TransferState,
    val errorCode: String? = null
) {
    init {
        require(bytesTransferred >= 0)
        require(totalBytes == null || totalBytes >= 0)
        require(bytesPerSecond == null || bytesPerSecond >= 0)
    }
}

enum class TransferState { QUEUED, CONNECTING, DOWNLOADING, COMPLETED, FAILED, CANCELLED }

enum class DownloadSpeedUnit { KB_PER_SECOND, MB_PER_SECOND }

data class DownloadSpeedConfiguration(
    val displayUnit: DownloadSpeedUnit = DownloadSpeedUnit.KB_PER_SECOND,
    val showWhenMeasured: Boolean = true
) {
    fun format(bytesPerSecond: Long?): String {
        if (!showWhenMeasured || bytesPerSecond == null || bytesPerSecond <= 0) return "--"
        return when (displayUnit) {
            DownloadSpeedUnit.KB_PER_SECOND -> String.format(java.util.Locale.ROOT, "%.1f KB/s", bytesPerSecond / 1024.0)
            DownloadSpeedUnit.MB_PER_SECOND -> String.format(java.util.Locale.ROOT, "%.2f MB/s", bytesPerSecond / (1024.0 * 1024.0))
        }
    }
}

data class ProviderCapabilities(
    val providerId: String,
    val displayName: String,
    val supportedPlatforms: Set<String>,
    val supportsNoWatermark: Boolean?,
    val supportsAudio: Boolean?,
    val supportsPhotoCarousel: Boolean?,
    val maxQualityLabel: String?,
    val adapterReady: Boolean
)

data class ProviderInspection(
    val websiteUrl: String,
    val host: String,
    val reachable: Boolean?,
    val capabilities: ProviderCapabilities?,
    val warnings: List<String>
)

/** Provider adapters must be explicitly implemented and policy-checked before activation. */
interface MediaProviderAdapter {
    val providerId: String
    suspend fun inspect(websiteUrl: String): ProviderInspection
    suspend fun resolve(mediaUrl: String): List<BackendOption>
}

/** Download UI depends on this contract, not on a particular provider or API vendor. */
interface MediaDownloadEngine {
    suspend fun createOptions(mediaUrl: String): BackendJob
    suspend fun start(jobId: String, optionId: String): String
    suspend fun observe(downloadId: Long, onUpdate: (DownloadTransferSnapshot) -> Unit)
    suspend fun cancel(downloadId: Long)
}
