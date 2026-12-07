# eSolat (Tasker)

Malaysian prayer times from JAKIM e-Solat, shown as a notification and a Quick
Settings tile, with azan audio when each prayer time starts.
Needs **Tasker** and **AutoNotification**.

## Layout

```
src/js/common.js     shared helpers (dates, formatting, data validation)
src/js/zones.js      the JAKIM zone list (the only copy)
src/js/prepare.js    main task, step 1: zone set? data needs downloading?
src/js/run.js        main task, step 2: save download, alert, next prayer, timetable
src/js/zone_*.js     zone picker steps
src/js/update.js     Kemas Kini: check the downloaded project file
audio/*.mp3          azan audio (the phone downloads it from GitHub)
src/an_templates.json AutoNotification plugin settings (from the original project)
build.py             generates dist/eSolat.prj.xml with all JS embedded
test/                Node tests that run the real scripts on a fake Tasker
dist/eSolat.prj.xml  the file to import into Tasker (generated)
```

Build and test:

```sh
python3 build.py
TZ=Asia/Kuala_Lumpur node --test test/tasker.test.mjs
```

Do not use the percent character in `src/js/*.js`: Tasker treats it as a
variable. The build fails if it finds one.

## How it works

| Profile | Trigger | Task |
|---|---|---|
| eSolat Boot | device boot | eSolat |
| eSolat Tengah Malam | 00:01 daily | eSolat |
| eSolat Waktu Solat | at `%EsNextTime` | eSolat |
| eSolat Henti Azan | AN command `esolatStopAzan` (swipe or button on the azan notification) | eSolat Henti Azan |
| eSolat Muat Semula | AN command `esolatRefresh` (timetable button) | eSolat Muat Semula |
| eSolat Tukar Zon | AN command `esolatZone` (timetable button) | eSolat Pilih Zon |
| eSolat Kemas Kini | AN command `esolatUpdate` (timetable button) | eSolat Kemas Kini |

**eSolat (main task)**
1. `prepare.js`: if there is no zone, open the zone picker and stop. If
   `eSolat/<ZONE>_<YEAR>.json` is missing or invalid (or a refresh was asked
   for), set `%need_dl`.
2. If needed, download the full year from the e-Solat API to
   `eSolat/muat_turun.json`. Download the azan MP3s if they are missing.
3. `run.js`: keep the download only if it is a full, valid year for this zone
   (otherwise keep the old file). Find today **by date**, alert if a prayer has
   just started (once only), set the next prayer, and update the notification.
   If there is no data, show an error and retry in 30 minutes.

On 1 January the new year's file is downloaded automatically.

## Settings (Tasker global variables)

| Variable | Meaning |
|---|---|
| `%EsZone` | zone code, e.g. `SGR01` (set by the picker) |
| `%EsAzan` | `off` = notification only, no azan audio |
| `%EsSenyapWifi` | comma-separated WiFi names where azan is muted, e.g. `OFFICE_WIFI,Masjid` |

Azan audio is also skipped when the phone is on vibrate/silent, and for Friday
Zohor (notification only).

## Installing

Download the project file on the phone:
**https://raw.githubusercontent.com/2uk3y/eSolat/main/dist/eSolat.prj.xml**
(open it in Chrome, then save it to Download).

1. In Tasker, delete or rename the old **eSolat** project.
2. Long-press the project tab bar > **Import Project** > pick `eSolat.prj.xml`
   from Download, and enable its profiles.
3. Run the **eSolat** task once. Pick your state and zone.

Your old zone in `%zoneSolat` is picked up automatically.

## Updating

On the computer, after changing `src/`:

```sh
python3 build.py && TZ=Asia/Kuala_Lumpur node --test test/tasker.test.mjs
git commit -am "describe the change" && git push
```

On the phone, tap **Kemas Kini** on the timetable notification. It downloads
the latest project file to `Download/eSolat.prj.xml` and tells you whether it
is newer than the installed build; if it is, import it over the existing
project (Tasker can't replace its own running project). You can also download
the link above by hand. GitHub may take a few minutes to serve the new file after a push.
Check `%EsVersion` (Tasker > Variables) to confirm which build is running.
