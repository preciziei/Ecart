package com.preciziei.ecart;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;

/**
 * Holds the trip notification and a foreground service so Android is less likely to freeze the WebView
 * while a trip is running. The web layer still computes ETAs and pushes title and text updates.
 * Not verified on a device until CI produces an APK.
 */
public class TripService extends Service {
    static final String ACTION_UPDATE = "update";
    static final String ACTION_END = "end";
    static final String CHANNEL_TRIP = "trip";
    static final String CHANNEL_ALERT = "trip-alert";
    static final int NOTE_ID = 42;
    static final int ALERT_ID = 43;

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm != null) {
            NotificationChannel trip = new NotificationChannel(CHANNEL_TRIP, "Trip", NotificationManager.IMPORTANCE_LOW);
            trip.setDescription("Live trip progress");
            trip.enableVibration(false);
            nm.createNotificationChannel(trip);
            NotificationChannel alert = new NotificationChannel(CHANNEL_ALERT, "Get off", NotificationManager.IMPORTANCE_HIGH);
            alert.setDescription("Alert to get off");
            alert.enableVibration(true);
            alert.setVibrationPattern(new long[] { 0, 180, 120, 180 });
            nm.createNotificationChannel(alert);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_END.equals(intent.getAction())) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(ALERT_ID);
            stopSelf();
            return START_NOT_STICKY;
        }
        String title = intent != null && intent.getStringExtra("title") != null ? intent.getStringExtra("title") : "Ecart";
        String text = intent != null && intent.getStringExtra("text") != null ? intent.getStringExtra("text") : "";
        String color = intent != null ? intent.getStringExtra("color") : null;
        boolean alert = intent != null && intent.getBooleanExtra("alert", false);
        Notification note = build(title, text, color, true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTE_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTE_ID, note);
        }
        if (alert) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(ALERT_ID, build(title, text, color, false));
        }
        return START_STICKY;
    }

    private Notification build(String title, String text, String color, boolean ongoing) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(
            this, ongoing ? 0 : 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, ongoing ? CHANNEL_TRIP : CHANNEL_ALERT)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(content)
            .setOnlyAlertOnce(true)
            .setOngoing(ongoing)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION);
        if (!ongoing) {
            b.setPriority(NotificationCompat.PRIORITY_HIGH);
            b.setAutoCancel(true);
        }
        if (color != null && color.matches("#?[0-9a-fA-F]{6}")) {
            b.setColor(Color.parseColor(color.startsWith("#") ? color : "#" + color));
        }
        return b.build();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
