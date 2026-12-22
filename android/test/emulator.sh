#!/usr/bin/env bash
# Runs the real app in an emulator, with Android's shell standing in for the bank. usage: emulator.sh <companion.apk> <fake.apk> <out dir>
set -euo pipefail
app=$1; fake=$2; out=$3; me=io.github.dawidofski.finas.companion
fail() { echo "FAILED: $1"; adb logcat -d | tail -150 > "$out/logcat.txt"; exit 1; }
taken() { adb logcat -d -s Taker:I | sed -n 's/.*Taker *: //p'; }
until_taken() { for _ in $(seq 20); do taken | grep -q "$1" && return 0; sleep 1; done; taken; fail "$2"; }
launch() { adb logcat -c; adb shell am force-stop test.fakefinance; adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n $me/.MainActivity > /dev/null; }
post() { adb shell "cmd notification post -S bigtext -t '$2' '$1' '$3'" > /dev/null; }
shot() { sleep 2; adb exec-out screencap -p > "$out/$1.png"; }

adb install -r "$app"; adb install -r "$fake"
adb shell dumpsys package $me | grep -q 'android.permission.INTERNET' && fail 'it has internet access'

echo '— without access it stays on its own screen'
launch; shot 1-setup; taken | grep -q . && fail 'it opened Finance before it was set up'

echo '— a notification already in the shade is picked up when access is given'
post early Compra 'Compra de 1,00 € en ANTES'; sleep 1
adb shell cmd notification allow_listener $me/$me.NoticeListener; sleep 3
post one Compra 'Compra de 12,50 € en TIENDA "EJEMPLO"'; post two Bizum 'Persona Ejemplo te ha enviado 15,00 €'; sleep 3
post one Compra 'Compra de 12,50 € en TIENDA "EJEMPLO"'; sleep 2

echo '— opened from its icon it hands them over and shows Finance'
launch; until_taken 'te ha enviado' 'nothing was handed over'; taken | tee "$out/handed-over.txt"
[ "$(sed -n 's/^GOT //p' "$out/handed-over.txt" | head -1)" = 'Finance companion,1' ] || fail 'wrong first line'
[ "$(grep -c '^GOT ' "$out/handed-over.txt")" = 4 ] || fail 'expected three notifications, the repeat left out'
grep -qE '^GOT [0-9a-f]{24},[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2},"Compra","Compra de 12,50 € en TIENDA ""EJEMPLO"""$' "$out/handed-over.txt" || fail 'a line is not as the finance app reads it'

echo '— with nothing new it just opens Finance'
launch; until_taken OPENED 'Finance was not opened'; taken | grep -q GOT && fail 'it sent the same ones again'

echo '— it still listens after a restart of the phone'
adb reboot; adb wait-for-device; for _ in $(seq 90); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done; sleep 15
post three Compra 'Compra de 3,00 € en DESPUES'; sleep 4
launch; until_taken 'en DESPUES' 'nothing after a restart'

adb shell am start -W -a $me.LIST -n $me/.MainActivity > /dev/null; shot 2-list
sed -n 's/^GOT //p' "$out/handed-over.txt" > "$out/handed-over.csv"
echo 'ALL PASSED'
