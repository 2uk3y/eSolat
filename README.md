# eSolat (Tasker)

Malaysian prayer times from JAKIM e-Solat, shown as a notification, with azan
audio when each prayer time starts, a reminder a few minutes before, the Imsak
time in Ramadan, a Dhuha notification, a Friday morning reminder and sunnah
fasting reminders.
Needs **Tasker** and **AutoNotification**.

## Layout

```
src/js/common.js     shared helpers (dates, formatting, data validation)
src/js/zones.js      the JAKIM zone list (the only copy)
src/js/prepare.js    main task, step 1: zone set? data needs downloading?
src/js/run.js        main task, step 2: save download, alerts, next prayer, timetable
src/js/housekeep.js  main task, step 3: save next year's data, delete old files
src/js/zone_*.js     zone picker steps
src/js/settings*.js  Tetapan menu (Tetapan button, or tap the timetable notification)
src/js/update.js     Kemas Kini: check the downloaded project file
src/js/refresh.js    Muat Semula: save the fresh download, report the result
src/js/azan_restore.js Henti Azan: put the phone's volume back
src/js/sound_dl.js   Tetapan: result of downloading a chosen azan sound
audio/azan/*.mp3     the azan sounds (the phone downloads the chosen one from GitHub)
src/an_templates.json AutoNotification plugin settings (from the original project)
build.py             generates dist/eSolat.prj.xml with all JS embedded
test/                Node tests that run the real scripts on a fake Tasker
dist/eSolat.prj.xml  the file to import into Tasker (generated)
.github/workflows/   GitHub check: dist/ up to date with src/, tests pass
```

Build and test:

```sh
python3 build.py
TZ=Asia/Kuala_Lumpur node --test test/tasker.test.mjs
python3 build.py --check   # what GitHub runs: fails if dist/ is out of date
```

Do not use the percent character in `src/js/*.js`: Tasker treats it as a
variable. The build fails if it finds one.

## How it works

| Profile | Trigger | Task |
|---|---|---|
| eSolat Boot | device boot | eSolat |
| eSolat Tengah Malam | 00:01 daily | eSolat |
| eSolat Waktu Solat | at `%EsNextTime` (next reminder, Imsak or prayer) | eSolat |
| eSolat Henti Azan | AN command `esolatStopAzan` (swipe or button on the azan notification) | eSolat Henti Azan |
| eSolat Muat Semula | AN command `esolatRefresh` (timetable button, shown only after a failed download) | eSolat Muat Semula |
| eSolat Tetapan | AN command `esolatSettings` (Tetapan button, or tap the timetable notification) | eSolat Tetapan |

**eSolat (main task)**
1. `prepare.js`: if there is no zone, open the zone picker and stop. If
   `eSolat/<ZONE>_<YEAR>.json` is missing or invalid (or a refresh was asked
   for), set `%need_dl`.
2. If needed, download the full year from the e-Solat API to
   `eSolat/muat_turun.json`. Download the chosen azan sounds
   (`eSolat/azan/<file>`, from `audio/azan` on GitHub) until a download has
   worked (recorded in `%EsBunyiAzanOk` / `%EsBunyiSubuhOk`); a failed
   download is deleted and tried again next run. Until the file is
   there, the azan notification says `(Azan tidak dimainkan: fail azan belum
   dimuat turun)`.
3. `run.js`: keep the download only if it is a full, valid year for this zone
   (otherwise keep the old file). Find today **by date**, then alert once if a
   prayer has just started (**eSolat Notifikasi Azan**, plus audio), if one
   starts in `%EsPeringatan` minutes, or in Ramadan if Imsak has come
   (**eSolat Peringatan**, which the azan notification replaces). Dhuha gets a
   quiet notification of its own (eSolat Peringatan, no azan). On Friday at
   Syuruk, and at Isyak when tomorrow is a sunnah fast day, it shows
   **eSolat Info**. Set the next
   prayer, wake again at the next of those events, and update the notification:
   it counts down live to the next prayer (`%EsNextMs`, AutoNotification's
   chronometer) and marks that prayer's column with `▸`. After Isyak the
   timetable and dates show tomorrow.
   If there is no data, show an error and retry in 30 minutes.
4. In December, if next year's file isn't there yet, ask the API for it
   (`period=duration`, POST). Until JAKIM publishes it the answer is
   `NO_RECORD!` and nothing is saved.
