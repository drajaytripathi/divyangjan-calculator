package com.divyangjan.calculator;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * The access rules, exercised with a fake clock and fake stored values: no device,
 * no Firebase, no Play. Every case in section 3 of the specification is here.
 */
public class AccessRulesTest {

    private static final long DAY = 24L * 60 * 60 * 1000;

    /** The trial start, and the last confirmed time being the same day. */
    private static final long START = 1_700_000_000_000L;

    private final AccessRules r = new AccessRules();

    @Test public void ownedIsAlwaysFull() {
        assertEquals(Licence.State.FULL_PURCHASED,
                r.state(true, false, START, START, START + 99 * DAY));
        assertNull(r.daysLeft(true, START, START, START));
    }

    @Test public void day0IsFullTrial() {
        assertEquals(Licence.State.FULL_TRIAL,
                r.state(false, true, START, START, START));
        assertEquals(Integer.valueOf(45), r.daysLeft(false, START, START, START));
    }

    @Test public void day44IsStillFullTrial() {
        assertEquals(Licence.State.FULL_TRIAL,
                r.state(false, true, START, START, START + 44 * DAY));
        assertEquals(Integer.valueOf(1), r.daysLeft(false, START, START, START + 44 * DAY));
    }

    @Test public void day45IsReadOnly() {
        assertEquals(Licence.State.READ_ONLY,
                r.state(false, true, START, START, START + 45 * DAY));
        assertEquals(Integer.valueOf(0), r.daysLeft(false, START, START, START + 45 * DAY));
        assertTrue(r.readOnly(false, true, START, START, START + 45 * DAY));
    }

    @Test public void day46IsReadOnly() {
        assertEquals(Licence.State.READ_ONLY,
                r.state(false, true, START, START, START + 46 * DAY));
    }

    @Test public void clockSetBackwardsDoesNotExtendTheTrial() {
        // The phone says it is day 30, but day 46 was already confirmed.
        assertEquals(Licence.State.READ_ONLY,
                r.state(false, true, START, START + 46 * DAY, START + 30 * DAY));
    }

    @Test public void confirmedClockBackwardsKeepsCountGoing() {
        // Once day 46 is confirmed, the app counts from there even if the clock
        // is rewound further. (firstSeen is day 0: a confirmed time can never
        // precede the trial start, so lastConfirmed >= firstSeen always holds.)
        assertEquals(Licence.State.READ_ONLY,
                r.state(false, true, START, START + 46 * DAY, START + 20 * DAY));
    }

    @Test public void firstLaunchOfflineAllowsSevenDaysOfWork() {
        // Provisional start date, never confirmed by the server.
        assertEquals(Licence.State.FULL_TRIAL,
                r.state(false, false, START, START, START + 6 * DAY));
        assertEquals(Licence.State.FULL_TRIAL,
                r.state(false, false, START, START, START + 7 * DAY - 1));
    }

    @Test public void sevenDaysOfflineWithoutAConfirmationIsReadOnly() {
        // Still not a paywall: the message asks the user to connect once.
        assertEquals(Licence.State.READ_ONLY,
                r.state(false, false, START, START, START + 7 * DAY));
    }

    @Test public void serverDateEarlierThanTheProvisionalDateIsUsed() {
        assertEquals(r.reconcileFirstSeen(START + 5 * DAY, START), START);
        assertEquals(r.reconcileFirstSeen(START, START + 5 * DAY), START);
    }

    @Test public void lastConfirmedNeverMovesBackwards() {
        assertEquals(START + 5 * DAY, r.advanceConfirmed(START + 5 * DAY, START));
        assertEquals(START + 5 * DAY, r.advanceConfirmed(START, START + 5 * DAY));
    }

    @Test public void expiredFlagPreventsTrialReactivation() {
        // Even if dates or clock are rewound completely back to day 0, an expired flag keeps it READ_ONLY.
        assertEquals(Licence.State.READ_ONLY,
                r.state(false, true, true, START, START, START));
        assertEquals(Integer.valueOf(0),
                r.daysLeft(false, true, START, START, START));
    }

    @Test public void anOwnedUserSkipsAllOfIt() {
        assertFalse(r.readOnly(true, false, START, START, START + 500 * DAY));
        assertTrue(r.state(true, false, START, START, START).equals(Licence.State.FULL_PURCHASED));
    }
}
