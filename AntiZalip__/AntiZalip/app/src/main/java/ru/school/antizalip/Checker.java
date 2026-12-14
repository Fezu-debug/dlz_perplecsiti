package ru.school.antizalip;

import android.app.KeyguardManager;
import android.content.Context;
import android.os.PowerManager;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Одна проверка: что открыто на экране, считаем ли попадание, предупреждать ли, удалять ли. */
final class Checker {
    private Checker() {}

    private static final long LOOKBACK_MIN_MS = 3L * 60 * 1000;
    private static final long LOOKBACK_MAX_MS = 90L * 60 * 1000;
    private static final int NOTIF_LAST = 2002;
    private static final int NOTIF_HIT = 2003;
    private static final int NOTIF_DONE = 2004;

    /** dry = пробная проверка: только пишет в журнал, ничего не считает. */
    static void run(Context c, boolean dry) {
        Prefs p = new Prefs(c);
        long now = System.currentTimeMillis();

        if (!dry && !p.enabled()) return;

        if (!Util.hasUsageAccess(c)) {
            p.log("Нет доступа к статистике использования — проверка невозможна");
            if (!dry) Blocker.accessLost(c);
            return;
        }
        if (!dry) {
            Blocker.accessBack(c);
            p.touchActive(now);
        }

        if (!dry) {
            PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
            KeyguardManager km = (KeyguardManager) c.getSystemService(Context.KEYGUARD_SERVICE);
            if (pm != null && !pm.isInteractive()) return;      // экран выключен
            if (km != null && km.isKeyguardLocked()) return;    // телефон заблокирован
        }

        String fg = Foreground.current(c, now);
        Set<String> monitored = p.monitored();

        if (dry) {
            if (fg == null) {
                p.log("ТЕСТ: не удалось определить, что открыто");
            } else {
                p.log("ТЕСТ: открыто «" + Util.label(c, fg) + "» — "
                        + (monitored.contains(fg) ? "в списке «ненужных»" : "не в списке"));
            }
            return;
        }

        String hitPkg = null;
        if (fg != null && monitored.contains(fg)) {
            hitPkg = fg;
        } else {
            // Короткие заходы между проверками тоже считаются: если с прошлой проверки приложение
            // из списка суммарно было открыто 3+ минут, это попадание, даже если сейчас оно закрыто.
            long from = p.lastProcessed();
            if (from == 0) from = now;
            from = Math.max(from, now - LOOKBACK_MAX_MS);
            long best = 0;
            for (java.util.Map.Entry<String, Long> en : Foreground.scan(c, now, from, monitored).total.entrySet()) {
                if (en.getValue() >= LOOKBACK_MIN_MS && en.getValue() > best) { best = en.getValue(); hitPkg = en.getKey(); }
            }
            if (hitPkg != null) p.log("По истории: «" + Util.label(c, hitPkg) + "» было открыто ~" + (best / 60000) + " мин");
        }
        p.setLastProcessed(now);
        if (hitPkg == null) return;

        List<Prefs.Hit> hits = new ArrayList<>(p.activeHits(now));
        hits.add(new Prefs.Hit(hitPkg, now));
        int n = hits.size();
        int deleteAt = p.deleteAt();
        String name = Util.label(c, hitPkg);
        p.log("Поймал: " + name + " (попадание " + n + " из " + deleteAt + ")");

        if (n >= deleteAt) {
            LinkedHashSet<String> targets = new LinkedHashSet<>();
            targets.add(hits.get(n - 1).pkg);                  // где поймали сейчас
            if (n >= 2) targets.add(hits.get(n - 2).pkg);      // где поймали в прошлый раз
            p.saveHits(new ArrayList<>());
            StringBuilder names = new StringBuilder();
            for (String pkg : targets) {
                if (names.length() > 0) names.append(", ");
                names.append(Util.label(c, pkg));
            }
            Notifier.warn(c, NOTIF_DONE, "Удаляю: " + names, "Ты залип слишком много раз. Счётчик сброшен.");
            for (String pkg : targets) Uninstaller.uninstall(c, pkg);
            return;
        }

        p.saveHits(hits);
        if (n == deleteAt - 1) {
            boolean blocked = Blocker.block(c, Blocker.BLOCK_MS);
            Notifier.warn(c, NOTIF_LAST, "Последнее предупреждение!",
                    blocked ? "Все «ненужные» приложения заблокированы на час. Счётчик не сбросится, пока не пройдёт 2 часа без попаданий. Сядешь снова — удалю."
                            : "Ты в «" + name + "». Ещё одно попадание — и я удалю приложения. Закрой его сейчас.");
        } else {
            Notifier.warn(c, NOTIF_HIT, "Замечено: " + name,
                    "Попаданий: " + n + " из " + deleteAt + ". Если 2 часа не залипать, счётчик обнулится.");
        }
    }
}
