package io.github.univerclient;

import android.content.SharedPreferences;
import android.os.Bundle;
import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // Сайт и API выдают куки входа «на сеанс» (без срока), а WebView выбрасывает такие куки при перезапуске
    // приложения — и каждый запуск начинался с повторного входа (замер на телефоне: +0,5–1 с и лишние запросы).
    // Поэтому сохраняем их в закрытые настройки приложения при сворачивании и возвращаем при запуске.
    // После выхода из аккаунта куки очищены, и при следующем сворачивании сохранится уже пустой набор.
    private static final String[] HOSTS = { "https://univer.kaznu.kz", "https://univerapi.kaznu.kz" };
    private static final String PREFS = "session_cookies";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        restoreCookies();
        // фоновый сервис включает/выключает backend.js через этот плагин (настройка «Уведомления»)
        registerPlugin(KeepAlivePlugin.class);
        registerPlugin(ServicePortalPlugin.class);
        registerPlugin(TactilePlugin.class); // тактильный отклик интерфейса
        registerPlugin(BiometricPlugin.class); // вход по отпечатку или лицу
        super.onCreate(savedInstanceState);
        // интерфейс не масштабируется щипком и двойным касанием — это приложение, а не сайт
        if (bridge != null && bridge.getWebView() != null) {
            android.webkit.WebSettings ws = bridge.getWebView().getSettings();
            ws.setSupportZoom(false);
            ws.setBuiltInZoomControls(false);
            ws.setDisplayZoomControls(false);
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        saveCookies();
        // не даём WebView останавливать таймеры JS в фоне
        if (bridge != null && bridge.getWebView() != null) bridge.getWebView().resumeTimers();
    }

    @Override
    public void onStop() {
        super.onStop();
        saveCookies();
    }

    private void saveCookies() {
        try {
            CookieManager cm = CookieManager.getInstance();
            SharedPreferences.Editor e = getSharedPreferences(PREFS, MODE_PRIVATE).edit();
            for (String h : HOSTS) e.putString(h, cm.getCookie(h));
            e.apply();
            cm.flush();
        } catch (Exception ignored) { }
    }

    private void restoreCookies() {
        try {
            CookieManager cm = CookieManager.getInstance();
            SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
            for (String h : HOSTS) {
                // свежее — то, что лежит в WebView сейчас; если там входа нет — сохранённое при сворачивании
                String now = cm.getCookie(h);
                String src = now != null && now.contains(".ASPXAUTH=") ? now : p.getString(h, null);
                if (src == null || !src.contains(".ASPXAUTH=")) continue;
                // плагин CapacitorCookies при запуске удаляет все сеансовые куки (removeSessionCookies),
                // поэтому кладём их со сроком: такие он не трогает. Выход из аккаунта удаляет все куки.
                for (String part : src.split(";\\s*")) {
                    if (part.indexOf('=') <= 0) continue;
                    cm.setCookie(h, part + "; Path=/; Max-Age=1209600; Secure; HttpOnly");
                }
            }
            cm.flush();
        } catch (Exception ignored) { }
    }
}
