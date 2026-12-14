package ru.school.antizalip;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Blocker.refresh(context);
        Planner.scheduleNext(context);
    }
}