5. `housekeep.js`: keep that download if it is a valid full year. Once a day,
   delete `eSolat/` data files for other zones and past years, and the old
   project's leftovers (`data.json`, `controller.js`, `<ZONE>.json`).
   From 28 December, if next year's data still isn't here, show
   **eSolat Amaran** once a day (after 8 am).

So 1 January normally needs no internet. If next year's data never came in
December, it is downloaded at 00:01 on 1 January.

## Notifications

**Timetable** (eSolat Jadual, persistent):
- Collapsed: title `Menuju <prayer> - <time>` (e.g. `Menuju Asar - 4:30 PM`),
  the live countdown under it, and the zone name.
- Expanded: title `WAKTU SOLAT`, the countdown, then the table (Subuh, Zohor,
  Asar, Maghrib, Isyak, names over times; the next prayer marked `▸`), the
  Gregorian and Hijri dates, the zone and the Kiblat bearing. Button:
  **Tetapan** (tapping the notification opens it too). While the data can't
  be loaded (`%EsRalat` is 1), a **Muat Semula** button is shown as well; it
  goes away once the timetable is back.
- The table's columns are evenly spaced, and each time is centred under its
  name. The phone squeezes runs of spaces to one, so `run.js` pads with
  braille blanks (U+2800) and single spaces, using character widths measured
  from screenshots of the phone. Padding only comes in 24 and 9 px steps, so
  the spacing is even to within a few pixels. A row never starts with an
  ordinary space, because the phone would trim it.

**Azan** (eSolat Notifikasi Azan):
- Title `Telah masuk waktu <prayer>`, text `<time> · <zone>`.
- Expanded: `Telah masuk waktu solat fardhu <prayer> bagi kawasan <zone> dan
  kawasan-kawasan yang sewaktu dengannya. Marilah menunaikan solat.`, plus
  `(Azan tidak dimainkan: <reason>)` when the audio is skipped.
- Button **Henti Azan**; swiping it away also stops the azan.
- `run.js` sets this text (`%EsAlertText`) when a prayer time comes. If the
  task is run by hand from Tasker before any azan has gone off, the task fills
  in the standard wording itself.

