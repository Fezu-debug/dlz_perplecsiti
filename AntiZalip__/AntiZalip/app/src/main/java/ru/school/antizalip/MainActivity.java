package ru.school.antizalip;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class MainActivity extends Activity {
    private static final String ADB_COMMAND = "adb shell dpm set-device-owner ru.school.antizalip/.AdminReceiver";
    private static final String[] KNOWN_BAD = {
            "com.zhiliaoapp.musically",      // TikTok
            "com.ss.android.ugc.trill",      // TikTok (другая версия)
            "com.google.android.youtube",    // YouTube
            "com.supercell.clashroyale",     // Clash Royale
            "com.supercell.brawlstars"       // Brawl Stars
    };

    private final int BG = Color.rgb(16, 20, 28);
    private final int CARD = Color.rgb(28, 35, 48);
    private final int CARD_ALT = Color.rgb(38, 52, 71);
    private final int TEXT = Color.rgb(244, 246, 250);
    private final int MUTED = Color.rgb(167, 177, 196);
    private final int ACCENT = Color.rgb(139, 200, 255);
    private final int BORDER = Color.rgb(52, 64, 82);
    private final int GOOD = Color.rgb(120, 220, 150);
    private final int BAD = Color.rgb(255, 150, 150);

    private LinearLayout content;
    private Prefs prefs;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);
        prefs = new Prefs(this);
        if (!prefs.appsChosen()) {
            Set<String> defaults = new HashSet<>();
            for (String pkg : KNOWN_BAD) if (Util.isInstalled(this, pkg)) defaults.add(pkg);
            prefs.setMonitored(defaults);
        }
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
        buildScreen();
    }

    @Override
    protected void onResume() {
        super.onResume();
        cleanPending();
        Blocker.refresh(this);
        Planner.scheduleNext(this);
        buildScreen();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        buildScreen();
    }

    private void cleanPending() {
        Set<String> pend = prefs.pending();
        Set<String> still = new HashSet<>();
        for (String pkg : pend) if (Util.isInstalled(this, pkg)) still.add(pkg);
        if (still.size() != pend.size()) prefs.setPending(still);
    }

    private void buildScreen() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(BG);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(18), dp(18), dp(18), dp(28));
        scroll.addView(content, new ScrollView.LayoutParams(-1, -2));
        setContentView(scroll);

        content.addView(text("Антизалип", 28, TEXT, true), params(-1, -2, 0, 0, 0, 16));

        buildToggleCard();
        buildPendingCard();
        buildPermissionsCard();
        buildAppsCard();
        buildRulesCard();
        buildOwnerCard();
        buildLogCard();
    }

    // ---------- включение ----------
    private void buildToggleCard() {
        boolean on = prefs.enabled();
        LinearLayout box = card();
        box.addView(text(on ? "Защита включена" : "Защита выключена", 20, on ? GOOD : BAD, true), params(-1, -2, 0, 0, 0, 6));
        List<Prefs.Hit> hits = prefs.activeHits(System.currentTimeMillis());
        box.addView(text("Сегодня в «ненужных»: " + Foreground.minutesToday(this, prefs.monitored()) + " мин", 13, MUTED, false), params(-1, -2, 0, 0, 0, 2));
        box.addView(text("Попаданий сейчас: " + hits.size() + " из " + prefs.deleteAt(), 13, MUTED, false), params(-1, -2, 0, 0, 0, on ? 0 : 12));
        if (prefs.blockUntil() > System.currentTimeMillis()) {
            box.addView(text("Приложения заблокированы до " + Util.timeText(prefs.blockUntil()), 13, BAD, false), params(-1, -2, 0, 4, 0, 0));
        }

        if (!on) {
            // Включить можно, выключить потом нельзя.
            Button enable = primaryButton("Включить защиту");
            enable.setOnClickListener(v -> {
                if (!Util.hasUsageAccess(this)) {
                    Toast.makeText(this, "Сначала выдай доступ к статистике использования (ниже)", Toast.LENGTH_LONG).show();
                    return;
                }
                if (prefs.monitored().isEmpty()) {
                    Toast.makeText(this, "Сначала выбери «ненужные» приложения", Toast.LENGTH_LONG).show();
                    return;
                }
                confirm("Включить защиту?", "Выключить её потом будет нельзя.", () -> {
                    prefs.setEnabled(true);
                    prefs.touchActive(System.currentTimeMillis());
                    prefs.log("Защита включена");
                    Planner.scheduleNext(this);
                    buildScreen();
                });
            });
            box.addView(enable, params(-1, 50, 0, 0, 0, 8));
        }

        Button test = secondaryButton("Тест: что открыто через 10 секунд");
        test.setOnClickListener(v -> {
            if (!Util.hasUsageAccess(this)) {
                Toast.makeText(this, "Сначала выдай доступ к статистике использования", Toast.LENGTH_LONG).show();
                return;
            }
            Planner.scheduleTest(this);
            Toast.makeText(this, "Открой любое приложение, через 10 секунд запишу в журнал", Toast.LENGTH_LONG).show();
        });
        box.addView(test, params(-1, 44, 0, on ? 12 : 0, 0, 0));
        content.addView(box, params(-1, -2, 0, 0, 0, 14));
    }

    // ---------- удаления, ждущие «ОК» ----------
    private void buildPendingCard() {
        Set<String> pend = prefs.pending();
        if (pend.isEmpty()) return;
        LinearLayout box = card();
        box.addView(text("Ждут удаления", 17, BAD, true), params(-1, -2, 0, 0, 0, 8));
        for (String pkg : pend) {
            Button b = primaryButton("Удалить: " + Util.label(this, pkg));
            b.setOnClickListener(v -> startActivity(new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + pkg))));
            box.addView(b, params(-1, 46, 0, 0, 0, 8));
        }
        content.addView(box, params(-1, -2, 0, 0, 0, 14));
    }

    // ---------- разрешения ----------
    private void buildPermissionsCard() {
        LinearLayout box = card();
        box.addView(text("Разрешения", 17, TEXT, true), params(-1, -2, 0, 0, 0, 8));

        boolean usage = Util.hasUsageAccess(this);
        addPermissionRow(box, "Доступ к статистике использования (обязательно)", usage, "Выдать", () -> {
            try { startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)); }
            catch (Exception e) { Toast.makeText(this, "Открой: Настройки → Приложения → Специальный доступ → Статистика использования", Toast.LENGTH_LONG).show(); }
        });

        boolean notif = Build.VERSION.SDK_INT < 33
                || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        addPermissionRow(box, "Уведомления", notif, "Выдать", () -> {
            if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        });

        PowerManager powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        boolean systemBatteryOk = powerManager != null && powerManager.isIgnoringBatteryOptimizations(getPackageName());
        boolean battery = systemBatteryOk || prefs.batteryConfirmed();
        addPermissionRow(box, "Работа в фоне без ограничений батареи", battery, "Открыть", () -> {
            try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); }
            catch (Exception e) { Toast.makeText(this, "Настройки → Батарея → Антизалип → Без ограничений", Toast.LENGTH_LONG).show(); }
        });
        if (!battery) {
            Button confirmed = tinyButton("Я уже включил (Без ограничений в HyperOS)");
            confirmed.setOnClickListener(v -> { prefs.setBatteryConfirmed(true); buildScreen(); });
            box.addView(confirmed, params(-2, 34, 0, 0, 0, 8));
        }
        content.addView(box, params(-1, -2, 0, 0, 0, 14));
    }

    private void addPermissionRow(LinearLayout box, String label, boolean ok, String buttonText, Runnable action) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        TextView t = text((ok ? "✓ " : "✗ ") + label, 13, ok ? GOOD : TEXT, false);
        row.addView(t, new LinearLayout.LayoutParams(0, -2, 1));
        if (!ok) {
            Button b = tinyButton(buttonText);
            b.setOnClickListener(v -> action.run());
            row.addView(b, params(-2, 34, 6, 0, 0, 0));
        }
        box.addView(row, params(-1, -2, 0, 0, 0, 8));
    }

    // ---------- список «ненужных» ----------
    private void buildAppsCard() {
        LinearLayout box = card();
        box.addView(text("«Ненужные» приложения", 17, TEXT, true), params(-1, -2, 0, 0, 0, 8));
        Set<String> mon = prefs.monitored();
        if (mon.isEmpty()) {
            box.addView(text("Список пуст. Выбери приложения, которые отвлекают.", 13, MUTED, false), params(-1, -2, 0, 0, 0, 10));
        } else {
            List<String> names = new ArrayList<>();
            for (String pkg : mon) names.add(Util.label(this, pkg));
            Collections.sort(names);
            box.addView(text(String.join(", ", names), 14, MUTED, false), params(-1, -2, 0, 0, 0, 10));
        }
        Button choose = secondaryButton("Выбрать приложения");
        choose.setOnClickListener(v -> showAppPicker());
        box.addView(choose, params(-1, 44, 0, 0, 0, 0));
        content.addView(box, params(-1, -2, 0, 0, 0, 14));
    }

    private void showAppPicker() {
        PackageManager pm = getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> infos = pm.queryIntentActivities(main, 0);
        final List<String> pkgs = new ArrayList<>();
        final List<String> labels = new ArrayList<>();
        List<String[]> pairs = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ResolveInfo ri : infos) {
            String pkg = ri.activityInfo.packageName;
            if (pkg.equals(getPackageName()) || !seen.add(pkg)) continue;
            pairs.add(new String[]{ri.loadLabel(pm).toString(), pkg});
        }
        pairs.sort((a, b) -> a[0].compareToIgnoreCase(b[0]));
        final Set<String> chosen = prefs.monitored();
        boolean[] checked = new boolean[pairs.size()];
        for (int i = 0; i < pairs.size(); i++) {
            labels.add(pairs.get(i)[0]);
            pkgs.add(pairs.get(i)[1]);
            checked[i] = chosen.contains(pairs.get(i)[1]);
        }
        new AlertDialog.Builder(this)
                .setTitle("Какие приложения отвлекают?")
                .setMultiChoiceItems(labels.toArray(new String[0]), checked, (d, which, isChecked) -> {
                    if (isChecked) chosen.add(pkgs.get(which)); else chosen.remove(pkgs.get(which));
                })
                .setNegativeButton("Отмена", null)
                .setPositiveButton("Сохранить", (d, w) -> {
                    if (prefs.locked(System.currentTimeMillis())) chosen.addAll(prefs.monitored()); // убирать нельзя, только добавлять
                    prefs.setMonitored(chosen);
                    buildScreen();
                })
                .show();
    }

    // ---------- правила ----------
    private void buildRulesCard() {
        LinearLayout box = card();
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(text("Правило: 4-е попадание — блок на час, 5-е — удаление", 14, TEXT, true), new LinearLayout.LayoutParams(0, -2, 1));
        box.addView(row, params(-1, -2, 0, 0, 0, 0));
        content.addView(box, params(-1, -2, 0, 0, 0, 14));
    }

    // ---------- режим владельца ----------
    private void buildOwnerCard() {
        boolean owner = Uninstaller.isDeviceOwner(this);
        LinearLayout box = card();
        box.addView(text("Удаление без «ОК»", 17, TEXT, true), params(-1, -2, 0, 0, 0, 8));
        if (owner) {
            box.addView(text("✓ Удаляет само, без «ОК»", 13, GOOD, false), params(-1, -2, 0, 0, 0, 10));
            if (prefs.locked(System.currentTimeMillis())) {
                box.addView(text("🔒 Защита работает — снять режим нельзя. Список можно только пополнять.", 13, MUTED, false), params(-1, -2, 0, 0, 0, 0));
                content.addView(box, params(-1, -2, 0, 0, 0, 14));
                return;
            }
            Button off = secondaryButton("Снять режим владельца");
            off.setTextColor(BAD);
            off.setOnClickListener(v -> confirm("Снять режим владельца?",
                    "После этого удаление снова потребует твоего нажатия «ОК».", () -> {
                        try {
                            DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
                            Blocker.harden(this, false);
                            dpm.clearDeviceOwnerApp(getPackageName());
                            prefs.log("Режим владельца снят");
                        } catch (Exception e) {
                            Toast.makeText(this, "Не удалось снять режим", Toast.LENGTH_LONG).show();
                        }
                        buildScreen();
                    }));
            box.addView(off, params(-1, 42, 0, 0, 0, 0));
        } else {
            TextView cmd = text(ADB_COMMAND, 12, ACCENT, false);
            cmd.setTypeface(Typeface.MONOSPACE);
            cmd.setTextIsSelectable(true);
            box.addView(cmd, params(-1, -2, 0, 0, 0, 0));
        }
        content.addView(box, params(-1, -2, 0, 0, 0, 14));
    }

    // ---------- журнал ----------
    private void buildLogCard() {
        LinearLayout box = card();
        box.addView(text("Журнал", 17, TEXT, true), params(-1, -2, 0, 0, 0, 8));
        List<String> lines = prefs.logLines();
        if (lines.isEmpty()) {
            box.addView(text("Пока пусто.", 13, MUTED, false), params(-1, -2, 0, 0, 0, 0));
        } else {
            int shown = Math.min(15, lines.size());
            for (int i = 0; i < shown; i++) box.addView(text(lines.get(i), 12, MUTED, false), params(-1, -2, 0, 0, 0, 4));
        }
        content.addView(box, params(-1, -2, 0, 0, 0, 4));
    }

    // ---------- помощники ----------
    private void confirm(String title, String message, Runnable onYes) {
        new AlertDialog.Builder(this)
                .setTitle(title)
                .setMessage(message)
                .setNegativeButton("Отмена", null)
                .setPositiveButton("Да", (d, w) -> onYes.run())
                .show();
    }

    private LinearLayout card() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(14), dp(13), dp(14), dp(13));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(CARD);
        bg.setCornerRadius(dp(18));
        bg.setStroke(dp(1), BORDER);
        box.setBackground(bg);
        return box;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(value);
        t.setTextSize(size);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return t;
    }

    private Button smallButton(String label, boolean selected) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextSize(12);
        b.setAllCaps(false);
        b.setMinHeight(0);
        b.setMinimumHeight(0);
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        b.setPadding(dp(8), 0, dp(8), 0);
        b.setTextColor(selected ? Color.rgb(16, 29, 41) : ACCENT);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(selected ? ACCENT : CARD_ALT);
        bg.setCornerRadius(dp(13));
        if (!selected) bg.setStroke(dp(1), BORDER);
        b.setBackground(bg);
        return b;
    }

    private Button primaryButton(String label) {
        Button b = smallButton(label, true);
        b.setTextSize(15);
        b.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return b;
    }

    private Button secondaryButton(String label) {
        Button b = smallButton(label, false);
        b.setTextSize(14);
        return b;
    }

    private Button tinyButton(String label) {
        Button b = smallButton(label, false);
        b.setTextSize(12);
        return b;
    }

    private LinearLayout.LayoutParams params(int width, int height, int left, int top, int right, int bottom) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(width < 0 ? width : dp(width), height < 0 ? height : dp(height));
        lp.setMargins(dp(left), dp(top), dp(right), dp(bottom));
        return lp;
    }

    private int dp(float value) { return (int) (value * getResources().getDisplayMetrics().density + 0.5f); }
}
