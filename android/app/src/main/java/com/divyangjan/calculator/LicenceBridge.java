package com.divyangjan.calculator;

import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;

/**
 * Bridge from the page to {@link Licence}, so the app can tell the calculator
 * when it has gone read-only and route blocked actions to the unlock screen.
 *
 * <p>Methods are called on the WebView's JavaScript thread; anything that touches
 * the UI is posted to the main thread. If no licence is attached (a build that
 * has not wired one in yet) every question is answered "full access", so the page
 * can never be locked out by an incomplete host.
 */
public final class LicenceBridge {

    private Licence licence;
    private final Handler main = new Handler(Looper.getMainLooper());

    @JavascriptInterface
    public String state() {
        Licence l = licence;
        return l == null ? "full" : l.state().name().toLowerCase();
    }

    @JavascriptInterface
    public int daysLeft() {
        Licence l = licence;
        Integer d = l == null ? null : l.daysLeft();
        return d == null ? -1 : d;
    }

    /** Days elapsed in the trial, or -1 when it does not apply. */
    @JavascriptInterface
    public int daysElapsed() {
        Licence l = licence;
        return l == null ? -1 : l.daysElapsed();
    }

    /** The public Play order id shown as the Activation ID, or empty. */
    @JavascriptInterface
    public String activationId() {
        Licence l = licence;
        String id = l == null ? null : l.activationId();
        return id == null ? "" : id;
    }

    @JavascriptInterface
    public boolean canEdit() {
        Licence l = licence;
        return l == null || l.canEdit();
    }

    /** Ask the host to show the unlock screen. */
    @JavascriptInterface
    public void openUnlock() {
        Licence l = licence;
        if (l == null) return;
        main.post(l::openUnlock);
    }

    /** Called by the host once the licence implementation exists. */
    public void attach(Licence l) { this.licence = l; }
}
