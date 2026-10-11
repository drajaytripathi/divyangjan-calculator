package com.divyangjan.calculator;

import android.util.Log;

import androidx.annotation.Nullable;

import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.Timestamp;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.FirebaseFirestoreSettings;
import com.google.firebase.firestore.SetOptions;
import com.google.firebase.firestore.Source;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Talks to the one Firestore document this app owns: {@code installs/{deviceHash}}.
 *
 * <p>Only two fields exist, {@code firstSeen} and {@code lastSeen}, both written
 * as server timestamps so the phone's clock can never forge the trial start. The
 * document is read with {@link Source#SERVER} every time, and offline persistence
 * is switched off for this database, so a stale cache is never mistaken for the
 * truth.
 *
 * <p>Every call is bounded by {@link #TIMEOUT_S} and returns {@code null} on any
 * failure. A failed check must never freeze the screen, crash, or lock out a user
 * who is inside their trial or owns the unlock, so the caller simply carries on
 * with the last trusted values when this returns {@code null}.
 */
final class InstallRecord {

    private static final String TAG = "InstallRecord";

    /** Short on purpose: a hospital with poor signal must not wait on this. */
    private static final long TIMEOUT_S = 6;

    /** A confirmed start date and the server's current time. */
    static final class Times {
        final long firstSeenMs;
        final long lastSeenMs;
        Times(long firstSeenMs, long lastSeenMs) {
            this.firstSeenMs = firstSeenMs;
            this.lastSeenMs = lastSeenMs;
        }
    }

    private final DocumentReference doc;

    InstallRecord(FirebaseFirestore db, String deviceHash) {
        // No local cache: a document written by another device, or fetched from a
        // stale cache, must never be taken as the server's word.
        FirebaseFirestoreSettings s =
                new FirebaseFirestoreSettings.Builder()
                        .setPersistenceEnabled(false)
                        .build();
        db.setFirestoreSettings(s);
        doc = db.collection("installs").document(deviceHash);
    }

    /**
     * Reads the document from the server, creating it if this device has never
     * been seen, and returns the two timestamps. {@code null} on any failure.
     */
    @Nullable
    Times check() {
        try {
            DocumentSnapshot snap = await(doc.get(Source.SERVER));
            if (snap == null) return null;

            if (!snap.exists()) {
                // First launch: create both fields from the server clock, then read
                // the document back from the server rather than trusting the write.
                Map<String, Object> both = new HashMap<>();
                both.put("firstSeen", com.google.firebase.firestore.FieldValue.serverTimestamp());
                both.put("lastSeen", com.google.firebase.firestore.FieldValue.serverTimestamp());
                await(doc.set(both, SetOptions.merge()));
                snap = await(doc.get(Source.SERVER));
                if (snap == null) return null;
            }

            Timestamp first = snap.getTimestamp("firstSeen");
            Timestamp last = snap.getTimestamp("lastSeen");

            // Stamp this visit. A failure here is harmless: the read above has
            // already told us what we needed.
            Map<String, Object> touch = new HashMap<>();
            touch.put("lastSeen", com.google.firebase.firestore.FieldValue.serverTimestamp());
            await(doc.set(touch, SetOptions.merge()));

            if (first == null || last == null) return null;
            return new Times(first.toDate().getTime(), last.toDate().getTime());

        } catch (Exception e) {
            Log.w(TAG, "trial check failed; staying offline-friendly", e);
            return null;
        }
    }

    /** Blocks briefly for a task, returning null instead of throwing. */
    @Nullable
    private static <T> T await(Task<T> task) {
        try {
            return Tasks.await(task, TIMEOUT_S, TimeUnit.SECONDS);
        } catch (Exception e) {
            return null;
        }
    }
}
