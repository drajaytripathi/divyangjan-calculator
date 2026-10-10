package com.divyangjan.calculator;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;

/**
 * The monetised edition's launcher activity.
 *
 * Identical to the ad-free build, except that it inserts a banner at the top and
 * a banner at the bottom of the calculator screen, each sized from 5% of the
 * screen height.
 *
 * Every piece of advertising code lives in this flavour (this class, AdSlots,
 * the AdMob SDK and the APPLICATION_ID meta-data). The shared
 * CalculatorActivity has no knowledge of ads at all, so the `basic` APK is
 * built from completely ad-free sources.
 */
public class MainActivity extends CalculatorActivity {

    @Override void calculator() {
        super.calculator();
        if (!AdSlots.ENABLED) return;
        AdSlots.init(this);

        LinearLayout root = contentRoot();
        if (root == null) return;
        int slot = AdSlots.slotHeightPx(this);

        // Append the bottom banner first, then insert the top one at index 0:
        // the screen becomes [top banner | web view | menu | bottom banner].
        root.addView(AdSlots.createSlot(this, false),
            new LinearLayout.LayoutParams(-1, slot, Gravity.CENTER_HORIZONTAL));
        root.addView(AdSlots.createSlot(this, true), 0,
            new LinearLayout.LayoutParams(-1, slot, Gravity.CENTER_HORIZONTAL));
    }

    @Override protected void onDestroy() {
        AdSlots.destroy();
        super.onDestroy();
    }

    /** The LinearLayout the base class has just passed to setContentView(). */
    private LinearLayout contentRoot() {
        View content = findViewById(android.R.id.content);
        if (!(content instanceof ViewGroup)) return null;
        ViewGroup group = (ViewGroup) content;
        if (group.getChildCount() == 0) return null;
        View child = group.getChildAt(0);
        return (child instanceof LinearLayout) ? (LinearLayout) child : null;
    }
}