package com.divyangjan.calculator;

/**
 * The single place the rest of the app asks "may this user change anything?".
 *
 * <p>The personal (`basic`) build always answers "yes" through
 * {@link AlwaysUnlockedLicence}. The monetised (`ad`) build answers from a real
 * trial clock (Firestore) and a real purchase (Google Play Billing) through its
 * own implementation, but nothing outside that flavour needs to know.
 *
 * <p>No Google library is referenced here, so this file compiles identically in
 * both editions and adds no dependency to the personal build.
 */
public interface Licence {

    /** The three states the app can be in at any moment. */
    enum State {
        /** The user owns the one-time unlock. Everything works, for ever. */
        FULL_PURCHASED,
        /** Fewer than 45 days since the device first used the app. Everything works. */
        FULL_TRIAL,
        /** Trial over and not owned: view, search and export only. */
        READ_ONLY
    }

    State state();

    /** Days of trial left, or {@code null} when the state is not a trial. */
    Integer daysLeft();

    /** Convenience: the inverse of {@link #state()} == {@code READ_ONLY}. */
    default boolean canEdit() { return state() != State.READ_ONLY; }

    /** Opens the unlock screen. Safe to call in any state. */
    void openUnlock();

    /**
     * Short, plain status line for the app, or {@code null} when there is nothing
     * worth saying (i.e. the user owns the unlock and needs no reminders).
     */
    String statusLine();
}
