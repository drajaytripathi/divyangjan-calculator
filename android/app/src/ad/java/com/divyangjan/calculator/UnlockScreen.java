package com.divyangjan.calculator;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;

/**
 * The unlock screen: what the unlock gives, the price from Play, an "Unlock"
 * button, a "Restore purchase" button and a "Redeem code" box.
 *
 * <p>It offers no other way to pay and mentions none, which is what Play's policy
 * requires. The price is whatever Play returned; there is no hard-coded amount
 * anywhere in this class.
 */
final class UnlockScreen {

    private static final String REDEEM_BASE =
            "https://play.google.com/redeem?code=";

    private final Activity host;
    private final Billing billing;

    UnlockScreen(Activity host, Billing billing) {
        this.host = host;
        this.billing = billing;
    }

    /** Shows the screen for the current state. */
    void show(Licence.State state, Integer daysLeft, boolean pending) {
        LinearLayout root = new LinearLayout(host);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        root.setPadding(dp(20), dp(24), dp(20), dp(24));

        ScrollView scroll = new ScrollView(host);
        LinearLayout box = new LinearLayout(host);
        box.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(box);

        TextView title = text("Unlock the full calculator", 22, true);
        box.addView(title);

        box.addView(text(
                "One-time purchase, no subscription. Unlocks every feature for "
                        + "ever on this Google account, with no further need for "
                        + "the internet.", 16, false));

        String price = billing.priceText();
        TextView priceLine = text(
                pending ? "Your payment is being processed."
                        : (price != null ? "Price: " + price
                                : "Price: shown by Google Play"),
                18, true);
        priceLine.setPadding(0, dp(16), 0, 0);
        box.addView(priceLine);

        Button unlock = button("Unlock - " + (price != null ? price : "see Play"));
        unlock.setOnClickListener(v -> billing.launch());
        box.addView(unlock, block());

        Button restore = button("Restore purchase");
        restore.setOnClickListener(v -> billing.onResume());
        box.addView(restore, block());

        box.addView(text(
                "You can also choose \"Redeem code\" from the payment-method list "
                        + "in Google's purchase sheet.", 14, false));

        EditText code = new EditText(host);
        code.setHint("Promo code (optional)");
        code.setSingleLine();
        box.addView(code, block());

        Button redeem = button("Open Google Play redeem page");
        redeem.setOnClickListener(v -> openRedeem(code.getText().toString().trim()));
        box.addView(redeem, block());

        box.addView(text(
                "The app works offline. It connects to the internet only to confirm "
                        + "your trial start date once and to handle the Google Play "
                        + "purchase.", 13, false));

        // When the trial is expired (READ_ONLY), the unlock screen is compulsory
        // and cannot be backed out of until unlocked. Show "Back" only if still in trial or purchased.
        if (state != Licence.State.READ_ONLY) {
            Button back = button("Back");
            back.setOnClickListener(v -> host.onBackPressed());
            box.addView(back, block());
        }

        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        host.setContentView(root);
    }

    /** Opens Play's redeem page, with the code URL-encoded when one is typed. */
    private void openRedeem(String code) {
        String url = REDEEM_BASE;
        if (!code.isEmpty()) {
            try { url += URLEncoder.encode(code, "UTF-8"); }
            catch (UnsupportedEncodingException ignored) { }
        }
        try {
            host.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (ActivityNotFoundException none) {
            Toast.makeText(host,
                    "No app can open the Play redeem page. "
                            + "Open the Play Store and choose Redeem code.",
                    Toast.LENGTH_LONG).show();
        }
    }

    private TextView text(String s, int sp, boolean bold) {
        TextView t = new TextView(host);
        t.setText(s);
        t.setTextSize(sp);
        if (bold) t.setTypeface(t.getTypeface(), android.graphics.Typeface.BOLD);
        t.setTextColor(Color.rgb(24, 28, 34));
        t.setPadding(0, dp(8), 0, dp(8));
        return t;
    }

    private Button button(String s) {
        Button b = new Button(host);
        b.setText(s);
        b.setAllCaps(false);
        return b;
    }

    private LinearLayout.LayoutParams block() {
        LinearLayout.LayoutParams p =
                new LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.setMargins(0, dp(8), 0, dp(8));
        return p;
    }

    private int dp(int v) {
        return Math.round(v * host.getResources().getDisplayMetrics().density);
    }
}
