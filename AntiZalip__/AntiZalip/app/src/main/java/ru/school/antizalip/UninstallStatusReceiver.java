package ru.school.antizalip;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

public class UninstallStatusReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        String pkg = intent.getStringExtra("pkg");
        String name = pkg == null ? "?" : Util.label(context, pkg);
        Prefs p = new Prefs(context);
        if (status == PackageInstaller.STATUS_SUCCESS) {
            p.log("Удалено: " + name);
        } else if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try { context.startActivity(confirm); } catch (Exception ignored) { }
            }
        } else {
            p.log("Не удалось удалить " + name + " (код " + status + ")");
        }
    }
}
