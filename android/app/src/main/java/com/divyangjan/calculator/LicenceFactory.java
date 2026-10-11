package com.divyangjan.calculator;

import android.app.Activity;

/**
 * Picks the licence implementation for the edition being built.
 *
 * <p>The personal (`basic`) edition always gets {@link AlwaysUnlockedLicence}.
 * The monetised (`ad`) edition gets the trial-and-billing implementation that
 * lives in its own source set.
 *
 * <p>The lookup is done by reflection rather than a plain {@code new} so that
 * this file — which the personal edition also compiles — never names a class that
 * imports Google Play Billing or Firebase. If the trial class is absent, the app
 * simply falls back to "everything unlocked", which is the correct and safe
 * behaviour for an edition with nothing to sell.
 */
public final class LicenceFactory {

    /** Class name of the monetised edition's implementation. */
    private static final String TRIAL_CLASS =
            "com.divyangjan.calculator.trial.TrialLicence";

    private LicenceFactory() { }

    /** @param host the activity that owns the unlock screen. */
    public static Licence create(Activity host) {
        try {
            Class<?> c = Class.forName(TRIAL_CLASS);
            return (Licence) c
                    .getConstructor(Activity.class)
                    .newInstance(host);
        } catch (Throwable notMonetised) {
            // Personal edition, or the trial class failed to initialise. Either
            // way the honest answer is "nothing to unlock here".
            return new AlwaysUnlockedLicence();
        }
    }
}
