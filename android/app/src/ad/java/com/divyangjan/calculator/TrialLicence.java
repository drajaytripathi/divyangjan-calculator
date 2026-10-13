package com.divyangjan.calculator;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;

import androidx.annotation.Nullable;

import com.google.firebase.FirebaseApp;
import com.google.firebase.firestore.FirebaseFirestore;

/**
 * The monetised edition's licence: a 45-day trial whose start date is confirmed
 * from Firestore, and a one-time unlock bought through Google Play.
 *
 * <p>All the decision-making lives in {@link AccessRules}; this class only
 * gathers the three facts that class needs (owned / confirmed / firstSeen) and
 * refreshes them. It deliberately never blocks a screen: every network call is
 * on a background thread with a short timeout, and any failure leaves the last
 * trusted values in place, so a hospital with poor signal gets a working app.
 */
public final class TrialLicence implements Licence, Billing.Owner {

    private static final String TAG = "TrialLicence";
    private static final long DAY_MS = 24L * 60 * 60 * 1000;
    private static final long RECHECK_MS = DAY_MS;

    private final Activity host;
    private final TrialStore store;
    private final AccessRules rules = new AccessRules();
    private final TrialClock clock;
    private final Handler main = new Handler(Looper.getMainLooper());

    private Billing billing;
    private UnlockScreen screen;
    private long lastRecheck;

    public TrialLicence(Activity host) {
        this(host, new TrialClock.SystemClock());
    }

    /** Test seam: lets a unit test supply a fixed clock. */
    TrialLicence(Activity host, TrialClock clock) {
        this.host = host;
        this.clock = clock;
        this.store = new TrialStore(host.getApplicationContext());
        if (!store.confirmed() && store.firstSeen() == 0L) {
            // First launch, possibly offline: start a provisional trial from the
            // phone's date so the doctor can work straight away.
            store.setFirstSeen(clock.now());
            store.setLastConfirmed(clock.now());
        }
        billing = new Billing(host, store, this);
        billing.start();
        screen = new UnlockScreen(host, billing);
        recheck();
    }

    @Override public Licence.State state() {
        Licence.State s = rules.state(store.owned(), store.confirmed(), store.expired(),
                store.firstSeen(), store.lastConfirmed(), clock.now());
        if (s == Licence.State.READ_ONLY && !store.expired()) {
            store.setExpired(true);
        }
        return s;
    }

    @Override public Integer daysLeft() {
        return rules.daysLeft(store.owned(), store.expired(), store.firstSeen(),
                store.lastConfirmed(), clock.now());
    }

    @Override public int daysElapsed() {
        if (state() == Licence.State.FULL_PURCHASED) return -1;
        long effectiveNow = Math.max(clock.now(), store.lastConfirmed());
        long elapsed = effectiveNow - store.firstSeen();
        if (elapsed < 0) elapsed = 0;
        long days = elapsed / DAY_MS;
        long maxDays = AccessRules.TRIAL_MS / DAY_MS;
        return (int) Math.min(days, maxDays);
    }

    @Override public String activationId() {
        String id = store.orderId();
        return id.isEmpty() ? null : id;
    }

    @Override public void openUnlock() {
        main.post(() -> {
            // Mark the host so the system back gesture AND the unlock screen's
            // own Back button return to the calculator instead of closing the app.
            if (host instanceof CalculatorActivity) ((CalculatorActivity) host).enterUnlockMode();
            try { screen.show(state(), daysLeft(), billing.pending()); }
            catch (Exception e) { Log.w(TAG, "cannot open unlock screen", e); }
        });
    }

    /** Called by the host when the app returns to the foreground. */
    @Override public void onResume() {
        billing.onResume();
        long now = clock.now();
        if (now - lastRecheck >= RECHECK_MS) recheck();
    }

    /** Called by the host when the activity is destroyed. */
    @Override public void onDestroy() {
        billing = null;
    }

    @Override public String statusLine() {
        Licence.State s = state();
        if (s == Licence.State.FULL_PURCHASED) return null;
        Integer d = daysLeft();
        if (s == Licence.State.FULL_TRIAL) {
            return d == null ? null
                    : "Trial: " + d + (d == 1 ? " day" : " days") + " left";
        }
        return store.confirmed()
                ? "Trial over - read-only until you unlock"
                : "Connect to the internet once to confirm your trial";
    }

    @Override public void onOwnership(boolean owned, @Nullable String priceText,
                                      boolean pending) {
        // Cached on the device by Billing; nothing else to do here.
    }

    /** One Firestore check, at most once a day, off the main thread. */
    private void recheck() {
        lastRecheck = clock.now();
        new Thread(() -> {
            try {
                if (FirebaseApp.getApps(host.getApplicationContext()).isEmpty()) return;
                String id = Settings.Secure.getString(
                        host.getContentResolver(), Settings.Secure.ANDROID_ID);
                if (id == null) return;
                InstallRecord rec = new InstallRecord(
                        FirebaseFirestore.getInstance(), DeviceKey.hash(id));
                InstallRecord.Times t = rec.check();
                if (t == null) return;

                store.setConfirmed(true);
                // Reconcile: the earlier of the provisional and server dates
                // stands, so days worked offline are never charged twice.
                long effectiveFirst = rules.reconcileFirstSeen(store.firstSeen(), t.firstSeenMs);
                store.setFirstSeen(effectiveFirst);
                long effectiveLast = rules.advanceConfirmed(store.lastConfirmed(), t.lastSeenMs);
                store.setLastConfirmed(effectiveLast);

                // If either server elapsed time OR current time against server firstSeen exceeds 45 days, expire permanently
                if ((t.lastSeenMs - effectiveFirst >= AccessRules.TRIAL_MS) ||
                    (clock.now() - effectiveFirst >= AccessRules.TRIAL_MS)) {
                    store.setExpired(true);
                }

                main.post(() -> {
                    publish();
                    if (!store.owned() && state() == Licence.State.READ_ONLY) {
                        openUnlock();
                    }
                });
            } catch (Exception e) {
                Log.w(TAG, "recheck failed; continuing with stored values", e);
            }
        }, "trial-check").start();
    }

    private void publish() {
        if (host instanceof CalculatorActivity) {
            ((CalculatorActivity) host).publishState();
        }
    }
}
