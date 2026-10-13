package com.divyangjan.calculator;

/**
 * The access rules, as pure arithmetic over injected values.
 *
 * <p>This is the single place that decides whether the app is {@link
 * com.divyangjan.calculator.Licence.State#FULL_PURCHASED},
 * {@link com.divyangjan.calculator.Licence.State#FULL_TRIAL} or
 * {@link com.divyangjan.calculator.Licence.State#READ_ONLY}. It contains no
 * Android, Firebase or Play code on purpose: the clock, the stored dates and the
 * purchase flag are all parameters, so every branch in section 3 of the
 * specification can be exercised in a plain JVM unit test.
 *
 * <p>The two timestamps it needs are supplied by the host:
 * <ul>
 *   <li>{@code firstSeenMs} - when the device first used the app, confirmed from
 *       the Firestore server clock, or provisionally from the phone on a first
 *       launch that happened to be offline;</li>
 *   <li>{@code lastConfirmedMs} - the newest time the app has ever confirmed to
 *       be real, so a phone whose clock was wound backwards cannot extend its
 *       own trial.</li>
 * </ul>
 */
public final class AccessRules {

    /** Length of the free period. */
    public static final long TRIAL_MS = 45L * 24 * 60 * 60 * 1000;

    /**
     * How long a device may run on a provisional, unconfirmed trial date before
     * the app insists on one successful online check.
     */
    public static final long PROVISIONAL_GRACE_MS = 7L * 24 * 60 * 60 * 1000;

    private final long trialMs;

    /** @param trialMs overridable for tests; pass {@link #TRIAL_MS} in the app. */
    public AccessRules(long trialMs) { this.trialMs = trialMs; }

    public AccessRules() { this(TRIAL_MS); }

    /** Which of the three states the app is in right now. */
    public Licence.State state(boolean owned, boolean confirmed,
                               long firstSeenMs, long lastConfirmedMs, long nowMs) {
        return state(owned, confirmed, false, firstSeenMs, lastConfirmedMs, nowMs);
    }

    /** Which of the three states the app is in right now, taking into account any permanent expiry. */
    public Licence.State state(boolean owned, boolean confirmed, boolean expired,
                               long firstSeenMs, long lastConfirmedMs, long nowMs) {
        if (owned) return Licence.State.FULL_PURCHASED;
        if (expired) return Licence.State.READ_ONLY;

        // A clock set backwards must never re-open a finished trial: the count is
        // always taken from the newest confirmed time.
        long effectiveNow = Math.max(nowMs, lastConfirmedMs);

        if (effectiveNow - firstSeenMs < trialMs) {
            return confirmed
                    ? Licence.State.FULL_TRIAL
                    : (effectiveNow - firstSeenMs < PROVISIONAL_GRACE_MS
                            ? Licence.State.FULL_TRIAL
                            : Licence.State.READ_ONLY);
        }
        return Licence.State.READ_ONLY;
    }

    /** Days of trial left, clamped at zero; {@code null} once the trial is over. */
    public Integer daysLeft(boolean owned, long firstSeenMs,
                            long lastConfirmedMs, long nowMs) {
        return daysLeft(owned, false, firstSeenMs, lastConfirmedMs, nowMs);
    }

    public Integer daysLeft(boolean owned, boolean expired, long firstSeenMs,
                            long lastConfirmedMs, long nowMs) {
        if (owned) return null;
        if (expired) return 0;
        long effectiveNow = Math.max(nowMs, lastConfirmedMs);
        long left = trialMs - (effectiveNow - firstSeenMs);
        if (left <= 0) return 0;
        return (int) ((left + 86_399_999L) / 86_400_000L);
    }

    /** True when the trial is finished and the user does not own the unlock. */
    public boolean readOnly(boolean owned, boolean confirmed, long firstSeenMs,
                            long lastConfirmedMs, long nowMs) {
        return state(owned, confirmed, firstSeenMs, lastConfirmedMs, nowMs)
                == Licence.State.READ_ONLY;
    }

    /**
     * The time to store as "last confirmed". Never allowed to go backwards, so a
     * phone with a rewound clock cannot drag the trial on.
     */
    public long advanceConfirmed(long storedMs, long nowMs) {
        return Math.max(storedMs, nowMs);
    }

    /**
     * When a provisional date was confirmed by the server, the earlier of the two
     * dates wins: the user must not lose days they legitimately worked offline.
     */
    public long reconcileFirstSeen(long provisionalMs, long serverMs) {
        return Math.min(provisionalMs, serverMs);
    }
}
