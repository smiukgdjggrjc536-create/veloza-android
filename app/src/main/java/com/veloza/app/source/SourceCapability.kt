package com.veloza.app.source

import com.veloza.app.DownloadEngine
import com.veloza.app.UrlValidator
import java.net.URI
import java.util.Locale

enum class SourceAction {
    DIRECT_DOWNLOAD,
    OPEN_OFFICIAL_PROVIDER,
    INVALID_URL
}

data class SourceResolution(
    val action: SourceAction,
    val providerName: String,
    val message: String,
    val directMediaUrl: String? = null
)

interface SourceAdapter {
    val id: String
    fun matches(host: String): Boolean
    fun resolve(url: String): SourceResolution
}

/**
 * Capability-first registry. Provider adapters must only advertise operations
 * backed by a documented, permitted mechanism. No scraping or private-session extraction.
 */
class SourceResolver(
    private val adapters: List<SourceAdapter> = listOf(
        YouTubeAdapter(),
        TikTokAdapter(),
        PinterestAdapter(),
        DirectMediaAdapter()
    )
) {
    fun resolve(rawUrl: String): SourceResolution {
        val url = rawUrl.trim()
        if (!UrlValidator.isHttpUrl(url)) {
            return SourceResolution(SourceAction.INVALID_URL, "Unknown", "একটি বৈধ HTTP বা HTTPS লিংক দিন।")
        }
        val host = runCatching { URI(url).host?.lowercase(Locale.ROOT) }.getOrNull()
            ?: return SourceResolution(SourceAction.INVALID_URL, "Unknown", "লিংকের host যাচাই করা যায়নি।")
        return adapters.firstOrNull { it.matches(host) }?.resolve(url)
            ?: SourceResolution(
                SourceAction.OPEN_OFFICIAL_PROVIDER,
                host,
                "এটি একটি ওয়েবপেজ। সাইটের নিজস্ব অনুমোদিত download বা export সুবিধা ব্যবহার করুন।"
            )
    }
}

private fun hostIs(host: String, vararg domains: String): Boolean =
    domains.any { host == it || host.endsWith(".$it") }

private abstract class UnsupportedProviderAdapter(
    override val id: String,
    private val domains: Set<String>,
    private val provider: String,
    private val guidance: String
) : SourceAdapter {
    override fun matches(host: String): Boolean = hostIs(host, *domains.toTypedArray())

    override fun resolve(url: String) = SourceResolution(
        SourceAction.OPEN_OFFICIAL_PROVIDER,
        provider,
        guidance
    )
}

private class YouTubeAdapter : UnsupportedProviderAdapter(
    id = "youtube",
    domains = setOf("youtube.com", "youtu.be", "youtube-nocookie.com"),
    provider = "YouTube",
    guidance = "YouTube-এর জন্য এই build-এ অনুমোদিত direct-download API পাওয়া যায়নি। নিজের ভিডিও হলে YouTube Studio/Google Takeout-এর official export ব্যবহার করুন।"
)

private class TikTokAdapter : UnsupportedProviderAdapter(
    id = "tiktok",
    domains = setOf("tiktok.com"),
    provider = "TikTok",
    guidance = "TikTok-এর এই লিংকের জন্য অনুমোদিত direct-download integration নেই। Creator-এর download permission থাকলে TikTok-এর নিজস্ব Save video সুবিধা ব্যবহার করুন।"
)

private class PinterestAdapter : UnsupportedProviderAdapter(
    id = "pinterest",
    domains = setOf("pinterest.com", "pin.it"),
    provider = "Pinterest",
    guidance = "Pinterest media download-এর অনুমোদিত direct integration এই build-এ নেই। Pin owner-এর অনুমতি ও Pinterest-এর নিজস্ব save option ব্যবহার করুন।"
)

private class DirectMediaAdapter : SourceAdapter {
    override val id = "public-direct-media"
    override fun matches(host: String): Boolean = true

    override fun resolve(url: String): SourceResolution =
        if (DownloadEngine.isDirectMediaUrl(url)) {
            SourceResolution(
                SourceAction.DIRECT_DOWNLOAD,
                "Direct media",
                "সরাসরি media-file URL শনাক্ত হয়েছে।",
                directMediaUrl = url
            )
        } else {
            SourceResolution(
                SourceAction.OPEN_OFFICIAL_PROVIDER,
                "Web page",
                "ওয়েবপেজ থেকে stream URL অনুমান করা হবে না। সাইটের অনুমোদিত download flow ব্যবহার করুন।"
            )
        }
}
