package com.finanzasenpareja.app;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Lee las notificaciones que aparecen en el celular, pero SOLO guarda las de las apps que la
 * persona eligio como "banco" (lista de paquetes). Las demas se ignoran sin tocarlas.
 */
public class NotificacionesBancoService extends NotificationListenerService {

  @Override
  public void onNotificationPosted(StatusBarNotification sbn) {
    try {
      if (sbn == null || sbn.getNotification() == null) return;
      Notification n = sbn.getNotification();
      if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

      String paquete = sbn.getPackageName();
      Set<String> elegidos = ColaBanco.paquetes(this);
      if (paquete == null || !elegidos.contains(paquete)) return;

      Bundle extras = n.extras;
      if (extras == null) return;
      CharSequence titulo = extras.getCharSequence(Notification.EXTRA_TITLE);
      CharSequence texto = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
      if (texto == null) texto = extras.getCharSequence(Notification.EXTRA_TEXT);
      if (texto == null || texto.toString().trim().isEmpty()) return;

      String t = titulo == null ? "" : titulo.toString();
      String x = texto.toString();
      long momento = sbn.getPostTime();

      JSONObject item = new JSONObject();
      item.put("id", paquete + "|" + momento + "|" + Integer.toHexString((t + "\n" + x).hashCode()));
      item.put("paquete", paquete);
      item.put("titulo", t);
      item.put("texto", x);
      item.put("momento", momento);

      if (ColaBanco.agregar(this, item)) NotificacionesBancoPlugin.avisar();
    } catch (JSONException | RuntimeException ignorado) {
      // Una notificacion rara nunca debe tumbar el servicio.
    }
  }
}
