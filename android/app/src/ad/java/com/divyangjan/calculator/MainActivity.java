package com.divyangjan.calculator;

/**
 * The monetised edition's launcher activity.
 *
 * It adds nothing to the screen: the banner slots that used to sit here have been
 * removed with the rest of AdMob. What distinguishes this edition now is not what
 * it puts on the screen but what it knows about access - the trial clock and the
 * Google Play unlock, both created by LicenceFactory and both entirely inside
 * this flavour's source set.
 *
 * The `basic` edition builds its own empty MainActivity subclass and pulls in
 * none of the Play Billing or Firebase code, so its APK stays ad-free,
 * paywall-free and permission-for-permission identical to before.
 */
public class MainActivity extends CalculatorActivity {
}
