package com.divyangjan.calculator;

import android.webkit.JavascriptInterface;

/**
 * Hands the page its own version, so the About tab can show "2.2" rather than the
 * engine's internal version number.
 *
 * <p>Reads only {@code BuildConfig}, which the Android plugin generates for every
 * variant, so this class is identical in the personal and monetised editions and
 * pulls in no dependency. Where no host injects it (the plain web build), the page
 * falls back to the engine version.
 */
public class AppVersion {

    @JavascriptInterface
    public String get() { return BuildConfig.VERSION_NAME; }

    @JavascriptInterface
    public int code() { return BuildConfig.VERSION_CODE; }
}
