# Полный перезапуск приложения на телефоне и подключение записи: bash cold.sh <имя лога>
ADB=~/android-build/sdk/platform-tools/adb.exe
$ADB shell am force-stop io.github.univerclient
$ADB shell monkey -p io.github.univerclient -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
for i in $(seq 1 50); do PID=$($ADB shell pidof io.github.univerclient | tr -d '\r'); S=$($ADB shell cat /proc/net/unix | grep -o "webview_devtools_remote_$PID" | head -1); [ -n "$S" ] && break; sleep 0.2; done
$ADB forward --remove tcp:9333 2>/dev/null; $ADB forward tcp:9333 localabstract:$S >/dev/null
for i in $(seq 1 30); do curl -s http://127.0.0.1:9333/json/list | grep -q '"page"' && break; sleep 0.2; done
exec node "$(dirname "$0")/watch.cjs" 9333 reload