**Peringatan** (reminder, Imsak in Ramadan, and Dhuha) uses the same
notification id as the azan, so the azan notification replaces it when the
prayer time comes. After Syuruk the timetable title is `Menuju Dhuha`, with the
countdown, like Syuruk. Dhuha (from the API's `dhuha` time) isn't in the table.

**Info** (eSolat Info), swipe to dismiss:
- Friday at Syuruk: `Hari Jumaat`: read Surah al-Kahfi, and the solat Jumaat
  (Zohor) time.
- At Isyak, when tomorrow is a sunnah fast: e.g.
  `Esok: Puasa sunat Ayyamul Bidh & hari Isnin`, with tomorrow's dates, Imsak
  and Subuh. The days: Monday and Thursday, Ayyamul Bidh (13–15 of each Hijri
  month), Arafah (9 Zulhijjah), Tasua and Asyura (9 and 10 Muharram), and the
  six days of Syawal (announced for 2 Syawal). None in Ramadan, on Hari Raya
  (1 Syawal, 10 Zulhijjah) or the Tasyrik days (11–13 Zulhijjah). On a fast
  day the timetable's Hijri line also ends with `· Puasa sunat`.

## Settings

Tap **Tetapan** on the timetable notification (or the notification itself):
set azan Hidup or Mati, choose the azan sound (Bunyi azan), pick the reminder
minutes, turn Dhuha, Puasa sunat or Jumaat on or off, add a WiFi the phone can see
(connected or nearby) to (or remove one from) the silent list, or change zone.
Zon is two short lists, state then zone, with the current one ticked. After
each change (or Batal) the menu comes back with the new value. **Muat Semula** re-downloads this year's data, and
**Kemas Kini** fetches the latest project (the menu shows the installed
build); both run inside the menu and show their result in a list, with
**Kembali** back to the menu. It edits these Tasker
global variables, which can still be set by hand:

| Variable | Meaning |
|---|---|
| `%EsZone` | zone code, e.g. `SGR01` (set by the picker) |
| `%EsAzan` | `off` = notification only, no azan audio |
| `%EsSenyapWifi` | comma-separated WiFi names, e.g. `PCN_WIFI_STAFF,Masjid`: azan is muted when one is connected **or nearby** (exact name). When the phone is connected to some other WiFi, Android only reports that one, so a nearby name is not seen then |
| `%EsPeringatan` | minutes of reminder before each prayer, 5–60 (default `10`), or `off` |
| `%EsBunyiAzan`, `%EsBunyiSubuh` | azan sound to play, a file name from `audio/azan`, e.g. `alafasy-lami-2005.mp3`; empty (or a name not in the list) = the first in the list |
| `%EsBunyiAzanOk`, `%EsBunyiSubuhOk` | set by the project: the sound file last downloaded OK. While it differs from `%EsBunyiAzan` / `%EsBunyiSubuh`, that sound is downloaded again (clear it to force a new download) |
| `%EsAzanVol` | azan volume, `5` / `8` / `11` / `15` (Android's 0–15 scale); empty = leave the phone's volume |
| `%EsDhuha` | `off` = no Dhuha notification |
| `%EsPuasa` | `all` (default), `isnin` (Monday and Thursday only), `khas` (the special days only) or `off` |
| `%EsJumaat` | `off` = no Friday morning reminder |

**Bunyi azan**: the sounds offered are the MP3s in this project's
`audio/azan` folder. Name them in lowercase with hyphens:
`<name>.mp3` for Zohor to Isyak and `<name>_subuh.mp3` for Subuh (with
"as-solatu khairun minan naum"), e.g. `alafasy-hejaz-2010.mp3` and
`alafasy-hejaz-2010_subuh.mp3`, shown as **Alafasy Hejaz 2010**. A sound may
have only one of the two. The first by name is the default. The build lists
them, so after adding a file run the build, commit and push, then import the
new project (Kemas Kini).

| Sound | Zohor to Isyak | Subuh |
|---|---|---|
| Alafasy Hejaz 2010 (default) | `alafasy-hejaz-2010.mp3` | `alafasy-hejaz-2010_subuh.mp3` |
| Alafasy Lami 2005 | `alafasy-lami-2005.mp3` | `alafasy-lami-2005_subuh.mp3` |

When one is picked in Tetapan > Bunyi azan, it is downloaded from GitHub to
`eSolat/azan` on the phone if it isn't there yet, and the result shown in a
list. If that fails, the main task tries again each time it runs. The old
`eSolat/azan.mp3` and `azanFajr.mp3` are deleted by the daily tidy-up.

With a volume chosen, the azan sets the media volume before it plays, and
**Henti Azan** (or the next run of the main task, 15 minutes on) puts the
phone's own volume back. Both use Tasker's **Accessibility Volume** action:
Media Volume is ignored when the azan runs in the background on some phones
(HyperOS), though it works when the task is run by hand.

Azan audio is also skipped when the phone is on vibrate/silent or Do Not
Disturb (`%INTERRUPT` is not `all`), and for Friday
Zohor (notification only). The azan notification then says why, e.g.
`(Azan tidak dimainkan: mod Jangan Ganggu)`.

## Installing

Download the project file on the phone:
**https://raw.githubusercontent.com/2uk3y/eSolat/main/dist/eSolat.prj.xml**
(open it in Chrome, then save it to Download).

1. In Tasker, delete or rename the old **eSolat** project.
2. Long-press the project tab bar > **Import Project** > pick `eSolat.prj.xml`
   from Download, and enable its profiles.
3. Run the **eSolat** task once, with internet on. Pick your state and zone.
   It downloads this year's prayer times and the default azan sounds
   (`eSolat/azan/`).

Your old zone in `%zoneSolat` is picked up automatically.

## Updating

On the computer, after changing `src/`:

```sh
python3 build.py && TZ=Asia/Kuala_Lumpur node --test test/tasker.test.mjs
git commit -am "describe the change" && git push
```

On the phone, open **Tetapan** and choose **Kemas Kini**. It downloads
the latest project file to `Tasker/projects/eSolat.prj.xml` and tells you whether it
is newer than the installed build; if it is, import it over the existing
project (Tasker can't replace its own running project). You can also download
the link above by hand. GitHub may take a few minutes to serve the new file after a push.
Check `%EsVersion` (Tasker > Variables) to confirm which build is running.
