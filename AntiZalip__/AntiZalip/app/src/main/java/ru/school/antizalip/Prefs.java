package ru.school.antizalip;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Всё, что приложение помнит: настройки, попадания, план проверок, журнал. */
final class Prefs {
    static final class Hit {
        final String pkg;
        final long time;
        Hit(String pkg, long time) { this.pkg = pkg; this.time = time; }
    }

    /** Если столько времени тебя не ловили, счётчик попаданий обнуляется. */
    static final long WINDOW_MS = 2L * 60 * 60 * 1000;

    private final SharedPreferences sp;

    Prefs(Context c) {
        sp = c.getApplicationContext().getSharedPreferences("antizalip", Context.MODE_PRIVATE);
    }

    boolean enabled() { return sp.getBoolean("enabled", false); }
    void setEnabled(boolean v) { sp.edit().putBoolean("enabled", v).apply(); }

    /** Пользователь сам отметил, что включил «Без ограничений» (HyperOS не всегда сообщает об этом системе). */
    boolean batteryConfirmed() { return sp.getBoolean("battery_ok", false); }
    void setBatteryConfirmed(boolean v) { sp.edit().putBoolean("battery_ok", v).apply(); }

    boolean appsChosen() { return sp.contains("monitored"); }
    Set<String> monitored() { return new LinkedHashSet<>(sp.getStringSet("monitored", new HashSet<>())); }
    void setMonitored(Set<String> s) { sp.edit().putStringSet("monitored", new HashSet<>(s)).apply(); }

    /** На каком по счёту попадании удаляем (на предыдущем — предупреждение). */
    int deleteAt() { return 5; }

    // ---- попадания ----
    List<Hit> hits() {
        ArrayList<Hit> list = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(sp.getString("hits", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                list.add(new Hit(o.getString("p"), o.getLong("t")));
            }
        } catch (Exception ignored) { }
        return list;
    }

    /** Попадания, которые считаются сейчас (если 2 часа без попаданий — список пуст). */
    List<Hit> activeHits(long now) {
        List<Hit> list = hits();
        if (!list.isEmpty() && now - list.get(list.size() - 1).time > WINDOW_MS) return new ArrayList<>();
        return list;
    }

    void saveHits(List<Hit> hits) {
        JSONArray a = new JSONArray();
        try {
            for (Hit h : hits) a.put(new JSONObject().put("p", h.pkg).put("t", h.time));
        } catch (Exception ignored) { }
        sp.edit().putString("hits", a.toString()).apply();
    }

    // ---- план случайных проверок ----
    List<Long> plan() {
        ArrayList<Long> list = new ArrayList<>();
        String s = sp.getString("plan", "");
        if (!s.isEmpty()) {
            for (String part : s.split(",")) {
                try { list.add(Long.parseLong(part)); } catch (NumberFormatException ignored) { }
            }
        }
        return list;
    }

    void savePlan(List<Long> plan) {
        StringBuilder sb = new StringBuilder();
        for (long t : plan) {
            if (sb.length() > 0) sb.append(',');
            sb.append(t);
        }
        sp.edit().putString("plan", sb.toString()).apply();
    }

    long lastPlanned() { return sp.getLong("last_planned", 0L); }
    void setLastPlanned(long v) { sp.edit().putLong("last_planned", v).apply(); }

    long lastProcessed() { return sp.getLong("last_processed", 0L); }
    void setLastProcessed(long v) { sp.edit().putLong("last_processed", v).apply(); }

    long planEnd() { return sp.getLong("plan_end", 0L); }
    void setPlanEnd(long v) { sp.edit().putLong("plan_end", v).apply(); }

    long blockUntil() { return sp.getLong("block_until", 0L); }
    void setBlockUntil(long v) { sp.edit().putLong("block_until", v).apply(); }

    /** Конец блокировки по «часам с момента включения» (их нельзя перевести) и номер включения телефона. */
    long blockElapsedEnd() { return sp.getLong("block_elapsed", 0L); }
    int blockBoot() { return sp.getInt("block_boot", -1); }
    void setBlockMonotonic(long elapsedEnd, int boot) { sp.edit().putLong("block_elapsed", elapsedEnd).putInt("block_boot", boot).apply(); }

    /** Когда защита реально работала в последний раз (проверка с выданным доступом). */
    static final long LOCK_MS = 3L * 24 * 60 * 60 * 1000;
    long lastActive() { return sp.getLong("last_active", 0L); }
    void touchActive(long now) { sp.edit().putLong("last_active", now).apply(); }
    /** Замок: пока защита работала за последние 3 дня, список и режим владельца менять нельзя. */
    boolean locked(long now) { return enabled() && now - lastActive() < LOCK_MS; }

    boolean accessBlocked() { return sp.getBoolean("access_blocked", false); }
    void setAccessBlocked(boolean v) { sp.edit().putBoolean("access_blocked", v).apply(); }

    // ---- удаления, ждущие нажатия «ОК» (если нет режима владельца) ----
    Set<String> pending() { return new LinkedHashSet<>(sp.getStringSet("pending", new HashSet<>())); }
    void setPending(Set<String> s) { sp.edit().putStringSet("pending", new HashSet<>(s)).apply(); }

    // ---- журнал ----
    void log(String line) {
        List<String> lines = logLines();
        lines.add(0, Util.nowText() + "  " + line);
        while (lines.size() > 40) lines.remove(lines.size() - 1);
        JSONArray a = new JSONArray();
        for (String l : lines) a.put(l);
        sp.edit().putString("log", a.toString()).apply();
    }

    List<String> logLines() {
        ArrayList<String> list = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(sp.getString("log", "[]"));
            for (int i = 0; i < a.length(); i++) list.add(a.getString(i));
        } catch (Exception ignored) { }
        return list;
    }
}
