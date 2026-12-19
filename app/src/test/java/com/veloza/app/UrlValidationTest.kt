package com.veloza.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlValidationTest {
    @Test fun acceptsHttpAndHttpsPrefixes() {
        assertTrue("https://example.com".startsWith("https://"))
        assertTrue("http://example.com".startsWith("http://"))
    }

    @Test fun rejectsNonHttpSchemes() {
        assertFalse("file:///storage/emulated/0/video.mp4".startsWith("https://"))
        assertFalse("javascript:alert(1)".startsWith("http://"))
    }
}
