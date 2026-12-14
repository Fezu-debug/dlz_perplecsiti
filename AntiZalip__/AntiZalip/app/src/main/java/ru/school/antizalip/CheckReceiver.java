package ru.school.antizalip;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class CheckReceiver extends BroadcastReceiver {
    static final String EXTRA_TEST = "test";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && intent.getBooleanExtra(EXTRA_TEST, false)) {
            Checker.run(context, true);
            return;
        }
        Blocker.refresh(context);
        if (Planner.consumeDue(context)) Checker.run(context, false); // проверка только в запланированный момент
        Planner.scheduleNext(context);
    }
}
