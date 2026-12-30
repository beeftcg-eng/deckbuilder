package com.beeftcg.deckbuilder;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * Opens the website in the phone's browser, which keeps a copy that works offline. That copy is made
 * the first time the app opens, so a first start with no internet has nothing to show: instead of the
 * browser's "You're offline" page, this says why and opens the app by itself once there's a connection.
 */
public class FirstRunLauncherActivity extends LauncherActivity {
    private static final String OPENED_ONLINE = "openedOnline";
    private ConnectivityManager.NetworkCallback waiting;
    private boolean launched;
    private boolean visible;

    private SharedPreferences prefs() {
        return getSharedPreferences("launcher", Context.MODE_PRIVATE);
    }

    private ConnectivityManager connectivity() {
        return (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
    }

    private boolean online() {
        ConnectivityManager cm = connectivity();
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    // Called by onCreate, before the browser is started.
    @Override
    protected boolean shouldLaunchImmediately() {
        if (online()) {
            prefs().edit().putBoolean(OPENED_ONLINE, true).apply();
            return true;
        }
        return prefs().getBoolean(OPENED_ONLINE, false);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (isFinishing() || shouldLaunchImmediately()) return;
        showWaiting();
        waiting = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) runOnUiThread(() -> open());
            }
        };
        connectivity().registerNetworkCallback(
                new NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), waiting);
    }

    private void open() {
        // Android doesn't let an app in the background open a screen; onResume tries again.
        if (!visible || launched || isFinishing() || isDestroyed()) return;
        launched = true;
        stopWaiting();
        prefs().edit().putBoolean(OPENED_ONLINE, true).apply();
        launchTwa();
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        if (waiting != null && online()) open();
    }

    @Override
    protected void onPause() {
        visible = false;
        super.onPause();
    }

    private void showWaiting() {
        float dp = getResources().getDisplayMetrics().density;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding((int) (32 * dp), (int) (32 * dp), (int) (32 * dp), (int) (32 * dp));
        box.setBackgroundColor(getColor(R.color.app_background));

        TextView title = new TextView(this);
        title.setText(R.string.first_run_title);
        title.setTextSize(22);
        title.setTextColor(Color.WHITE);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView body = new TextView(this);
        body.setText(R.string.first_run_body);
        body.setTextSize(16);
        body.setTextColor(0xFFC8C8D4);
        body.setGravity(Gravity.CENTER);
        body.setPadding(0, (int) (12 * dp), 0, (int) (24 * dp));
        box.addView(body);

        // For a connection Android can't confirm (it couldn't reach Google's check, but the site may work).
        Button retry = new Button(this);
        retry.setText(R.string.first_run_try);
        retry.setOnClickListener(v -> {
            if (connectivity().getActiveNetwork() != null) open();
        });
        box.addView(retry, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        setContentView(box);
    }

    private void stopWaiting() {
        if (waiting == null) return;
        connectivity().unregisterNetworkCallback(waiting);
        waiting = null;
    }

    @Override
    protected void onDestroy() {
        stopWaiting();
        super.onDestroy();
    }
}
