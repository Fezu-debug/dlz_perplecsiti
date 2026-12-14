package ru.school.antizalip;

import android.app.PendingIntent;
import android.app.admin.DevicePolicyManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;

import java.util.Set;

final class Uninstaller {
    private Uninstaller() {}

    static boolean isDeviceOwner(Context c) {
        DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
        return dpm != null && dpm.isDeviceOwnerApp(c.getPackageName());
    }

    /**
     * Удаляет приложение. Если наше приложение — владелец устройства, удаление идёт без вопросов.
     * Иначе показывается системное окно «Удалить?», где нужно нажать «ОК».
     */
    static void uninstall(Context c, String pkg) {
        Prefs p = new Prefs(c);
        if (!Util.isInstalled(c, pkg)) return;
        if (isDeviceOwner(c)) {
            try {
                PackageInstaller installer = c.getPackageManager().getPackageInstaller();
                Intent i = new Intent(c, UninstallStatusReceiver.class).putExtra("pkg", pkg);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
                PendingIntent pi = PendingIntent.getBroadcast(c, Math.abs(pkg.hashCode()), i, flags);
                installer.uninstall(pkg, pi.getIntentSender());
                p.log("Удаляю без вопросов: " + Util.label(c, pkg));
                return;
            } catch (Exception e) {
                p.log("Тихое удаление не вышло (" + e.getClass().getSimpleName() + "), прошу нажать «ОК»");
            }
        }
        Set<String> pend = p.pending();
        pend.add(pkg);
        p.setPending(pend);
        Intent del = new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + pkg))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Notifier.deletePrompt(c, pkg, del);
    }
}
