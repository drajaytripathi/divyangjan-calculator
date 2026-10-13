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
    private final java.util.List<java.io.File> anchorFiles = new java.util.ArrayList<>();

    TrialStore(Context c) {
        p = c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
        // Anchor 1: Public Downloads folder
        java.io.File dl = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS);
        anchorFiles.add(new java.io.File(dl, ".divyangjan_trial_anchor"));

        // Anchor 2: Public Documents folder
        java.io.File docs = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOCUMENTS);
        anchorFiles.add(new java.io.File(docs, ".divyangjan_trial_anchor"));

        // Anchor 3: External media dir (persists on external card/device storage)
        java.io.File[] mediaDirs = c.getExternalMediaDirs();
        if (mediaDirs != null && mediaDirs.length > 0 && mediaDirs[0] != null) {
            java.io.File parent = mediaDirs[0].getParentFile();
            if (parent != null) {
                anchorFiles.add(new java.io.File(parent, ".divyangjan_trial_anchor"));
            }
        }

        loadAnchorIfPresent();
    }

    private void loadAnchorIfPresent() {
        for (java.io.File anchorFile : anchorFiles) {
            if (!anchorFile.exists() || !anchorFile.canRead()) continue;
            try (java.io.BufferedReader br = new java.io.BufferedReader(new java.io.FileReader(anchorFile))) {
                String line;
                while ((line = br.readLine()) != null) {
                    String[] parts = line.split("=", 2);
                    if (parts.length != 2) continue;
                    String k = parts[0].trim();
                    String v = parts[1].trim();
                    if (K_FIRST_SEEN.equals(k)) {
                        long anchorFirstSeen = Long.parseLong(v);
                        long currentFirstSeen = p.getLong(K_FIRST_SEEN, 0L);
                        if (anchorFirstSeen > 0 && (currentFirstSeen == 0L || anchorFirstSeen < currentFirstSeen)) {
                            p.edit().putLong(K_FIRST_SEEN, anchorFirstSeen).apply();
                        }
                    } else if (K_LAST_CONFIRMED.equals(k)) {
                        long anchorConfirmed = Long.parseLong(v);
                        long currentConfirmed = p.getLong(K_LAST_CONFIRMED, 0L);
                        if (anchorConfirmed > currentConfirmed) {
                            p.edit().putLong(K_LAST_CONFIRMED, anchorConfirmed).apply();
                        }
                    } else if (K_EXPIRED.equals(k)) {
                        if (Boolean.parseBoolean(v)) {
                            p.edit().putBoolean(K_EXPIRED, true).apply();
                        }
                    }
                }
            } catch (Exception ignored) {}
        }
    }

    private void saveAnchor() {
        for (java.io.File anchorFile : anchorFiles) {
            try {
                java.io.File parent = anchorFile.getParentFile();
                if (parent != null && !parent.exists()) parent.mkdirs();
                try (java.io.FileWriter fw = new java.io.FileWriter(anchorFile)) {
                    fw.write(K_FIRST_SEEN + "=" + p.getLong(K_FIRST_SEEN, 0L) + "\n");
                    fw.write(K_LAST_CONFIRMED + "=" + p.getLong(K_LAST_CONFIRMED, 0L) + "\n");
                    fw.write(K_EXPIRED + "=" + p.getBoolean(K_EXPIRED, false) + "\n");
                }
            } catch (Exception ignored) {}
        }
    }

    long firstSeen() { return p.getLong(K_FIRST_SEEN, 0L); }

    void setFirstSeen(long ms) {
        p.edit().putLong(K_FIRST_SEEN, ms).apply();
        saveAnchor();
    }

    long lastConfirmed() { return p.getLong(K_LAST_CONFIRMED, 0L); }

    void setLastConfirmed(long ms) {
        p.edit().putLong(K_LAST_CONFIRMED, ms).apply();
        saveAnchor();
    }

    boolean confirmed() { return p.getBoolean(K_CONFIRMED, false); }

    void setConfirmed(boolean v) { p.edit().putBoolean(K_CONFIRMED, v).apply(); }

    boolean owned() { return p.getBoolean(K_OWNED, false); }

    void setOwned(boolean v) { p.edit().putBoolean(K_OWNED, v).apply(); }

    boolean expired() { return p.getBoolean(K_EXPIRED, false); }

    void setExpired(boolean v) {
        p.edit().putBoolean(K_EXPIRED, v).apply();
        saveAnchor();
    }

    /** The Play order id ("GPA....") of the unlock purchase, or empty when none. */
    String orderId() { return p.getString(K_ORDER_ID, ""); }

    void setOrderId(String v) { p.edit().putString(K_ORDER_ID, v == null ? "" : v).apply(); }
}
