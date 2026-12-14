package ru.school.antizalip;

import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;

import java.time.Instant;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Разбор событий использования: что открыто на экране сейчас и сколько времени приложения там провели. */
final class Foreground {
    private Foreground() {}

    // Значения событий: 1 — окно приложения вышло на экран; 2, 23 и 24 — окно ушло с экрана или закрыто.
    private static final int RESUMED = 1;
    private static final int PAUSED = 2;
    private static final int STOPPED = 23;
    private static final int DESTROYED = 24;
    private static final long SCAN_MS = 24L * 60 * 60 * 1000;

    static final class Scan {
        /** Приложение, открытое сейчас (null, если ничего не найдено), и когда оно вышло на экран. */
        String fg;
        long fgStart;
        /** Завершённые заходы: пакет → миллисекунды (только нужные пакеты и только время после clipFrom). */
        final Map<String, Long> total = new HashMap<>();

        /** Суммарное время нужных приложений; заход, который идёт сейчас, учитывается при countOpen. */
        long sum(Set<String> only, long now, long clipFrom, boolean countOpen) {
            long s = 0L;
            for (Map.Entry<String, Long> e : total.entrySet()) {
                if (only.contains(e.getKey())) s += e.getValue();
            }
            if (countOpen && fg != null && only.contains(fg)) {
                s += Math.max(0L, now - Math.max(fgStart, clipFrom));
            }
            return s;
        }
    }

    /** Пакет приложения, которое открыто на экране прямо сейчас, или null, если не удалось определить. */
    static String current(Context c, long now) {
        return scan(c, now, now, null).fg;
    }

    /** Сколько минут сегодня (с полуночи по местному времени) прошло в приложениях из списка. Только для показа. */
    static long minutesToday(Context c, Set<String> only) {
        try {
            long now = System.currentTimeMillis();
            ZoneId z = ZoneId.systemDefault();
            long dayStart = Instant.ofEpochMilli(now).atZone(z).toLocalDate().atStartOfDay(z).toInstant().toEpochMilli();
            return scan(c, now, dayStart, only).sum(only, now, dayStart, Util.screenActive(c)) / 60_000L;
        } catch (Exception e) {
            return 0L;
        }
    }

    /**
     * Разбирает события за последние сутки. Приложение считается открытым, пока открыто хотя бы одно его окно.
     * clipFrom — с какого момента копить время (что раньше, не считается), only — для каких пакетов копить.
     */
    static Scan scan(Context c, long now, long clipFrom, Set<String> only) {
        Scan res = new Scan();
        UsageStatsManager usm = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
        if (usm == null) return res;
        UsageEvents events = usm.queryEvents(now - SCAN_MS, now);
        if (events == null) return res;
        Map<String, Set<String>> windows = new HashMap<>();   // пакет → его окна, открытые сейчас
        Map<String, Long> since = new HashMap<>();            // пакет → когда вышло первое из открытых окон
        UsageEvents.Event e = new UsageEvents.Event();
        while (events.hasNextEvent()) {
            events.getNextEvent(e);
            int type = e.getEventType();
            if (type != RESUMED && type != PAUSED && type != STOPPED && type != DESTROYED) continue;
            String pkg = e.getPackageName();
            if (pkg == null) continue;
            String cls = e.getClassName() == null ? "" : e.getClassName();
            long ts = e.getTimeStamp();
            Set<String> set = windows.get(pkg);
            if (type == RESUMED) {
                if (set == null) {
                    set = new HashSet<>();
                    windows.put(pkg, set);
                }
                if (set.isEmpty()) since.put(pkg, ts);
                set.add(cls);
            } else if (set != null && !set.isEmpty()) {
                if (!set.remove(cls)) {
                    // Нет имени окна у одного из событий: считаем, что закрылись все окна приложения.
                    if (cls.isEmpty() || set.contains("")) set.clear(); else continue;
                }
                if (set.isEmpty()) {
                    Long st = since.remove(pkg);
                    if (st != null && only != null && only.contains(pkg)) {
                        long from = Math.max(st, clipFrom);
                        if (ts > from) {
                            Long old = res.total.get(pkg);
                            res.total.put(pkg, (old == null ? 0L : old) + (ts - from));
                        }
                    }
                }
            }
        }
        // Открыто сейчас: приложение с открытым окном, которое вышло на экран позже всех.
        for (Map.Entry<String, Set<String>> en : windows.entrySet()) {
            if (en.getValue().isEmpty()) continue;
            Long st = since.get(en.getKey());
            if (st != null && st >= res.fgStart) {
                res.fgStart = st;
                res.fg = en.getKey();
            }
        }
        return res;
    }
}
