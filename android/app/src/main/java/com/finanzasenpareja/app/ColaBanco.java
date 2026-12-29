package com.finanzasenpareja.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Cola local (solo en este celular) de notificaciones de las apps de bancos elegidas.
 * El texto nunca sale del dispositivo: la app lo interpreta y solo manda los datos del movimiento.
 */
final class ColaBanco {
  static final String PREFS = "notificaciones_banco";
  private static final String CLAVE_COLA = "cola";
  private static final String CLAVE_PAQUETES = "paquetes";
  private static final int MAXIMO = 200;
  private static final long VIGENCIA_MS = 7L * 24 * 60 * 60 * 1000;

  private ColaBanco() {}

  private static SharedPreferences prefs(Context c) {
    return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
  }

  static synchronized Set<String> paquetes(Context c) {
    return new HashSet<>(prefs(c).getStringSet(CLAVE_PAQUETES, new HashSet<String>()));
  }

  static synchronized void guardarPaquetes(Context c, Set<String> paquetes) {
    prefs(c).edit().putStringSet(CLAVE_PAQUETES, paquetes).apply();
  }

  private static JSONArray leerCola(Context c) {
    try {
      return new JSONArray(prefs(c).getString(CLAVE_COLA, "[]"));
    } catch (JSONException e) {
      return new JSONArray();
    }
  }

  /** Agrega una notificacion; devuelve false si ya estaba (misma notificacion reenviada por el sistema). */
  static synchronized boolean agregar(Context c, JSONObject item) {
    JSONArray cola = leerCola(c);
    String id = item.optString("id");
    long ahora = System.currentTimeMillis();
    JSONArray nueva = new JSONArray();
    for (int i = 0; i < cola.length(); i++) {
      JSONObject o = cola.optJSONObject(i);
      if (o == null) continue;
      if (id.equals(o.optString("id"))) return false;
      if (ahora - o.optLong("momento") <= VIGENCIA_MS) nueva.put(o);
    }
    nueva.put(item);
    JSONArray recortada = new JSONArray();
    for (int i = Math.max(0, nueva.length() - MAXIMO); i < nueva.length(); i++) recortada.put(nueva.opt(i));
    prefs(c).edit().putString(CLAVE_COLA, recortada.toString()).apply();
    return true;
  }

  static synchronized JSONArray pendientes(Context c) {
    return leerCola(c);
  }

  static synchronized void quitar(Context c, Set<String> ids) {
    JSONArray cola = leerCola(c);
    JSONArray nueva = new JSONArray();
    for (int i = 0; i < cola.length(); i++) {
      JSONObject o = cola.optJSONObject(i);
      if (o != null && !ids.contains(o.optString("id"))) nueva.put(o);
    }
    prefs(c).edit().putString(CLAVE_COLA, nueva.toString()).apply();
  }

  static synchronized void vaciar(Context c) {
    prefs(c).edit().putString(CLAVE_COLA, "[]").apply();
  }
}
