package com.finanzasenpareja.app;

import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;

/** Puente entre la app web y la lectura de notificaciones del celular. */
@CapacitorPlugin(name = "NotificacionesBanco")
public class NotificacionesBancoPlugin extends Plugin {
  private static NotificacionesBancoPlugin instancia;

  @Override
  public void load() {
    instancia = this;
  }

  /** Avisa a la app web (si esta abierta) que llego una notificacion nueva de un banco. */
  static void avisar() {
    NotificacionesBancoPlugin p = instancia;
    if (p != null) p.notifyListeners("notificacion", new JSObject());
  }

  private boolean tienePermiso() {
    return NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName());
  }

  @PluginMethod
  public void estado(PluginCall call) {
    JSObject r = new JSObject();
    r.put("concedido", tienePermiso());
    call.resolve(r);
  }

  /** Abre la pantalla del sistema donde se da acceso a las notificaciones. */
  @PluginMethod
  public void abrirAjustes(PluginCall call) {
    Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    getContext().startActivity(i);
    call.resolve();
  }

  /** Ajustes de esta app: en Android 13+ ahi se permite el "acceso restringido" de las apps instaladas por APK. */
  @PluginMethod
  public void abrirAjustesApp(PluginCall call) {
    Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    getContext().startActivity(i);
    call.resolve();
  }

  /** Fija que apps se leen. Con una lista vacia no se guarda nada. */
  @PluginMethod
  public void configurar(PluginCall call) {
    JSArray lista = call.getArray("paquetes");
    Set<String> paquetes = new HashSet<>();
    if (lista != null) {
      for (int i = 0; i < lista.length(); i++) {
        String p = lista.optString(i, "");
        if (!p.isEmpty()) paquetes.add(p);
      }
    }
    ColaBanco.guardarPaquetes(getContext(), paquetes);
    // Si el servicio se desconecto (pasa en algunos celulares), le pide al sistema reconectarlo.
    try {
      NotificationListenerService.requestRebind(new ComponentName(getContext(), NotificacionesBancoService.class));
    } catch (RuntimeException ignorado) {
      // Sin permiso todavia: no pasa nada.
    }
    call.resolve();
  }

  @PluginMethod
  public void pendientes(PluginCall call) {
    JSObject r = new JSObject();
    try {
      r.put("items", new JSArray(ColaBanco.pendientes(getContext()).toString()));
    } catch (JSONException e) {
      r.put("items", new JSArray());
    }
    call.resolve(r);
  }

  @PluginMethod
  public void quitar(PluginCall call) {
    JSArray lista = call.getArray("ids");
    Set<String> ids = new HashSet<>();
    if (lista != null) for (int i = 0; i < lista.length(); i++) ids.add(lista.optString(i, ""));
    ColaBanco.quitar(getContext(), ids);
    call.resolve();
  }

  /** Apps con icono de lanzador (para que la persona elija cuales son bancos). */
  @PluginMethod
  public void apps(PluginCall call) {
    PackageManager pm = getContext().getPackageManager();
    Intent filtro = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
    List<ResolveInfo> resueltas = pm.queryIntentActivities(filtro, 0);
    List<String[]> filas = new ArrayList<>();
    Set<String> vistos = new HashSet<>();
    for (ResolveInfo ri : resueltas) {
      ApplicationInfo ai = ri.activityInfo.applicationInfo;
      if (ai.packageName.equals(getContext().getPackageName()) || !vistos.add(ai.packageName)) continue;
      filas.add(new String[] {ai.packageName, String.valueOf(pm.getApplicationLabel(ai))});
    }
    Collections.sort(filas, (a, b) -> a[1].compareToIgnoreCase(b[1]));
    JSArray salida = new JSArray();
    for (String[] f : filas) {
      JSObject o = new JSObject();
      o.put("paquete", f[0]);
      o.put("nombre", f[1]);
      salida.put(o);
    }
    JSObject r = new JSObject();
    r.put("apps", salida);
    call.resolve(r);
  }
}
