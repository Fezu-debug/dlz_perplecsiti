package ru.school.antizalip;

import android.app.admin.DeviceAdminReceiver;

/** Нужен, чтобы приложение можно было назначить «владельцем устройства» (команда adb dpm set-device-owner). */
public class AdminReceiver extends DeviceAdminReceiver {
}
