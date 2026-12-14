package ru.school.antizalip;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

final class Notifier {
    private Notifier() {}

    private static final String CHANNEL = "alerts";

    private static void ensureChannel(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Предупреждения", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Предупреждения о залипании и удалении приложений");
        nm.createNotificationChannel(ch);
    }

    /** Обычное или финальное предупреждение. */
    static void warn(Context c, int id, String title, String text) {
        ensureChannel(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        nm.notify(id, n);
    }

    /** Окно удаления на весь экран (когда нет режима владельца и нужно нажать «ОК» самому). */
    static void deletePrompt(Context c, String pkg, Intent deleteIntent) {
        ensureChannel(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        int id = 3000 + Math.abs(pkg.hashCode() % 1000);
        PendingIntent pi = PendingIntent.getActivity(c, id, deleteIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String name = Util.label(c, pkg);
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_delete)
                .setContentTitle("Пора удалить: " + name)
                .setContentText("Нажми, чтобы удалить " + name + ". Ты сам это выбрал.")
                .setCategory(Notification.CATEGORY_ALARM)
                .setContentIntent(pi)
                .setFullScreenIntent(pi, true)
                .setAutoCancel(false)
                .setOngoing(true)
                .build();
        nm.notify(id, n);
    }
}
