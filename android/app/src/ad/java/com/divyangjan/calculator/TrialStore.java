package com.divyangjan.calculator;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * On-device memory of the trial: the confirmed start date, the newest confirmed
 * time, whether the server has confirmed it, and whether the unlock is owned.
 *
 * <p>Everything the app needs to stay usable with no signal is here. Nothing
 * personal is stored: two epoch timestamps and two flags.
 */
final class TrialStore {

    private static final String FILE = "trial";

    /** {@code firstSeen}, from the server, or provisional on a first offline launch. */
    static final String K_FIRST_SEEN = "firstSeen";
    /** Newest time the app has ever confirmed. Guards against a rewound clock. */
    static final String K_LAST_CONFIRMED = "lastConfirmed";
    /** False until the server has confirmed the start date. */
    static final String K_CONFIRMED = "confirmed";
    /** True once Play reports the product owned. Cached so a buyer is never locked out. */
    static final String K_OWNED = "owned";
    /** Google Play order id of the unlock purchase; the public Activation ID. */
    static final String K_ORDER_ID = "orderId";
    /** True once the 45-day trial has ever expired. Irreversible except by purchase. */
    static final String K_EXPIRED = "expired";

    private final SharedPreferences p;

    TrialStore(Context c) {
        p = c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    long firstSeen() { return p.getLong(K_FIRST_SEEN, 0L); }

    void setFirstSeen(long ms) { p.edit().putLong(K_FIRST_SEEN, ms).apply(); }

    long lastConfirmed() { return p.getLong(K_LAST_CONFIRMED, 0L); }

    void setLastConfirmed(long ms) { p.edit().putLong(K_LAST_CONFIRMED, ms).apply(); }

    boolean confirmed() { return p.getBoolean(K_CONFIRMED, false); }

    void setConfirmed(boolean v) { p.edit().putBoolean(K_CONFIRMED, v).apply(); }

    boolean owned() { return p.getBoolean(K_OWNED, false); }

    void setOwned(boolean v) { p.edit().putBoolean(K_OWNED, v).apply(); }

    boolean expired() { return p.getBoolean(K_EXPIRED, false); }

    void setExpired(boolean v) { p.edit().putBoolean(K_EXPIRED, v).apply(); }

    /** The Play order id ("GPA....") of the unlock purchase, or empty when none. */
    String orderId() { return p.getString(K_ORDER_ID, ""); }

    void setOrderId(String v) { p.edit().putString(K_ORDER_ID, v == null ? "" : v).apply(); }
}
