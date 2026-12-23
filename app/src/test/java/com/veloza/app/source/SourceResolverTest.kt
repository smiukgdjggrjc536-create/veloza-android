package com.veloza.app.source

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SourceResolverTest {
    private val resolver = SourceResolver()

    @Test fun youtubeUsesHonestOfficialFallback() {
        val result = resolver.resolve("https://youtu.be/example")
        assertEquals(SourceAction.OPEN_OFFICIAL_PROVIDER, result.action)
        assertEquals("YouTube", result.providerName)
        assertTrue(result.message.contains("অনুমোদিত"))
    }

    @Test fun tiktokUsesHonestOfficialFallback() {
        val result = resolver.resolve("https://www.tiktok.com/@creator/video/123")
        assertEquals(SourceAction.OPEN_OFFICIAL_PROVIDER, result.action)
        assertEquals("TikTok", result.providerName)
    }

    @Test fun directPublicMediaUrlIsRecognized() {
        val result = resolver.resolve("https://cdn.example.org/media/clip.mp4")
        assertEquals(SourceAction.DIRECT_DOWNLOAD, result.action)
        assertEquals("https://cdn.example.org/media/clip.mp4", result.directMediaUrl)
    }

    @Test fun malformedAndNonHttpUrlsAreRejected() {
        assertEquals(SourceAction.INVALID_URL, resolver.resolve("javascript:alert(1)").action)
        assertEquals(SourceAction.INVALID_URL, resolver.resolve("not a URL").action)
    }

    @Test fun deceptiveSubdomainDoesNotMatchYoutube() {
        val result = resolver.resolve("https://youtube.com.attacker.example/video")
        assertFalse(result.providerName == "YouTube")
    }
}
