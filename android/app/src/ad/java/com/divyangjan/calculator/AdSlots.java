package com.divyangjan.calculator;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.util.DisplayMetrics;
import android.view.View;

import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.MobileAds;

/**
 * Two banner slots for the monetised build: one at the top of the screen and one
 * at the bottom, each reserved from AD_SLOT_FRACTION of the screen height.
 *
 * Every constant here is deliberately visible and tunable; nothing else in the
 * app needs to change when a real ad unit is added or the slot size is adjusted.
 */
final class AdSlots {
    static final boolean ENABLED = true;

    /** Fraction of the screen height reserved for EACH banner slot. */
    static final float AD_SLOT_FRACTION = 0.05f;
    /** AdMob's shortest banner is 50dp, so a thinner slot would clip the creative. */
    static final int MIN_BANNER_DP = 50;

    // Google's official TEST units. They are safe during development and are never
    // mistaken for real inventory. BEFORE PUBLISHING, replace both with your own
    // banner units from the AdMob console and put your real APPLICATION_ID in
    // src/ad/AndroidManifest.xml.
    static final String TOP_AD_UNIT = "ca-app-pub-3940256099942544/6300978111";
    static final String BOTTOM_AD_UNIT = "ca-app-pub-3940256099942544/9257395921";

    private static AdView top;
    private static AdView bottom;
    private static boolean initialised;

    private AdSlots() {}

    static void init(Activity activity) {
        if (initialised) return;
        initialised = true;
        MobileAds.initialize(activity, initStatus -> { /* one-shot, no action needed */ });
    }

    /** Height of one banner slot: AD_SLOT_FRACTION of the screen, never below 50dp. */
    static int slotHeightPx(Activity activity) {
        DisplayMetrics dm = activity.getResources().getDisplayMetrics();
        int requested = Math.round(dm.heightPixels * AD_SLOT_FRACTION);
        int floor = Math.round(MIN_BANNER_DP * dm.density);
        return Math.max(requested, floor);
    }

    /**
     * Creates and loads one banner. The caller sizes it to slotHeightPx().
     * Returns null only when the flavour is disabled (which cannot happen here).
     */
    static View createSlot(Activity activity, boolean topSlot) {
        if (!ENABLED) return null;
        init(activity);

        if (topSlot && top != null) { top.destroy(); top = null; }
        if (!topSlot && bottom != null) { bottom.destroy(); bottom = null; }

        AdView ad = new AdView(activity);
        ad.setAdUnitId(topSlot ? TOP_AD_UNIT : BOTTOM_AD_UNIT);
        // Anchored adaptive banner: fills the slot width, height adapts to the device
        // (50dp on most phones, up to 90dp on tall ones).
        int width = activity.getResources().getDisplayMetrics().widthPixels;
        ad.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, width));
        ad.setBackgroundColor(Color.TRANSPARENT);
        ad.loadAd(new AdRequest.Builder().build());

        if (topSlot) top = ad; else bottom = ad;
        return ad;
    }

    static void destroy() {
        if (top != null) { top.destroy(); top = null; }
        if (bottom != null) { bottom.destroy(); bottom = null; }
    }
}