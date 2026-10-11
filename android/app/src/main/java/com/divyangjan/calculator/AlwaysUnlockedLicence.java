package com.divyangjan.calculator;

/**
 * The personal edition's licence: everything is unlocked and there is nothing to
 * buy. No ads, no billing, no Firebase, no trial, no paywall.
 *
 * <p>Lives in {@code src/main} on purpose: it is the default the whole app
 * compiles against, so no Google library can leak into the personal build through
 * this class. {@link #openUnlock()} and {@link #statusLine()} deliberately do
 * nothing rather than offering a way to pay that this edition does not have.
 */
public final class AlwaysUnlockedLicence implements Licence {

    @Override public State state() { return State.FULL_PURCHASED; }

    @Override public Integer daysLeft() { return null; }

    @Override public boolean canEdit() { return true; }

    /** No unlock exists in the personal edition, so this is a no-op. */
    @Override public void openUnlock() { }

    /** No reminders are needed: this edition has no trial and no paywall. */
    @Override public String statusLine() { return null; }

    /** Kept for symmetry with the monetised edition; also a no-op. */
    public void onResume() { }

    /** Kept for symmetry with the monetised edition; also a no-op. */
    public void onDestroy() { }
}
