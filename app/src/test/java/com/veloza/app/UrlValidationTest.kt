package com.veloza.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlValidationTest {
    @Test fun acceptsValidHttpAndHttpsUrls() {
        assertTrue(UrlValidator.isHttpUrl("https://example.com/video"))
        assertTrue(UrlValidator.isHttpUrl("http://example.com/file.mp4"))
    }

    @Test fun rejectsUnsupportedOrMalformedUrls() {
        assertFalse(UrlValidator.isHttpUrl("file:///storage/video.mp4"))
        assertFalse(UrlValidator.isHttpUrl("javascript:alert(1)"))
        assertFalse(UrlValidator.isHttpUrl("https://"))
        assertFalse(UrlValidator.isHttpUrl("not a url"))
    }
    @Test fun detectsDirectMediaFilesButNotProviderPages() {
        assertTrue(DownloadEngine.isDirectMediaUrl("https://cdn.example.com/clip.mp4"))
        assertTrue(DownloadEngine.isDirectMediaUrl("https://cdn.example.com/audio.m4a?token=abc"))
        assertFalse(DownloadEngine.isDirectMediaUrl("https://example.com/watch?v=123"))
        assertFalse(DownloadEngine.isDirectMediaUrl("https://example.com/clip.m3u8"))
        assertFalse(DownloadEngine.isDirectMediaUrl("file:///sdcard/clip.mp4"))
    }
}
