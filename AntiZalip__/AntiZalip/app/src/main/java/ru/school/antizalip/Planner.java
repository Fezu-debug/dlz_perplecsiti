package ru.school.antizalip;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

/**
 * Планирует случайные проверки: следующая проверка через случайное время после предыдущей.
 */
final class Planner {
    private Planner() {}

    private static final int REQ_CHECK = 5101;
    private static final int REQ_TEST = 5102;
    private static final long STALE_MS = 5L * 60 * 1000; // пропущенные больше чем на 5 минут проверки выбрасываем

    /** Ставит будильник на ближайшую запланированную проверку (или снимает, если защита выключена). */
    static void scheduleNext(Context c) {
        Prefs p = new Prefs(c);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = pending(c, REQ_CHECK, false);
        Blocker.harden(c, p.locked(System.currentTimeMillis()));
        if (!p.enabled()) {
            am.cancel(pi);
            return;
        }
        long now = System.currentTimeMillis();
        List<Long> plan = new ArrayList<>();
        for (long t : p.plan()) if (t > now - STALE_MS) plan.add(t);

        if (plan.isEmpty()) {
            // Без окон и слотов: каждая следующая проверка через случайное время после предыдущей
            // (минимум 4 минуты, в среднем около 30, до 80). Границ, которые можно вычислить, нет.
            java.security.SecureRandom r = new java.security.SecureRandom();
            double delayMin = 4 + (-Math.log(1 - r.nextDouble())) * 26;
            if (delayMin > 80) delayMin = 80;
            plan.add(now + (long) (delayMin * 60_000));
        }
        Collections.sort(plan);
        p.savePlan(plan);
        long next = plan.get(0);
        long bu = p.blockUntil() == 0 ? 0 : now + Math.max(0, p.blockElapsedEnd() - android.os.SystemClock.elapsedRealtime());
        if (bu > now && bu < next) next = bu; // проснуться и снять блокировку вовремя
        setAlarm(am, next, pi);
    }

    /** Убирает из плана проверки, время которых уже пришло. */
    static boolean consumeDue(Context c) {
        Prefs p = new Prefs(c);
        long now = System.currentTimeMillis();
        List<Long> plan = new ArrayList<>();
        for (long t : p.plan()) if (t > now + 5000L) plan.add(t);
        boolean due = plan.size() < p.plan().size();
        p.savePlan(plan);
        return due;
    }

    /** Пробная проверка через 10 секунд: ничего не считает и не удаляет, только пишет в журнал. */
    static void scheduleTest(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        setAlarm(am, System.currentTimeMillis() + 10_000L, pending(c, REQ_TEST, true));
    }

    static void setAlarm(AlarmManager am, long atMillis, PendingIntent pi) {
        boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
        if (exact) {
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pi);
                return;
            } catch (SecurityException ignored) { }
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pi);
    }

    private static PendingIntent pending(Context c, int code, boolean test) {
        Intent i = new Intent(c, CheckReceiver.class);
        if (test) i.putExtra(CheckReceiver.EXTRA_TEST, true);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
