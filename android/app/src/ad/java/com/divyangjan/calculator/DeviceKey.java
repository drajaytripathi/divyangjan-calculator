package com.divyangjan.calculator;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/**
 * Stable per-device key for the trial record.
 *
 * <p>Never use {@code ANDROID_ID} itself: it is a unique identifier, and storing
 * or transmitting one would make this a personal-data collection, which is
 * exactly what the app promises it does not do. The Firestore document key is
 * the SHA-256 of it, in hex, so Google's servers hold no identifier, and nothing
 * on the device links the hash back to the id.
 */
final class DeviceKey {

    private DeviceKey() { }

    /** Lower-case hex SHA-256 of the supplied raw id. */
    static String hash(String androidId) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] d = md.digest(androidId.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder(d.length * 2);
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (NoSuchAlgorithmException impossible) {
            // SHA-256 is guaranteed present on every Android release.
            throw new RuntimeException(impossible);
        } catch (java.io.UnsupportedEncodingException impossible) {
            throw new RuntimeException(impossible);
        }
    }
}
