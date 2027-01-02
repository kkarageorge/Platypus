#!/usr/bin/env bash
# Called inside the emulator runner. Fails if the app crashes or the transcriber never answers.
set -u
P=io.github.kkarageorge.platypus
adb install -r -g android/app/build/outputs/apk/debug/app-debug.apk || exit 1
adb push sample.aac /data/local/tmp/sample.aac
adb shell chmod 644 /data/local/tmp/sample.aac
adb shell run-as $P mkdir -p files
adb shell run-as $P cp /data/local/tmp/sample.aac files/sample.aac
adb shell run-as $P ls -l files/
adb logcat -c
adb shell am start -W -n $P/.MainActivity --es selfTest sample.aac
ok=1
for i in $(seq 1 90); do
  sleep 2
  adb logcat -d -s PlatypusTest:I AndroidRuntime:E > emulator-log.txt 2>/dev/null
  if grep -q "FATAL EXCEPTION" emulator-log.txt; then echo "App crashed"; ok=0; break; fi
  if grep -q "RESULT" emulator-log.txt; then break; fi
done
# a first run can trigger the offline speech pack download: give it a minute, then try once more
if [ $ok = 1 ] && grep -q "RESULT lines=0" emulator-log.txt; then
  sleep 60; adb shell am force-stop $P; adb logcat -c
  adb shell am start -W -n $P/.MainActivity --es selfTest sample.aac
  for i in $(seq 1 60); do sleep 2; adb logcat -d -s PlatypusTest:I AndroidRuntime:E >> emulator-log2.txt 2>/dev/null; grep -q "RESULT" emulator-log2.txt && break; done
  echo "--- second try ---" >> emulator-log.txt; sort -u emulator-log2.txt >> emulator-log.txt
fi
adb logcat -d > emulator-full-log.txt 2>/dev/null; grep -iE "Platypus|AndroidRuntime|SpeechRecognizer" emulator-full-log.txt | tail -200 >> emulator-log.txt
cat emulator-log.txt | head -60
adb shell pidof $P >/dev/null || { echo "App is not running any more"; ok=0; }
grep -q "RESULT" emulator-log.txt || { echo "Transcriber never answered"; ok=0; }
grep -q "exists=true" emulator-log.txt || { echo "Sample didn't reach the app"; ok=0; }
grep -q "RESULT lines=[1-9]" emulator-log.txt && echo "Speech recognised on the emulator" || echo "No speech recognised on the emulator (reported only)"
# mail screen: opens in the app, shows an email box, and the file button opens the phone's picker
adb shell am force-stop $P; adb logcat -c
adb shell am start -W -n $P/.MainActivity --es selfTest mail
for i in $(seq 1 30); do sleep 2; adb logcat -d -s PlatypusTest:I AndroidRuntime:E > emulator-mail.txt; grep -q "MAIL" emulator-mail.txt && break; done
cat emulator-mail.txt
grep -q "MAIL path=.*mail/.* title=boxed" emulator-mail.txt || { echo "Mail screen or its email box didn't load"; ok=0; }
grep -q "LINK about" emulator-mail.txt && { echo "An email box was sent to another app"; ok=0; }
adb shell dumpsys window | grep -m1 mCurrentFocus
SIZE=$(adb shell wm size | tail -1 | grep -oE "[0-9]+x[0-9]+"); echo "Screen $SIZE"
adb shell input tap $(( ${SIZE%x*} / 2 )) $(( ${SIZE#*x} / 2 )); sleep 6
adb logcat -d -s PlatypusTest:I | grep "PICKER" || echo "The page never asked for a file"
adb shell dumpsys activity activities | grep -m3 -iE "ResumedActivity|topResumed"
adb shell dumpsys activity activities | grep -iE "ResumedActivity" | grep -qiE "documentsui|photopicker|chooser|resolver|mediaprovider" || { echo "The file picker didn't open"; ok=0; }
[ $ok = 1 ] && echo "Emulator check passed" || exit 1
