package ru.school.antizalip;

import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.SystemClock;
import android.provider.Settings;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/** Блокировка «ненужных» приложений на заданное время (работает только в режиме владельца устройства). */
final class Blocker {
    private Blocker() {}

    static final long BLOCK_MS = 60L * 60 * 1000;

    private static String[] installed(Context c, Set<String> pkgs) {
        List<String> l = new ArrayList<>();
        for (String p : pkgs) if (Util.isInstalled(c, p)) l.add(p);
        return l.toArray(new String[0]);
    }

    static void setSuspended(Context c, boolean on) {
        DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
        if (dpm == null) return;
        Prefs p = new Prefs(c);
        String[] arr = installed(c, p.monitored());
        if (arr.length == 0) return;
        try {
            dpm.setPackagesSuspended(new ComponentName(c, AdminReceiver.class), arr, on);
        } catch (Exception e) {
            p.log("Блокировка не вышла: " + e.getClass().getSimpleName());
        }
    }

    /** Блокирует «ненужные» приложения на durationMs (если уже блокированы дольше, срок не сокращается). */
    static boolean block(Context c, long durationMs) {
        Prefs p = new Prefs(c);
        if (!Uninstaller.isDeviceOwner(c)) {
            p.log("Блокировка недоступна: нужен режим владельца устройства");
            return false;
        }
        long now = System.currentTimeMillis();
        long until = Math.max(p.blockUntil(), now + durationMs);
        long left = until - now;
        p.setBlockUntil(until);
        p.setBlockMonotonic(SystemClock.elapsedRealtime() + left, bootCount(c));
        setSuspended(c, true);
        p.log("Приложения заблокированы на " + ((left + 59_999L) / 60_000L) + " мин");
        return true;
    }

    static void unblock(Context c) {
        Prefs p = new Prefs(c);
        if (Uninstaller.isDeviceOwner(c) && !p.accessBlocked()) setSuspended(c, false);
        p.setBlockUntil(0);
        p.log("Блокировка снята");
    }

    private static int bootCount(Context c) {
        return Settings.Global.getInt(c.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
    }

    /** Закончилась ли блокировка. В том же включении телефона считаем по часам, которые нельзя перевести. */
    static boolean expired(Context c) {
        Prefs p = new Prefs(c);
        if (p.blockUntil() == 0) return false;
        if (p.blockBoot() == bootCount(c) && p.blockBoot() != -1) {
            return SystemClock.elapsedRealtime() >= p.blockElapsedEnd();
        }
        return p.blockUntil() <= System.currentTimeMillis();
    }

    /** Вызывается при каждом пробуждении: если срок блокировки вышел, снимает её. */
    static void refresh(Context c) {
        if (expired(c)) unblock(c);
    }

    private static void restrict(DevicePolicyManager dpm, ComponentName admin, String r, boolean on) {
        try {
            if (on) dpm.addUserRestriction(admin, r); else dpm.clearUserRestriction(admin, r);
        } catch (Exception ignored) { }
    }

    /**
     * Пока замок включён (защита работала за последние 3 дня), закрывает обходы. Только в режиме владельца:
     * менять время, сбрасывать телефон, безопасный режим, новые пользователи и клоны, а также
     * удаление, остановка и очистка данных самого приложения.
     */
    static void harden(Context c, boolean on) {
        if (!Uninstaller.isDeviceOwner(c)) return;
        DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
        if (dpm == null) return;
        ComponentName admin = new ComponentName(c, AdminReceiver.class);
        restrict(dpm, admin, android.os.UserManager.DISALLOW_CONFIG_DATE_TIME, on);
        restrict(dpm, admin, android.os.UserManager.DISALLOW_FACTORY_RESET, on);
        restrict(dpm, admin, android.os.UserManager.DISALLOW_SAFE_BOOT, on);
        restrict(dpm, admin, android.os.UserManager.DISALLOW_ADD_USER, on);
        restrict(dpm, admin, "no_add_clone_profile", on);
        try { dpm.setUninstallBlocked(admin, c.getPackageName(), on); } catch (Exception ignored) { }
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            try {
                dpm.setUserControlDisabledPackages(admin,
                        on ? java.util.Collections.singletonList(c.getPackageName()) : new ArrayList<String>());
            } catch (Exception ignored) { }
        }
    }

    /** Доступ к статистике забрали: блокируем «ненужные» приложения, пока его не вернут. */
    static void accessLost(Context c) {
        Prefs p = new Prefs(c);
        if (p.accessBlocked() || !Uninstaller.isDeviceOwner(c)) return;
        setSuspended(c, true);
        p.setAccessBlocked(true);
        p.log("Доступ к статистике отозван — приложения заблокированы, пока его не вернёшь");
    }

    static void accessBack(Context c) {
        Prefs p = new Prefs(c);
        if (!p.accessBlocked()) return;
        p.setAccessBlocked(false);
        if (p.blockUntil() == 0) setSuspended(c, false);
        p.log("Доступ к статистике вернули — блокировка снята");
    }
}
