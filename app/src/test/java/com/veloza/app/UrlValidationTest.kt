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
}
