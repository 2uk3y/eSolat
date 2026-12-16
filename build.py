#!/usr/bin/env python3
"""Build dist/eSolat.prj.xml (an importable Tasker project) from src/.

    python3 build.py           build
    python3 build.py --check   fail if dist/ is not what src/ builds (for CI)

All logic lives in src/js/*.js. This script embeds those files in the project
as JavaScriptlets, so the phone never downloads code. The AutoNotification
plugin settings come from src/an_templates.json, which was taken from the
original working project.
"""
import json
import pathlib
import re
import shutil
import subprocess
import sys
import time
import uuid
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / 'src'
JS = SRC / 'js'
DIST = ROOT / 'dist'
OUT = DIST / 'eSolat.prj.xml'

CHECK = '--check' in sys.argv[1:]


def _stamps():
    """In --check mode, reuse the build stamp and time of the committed dist/,
    so an unchanged src/ rebuilds to exactly the same bytes."""
    if not CHECK:
        return time.strftime('%Y-%m-%d %H:%M'), int(time.time() * 1000)
    if not OUT.exists():
        sys.exit('build --check: dist/eSolat.prj.xml is missing; run python3 build.py')
    old = OUT.read_text(encoding='utf-8')
    b = re.search(r"var ES_BUILD = '([^']+)'", old)
    c = re.search(r'<cdate>(\d+)</cdate>', old)
    if not (b and c):
        sys.exit('build --check: no build stamp in dist/eSolat.prj.xml; run python3 build.py')
    return b.group(1), int(c.group(1))


# Build stamp: run.js copies it to the global EsVersion, so the phone shows
# which build is installed (Tasker > Variables > EsVersion).
BUILD, NOW_MS = _stamps()

# ---- external resources ----------------------------------------------------
ESOLAT_URL = 'https://www.e-solat.gov.my/index.php'
# The azan sounds offered in Tetapan > Bunyi azan: audio/azan/<name>.mp3 (Zohor
# to Isyak) and <name>_subuh.mp3 (Subuh). The phone downloads the one chosen
# from here into eSolat/azan/ (the same file name).
AZAN_DIR_URL = 'https://raw.githubusercontent.com/2uk3y/eSolat/main/audio/azan/'
AZAN_PHONE_DIR = 'eSolat/azan/'

# ---- Tasker condition operators ---------------------------------------------
MATCH, NOT_MATCH, IS_SET, NOT_SET = 2, 3, 12, 13
# A Tasker match pattern for "starts with a digit" (a volume level; an unset
# variable stays as its own %name and never matches).
DIGIT = '/'.join(f'{d}*' for d in range(10))
# Main Azan: a file to play and an azan volume chosen in Tetapan.
PLAY_VOL = [('%play', IS_SET, ''), ('%EsAzanVol', MATCH, DIGIT)]

# ---- names, defined once ----------------------------------------------------
T_MAIN = 'eSolat'
T_ZONE = 'eSolat Pilih Zon'
T_TABLE = 'eSolat Jadual'
# Large notification icon (Twemoji mosque, CC-BY 4.0). AutoNotification caches it.
ICON_URL = 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f54c.png'
T_ALERT = 'eSolat Notifikasi Azan'
T_PLAY = 'eSolat Main Azan'
T_STOP = 'eSolat Henti Azan'
T_REFRESH = 'eSolat Muat Semula'
T_REMIND = 'eSolat Peringatan'
T_SETTINGS = 'eSolat Tetapan'
T_WARN = 'eSolat Amaran'
T_INFO = 'eSolat Info'

CMD_STOP = 'esolatStopAzan'
CMD_REFRESH = 'esolatRefresh'
CMD_SETTINGS = 'esolatSettings'

# The latest project file, for Kemas Kini (in the Tetapan menu).
PROJECT_URL = 'https://raw.githubusercontent.com/2uk3y/eSolat/main/dist/eSolat.prj.xml'
UPDATE_FILE = 'Tasker/projects/eSolat.prj.xml'
NEXT_TMP = 'eSolat/muat_turun_tahun_depan.json'


# ---------------------------------------------------------------------------
# JavaScript bundling
# ---------------------------------------------------------------------------

def azan_list():
    """[[label, normal file, Subuh file], ...] from audio/azan, sorted by
    name (the first is the default); '' where a sound has only one of the two. 'alafasy-hejaz-2010' -> 'Alafasy Hejaz 2010'."""
    found = {}
    for f in sorted((ROOT / 'audio' / 'azan').glob('[!.]*')):       # not .DS_Store
        m = re.fullmatch(r'([a-z0-9]+(?:-[a-z0-9]+)*)(_subuh)?\.mp3', f.name)
        if not m:
            sys.exit(f'build: audio/azan/{f.name}: name it like alafasy-hejaz-2010.mp3 or ..._subuh.mp3')
        found.setdefault(m.group(1), ['', ''])[1 if m.group(2) else 0] = f.name
    return [[' '.join(w.capitalize() for w in k.split('-'))] + v for k, v in sorted(found.items())]


AZAN_LIST = json.dumps(azan_list(), ensure_ascii=False)


def js_bundle(*names):
    parts = []
    for n in names:
        text = (JS / f'{n}.js').read_text(encoding='utf-8')
        if '%' in text:
            sys.exit(f'build: src/js/{n}.js contains "%"; Tasker would treat it as a variable')
        parts.append(f'// ===== {n}.js =====\n{text.strip()}\n')
    return (f"(function () {{\nvar ES_BUILD = '{BUILD}';\nvar AZAN_LIST = {AZAN_LIST};\n"
            + '\n'.join(parts) + '})();\n')


JS_SCRIPTS = {
    'prepare': js_bundle('common', 'zones', 'prepare'),
    'run': js_bundle('common', 'zones', 'run'),
    'zone_states': js_bundle('common', 'zones', 'zone_states'),
    'zone_list': js_bundle('common', 'zones', 'zone_list'),
    'zone_save': js_bundle('common', 'zones', 'zone_save'),
    'housekeep': js_bundle('common', 'zones', 'housekeep'),
    'settings_menu': js_bundle('common', 'zones', 'settings', 'settings_menu'),
    'settings_pick': js_bundle('common', 'zones', 'settings', 'settings_pick'),
    'settings_apply': js_bundle('common', 'zones', 'settings', 'settings_apply'),
    'update': js_bundle('common', 'update'),
    'refresh': js_bundle('common', 'zones', 'refresh'),
    'azan_restore': js_bundle('common', 'azan_restore'),
    'sound_dl': js_bundle('common', 'sound_dl'),
}


# ---------------------------------------------------------------------------
# XML primitives
# ---------------------------------------------------------------------------
def x(s):
    return escape(str(s))


def Str(sr, val=''):
    return f'<Str sr="{sr}" ve="3"/>' if val in (None, '') else f'<Str sr="{sr}" ve="3">{x(val)}</Str>'


def Int(sr, val):
    if isinstance(val, str) and val.startswith('%'):
        return f'<Int sr="{sr}"><var>{x(val)}</var></Int>'
    return f'<Int sr="{sr}" val="{int(val)}"/>'


def conditions(conds, join='And'):
    if not conds:
        return ''
    out = ['<ConditionList sr="if">']
    for i in range(len(conds) - 1):
        out.append(f'<bool{i}>{join}</bool{i}>')
    for i, (lhs, op, rhs) in enumerate(conds):
        out.append(f'<Condition sr="c{i}" ve="3"><lhs>{x(lhs)}</lhs><op>{op}</op><rhs>{x(rhs)}</rhs></Condition>')
    out.append('</ConditionList>')
    return ''.join(out)


class A:
    """One Tasker action."""

    def __init__(self, code, args, label=None, cont=False, cond=None, join='And'):
        self.code, self.args, self.label = code, args, label
        self.cont, self.cond, self.join = cont, cond, join

    def xml(self, idx):
        head = [f'<code>{self.code}</code>']
        if self.label:
            head.append(f'<label>{x(self.label)}</label>')
        if self.cont:
            head.append('<se>false</se>')   # continue the task after an error
        return (f'<Action sr="act{idx}" ve="7">' + ''.join(head) + ''.join(self.args)
                + conditions(self.cond, self.join) + '</Action>')


# ---------------------------------------------------------------------------
# Built-in Tasker actions (argument layouts copied from the original export)
# ---------------------------------------------------------------------------
def javascriptlet(name, label, timeout=45, **kw):
    return A(129, [Str('arg0', JS_SCRIPTS[name]), Str('arg1'), Int('arg2', 1), Int('arg3', timeout)], label=label, **kw)


def perform_task(task, par1='', **kw):
    return A(130, [Str('arg0', task), Int('arg1', '%priority'), Int('arg10', 1), Str('arg2', par1), Str('arg3'),
                   Str('arg4'), Int('arg5', 0), Int('arg6', 0), Str('arg7'), Int('arg8', 0), Int('arg9', 0)], **kw)


def goto(action_number, **kw):
    # Goto: arg0 type 0 = action number (1 = the task's first action)
    return A(135, [Int('arg0', 0), Int('arg1', action_number), Str('arg2')], **kw)


def stop(**kw):
    return A(137, [Int('arg0', 0), Str('arg1')], **kw)


def flash(text, **kw):
    return A(548, [Str('arg0', text), Int('arg1', 1), Str('arg10'), Int('arg11', 1), Int('arg12', 0), Str('arg13'),
                   Int('arg14', 0), Str('arg15'), Int('arg2', 0), Str('arg3', 'eSolat'), Str('arg4'), Str('arg5'),
                   Str('arg6'), Str('arg7'), Str('arg8'), Int('arg9', 1)], **kw)


def var_set(name, value, **kw):
    return A(547, [Str('arg0', name), Str('arg1', value), Int('arg2', 0), Int('arg3', 0), Int('arg4', 0),
                   Int('arg5', 3), Int('arg6', 0)], **kw)


def var_clear(name, **kw):
    return A(549, [Str('arg0', name), Int('arg1', 0), Int('arg2', 0), Int('arg3', 0)], **kw)


def array_set(name, values, sep='|', **kw):
    return A(354, [Str('arg0', name), Str('arg1', values), Str('arg2', sep)], **kw)


def list_dialog(title, items, button, timeout=60, **kw):
    return A(378, ['<Bundle sr="arg0"><Vals sr="val"/></Bundle>', Int('arg1', 0), Int('arg10', 0), Int('arg11', 0),
                   Int('arg12', 0), Str('arg13'), Str('arg2', title), Str('arg3', items), Str('arg4'), Str('arg5'),
                   Str('arg6', button), Str('arg7'), Str('arg8'), Int('arg9', timeout)], cont=True, **kw)


HTTP_GET, HTTP_POST = 0, 1


def http_request(url, save_to, method=HTTP_GET, headers='', query='', body='', follow_redirects=False,
                 trust_any_cert=False, timeout=30, **kw):
    # arg1 method, arg2 URL, arg3 headers, arg4 query, arg5 body, arg7 file to save, arg8 timeout (s)
    return A(339, ['<Bundle sr="arg0"><Vals sr="val"/></Bundle>', Int('arg1', method),
                   Int('arg10', 1 if follow_redirects else 0), Int('arg11', 0), Int('arg12', 1 if trust_any_cert else 0),
                   Str('arg2', url), Str('arg3', headers), Str('arg4', query), Str('arg5', body), Str('arg6'),
                   Str('arg7', save_to), Int('arg8', timeout), Int('arg9', 0)], cont=True, **kw)


def http_get(url, save_to, **kw):
    return http_request(url, save_to, method=HTTP_GET, **kw)


def create_dir(path, **kw):
    # Create Directory (with parents); fine if it is already there.
    return A(409, [Str('arg0', path), Int('arg1', 1), Int('arg2', 0)], cont=True, **kw)


def delete_file(path, **kw):
    return A(406, [Str('arg0', path), Int('arg1', 0), Int('arg2', 0), Int('arg3', 1)], cont=True, **kw)


def music_play(path, **kw):
    return A(445, [Str('arg0', path), Int('arg1', 0), Int('arg2', 0), Int('arg3', 3), Int('arg4', 1)], cont=True, **kw)


def media_vol(level, **kw):
    # Media Volume: arg0 level, arg1 display, arg2 sound. Used instead of the JS
    # mediaVol(), which fails on the phone with "add wait task".
    return A(307, [Int('arg0', level), Int('arg1', 0), Int('arg2', 0)], cont=True, **kw)


def custom_setting_read(name, into, **kw):
    # Custom Setting, read only: arg0 type (0 Global, 1 Secure, 2 System),
    # arg1 name, arg2 value (empty), arg3 root, arg4 variable to read it into.
    # Layout written from memory, not copied from an export.
    return A(235, [Int('arg0', 2), Str('arg1', name), Str('arg2'), Int('arg3', 0), Str('arg4', into)],
             cont=True, **kw)


def run_shell(command, out, timeout=5, **kw):
    # Run Shell: arg0 command, arg1 timeout (s), arg2 root, arg3 output
    # variable, arg4 errors, arg5 result, arg6 global namespace. From memory.
    return A(123, [Str('arg0', command), Int('arg1', timeout), Int('arg2', 0), Str('arg3', out), Str('arg4'),
                   Str('arg5'), Int('arg6', 0)], cont=True, **kw)


def volume_back():
    # Put the saved volume back (%vol_set from restoreVolume). Media Volume 0
    # straight from the azan level did nothing on the user's phone (2026-12-09),
    # while 3 worked: so for 0 go to 1 first. At worst it stays at 1, not loud.
    return [media_vol(1, label='Kelantangan 1 dulu', cond=[('%vol_set', MATCH, '0')]),
            media_vol('%vol_set', label='Kelantangan', cond=[('%vol_set', IS_SET, '')])]


def wait(seconds, **kw):
    # Wait: arg0 ms, arg1 s, arg2 min, arg3 h, arg4 days.
    return A(30, [Int('arg0', 0), Int('arg1', seconds), Int('arg2', 0), Int('arg3', 0), Int('arg4', 0)], **kw)


def music_stop(**kw):
    return A(449, [Int('arg0', 0)], cont=True, **kw)


# ---------------------------------------------------------------------------
# AutoNotification plugin bundles
# ---------------------------------------------------------------------------
TPL = json.loads((SRC / 'an_templates.json').read_text(encoding='utf-8'))
SKIP_REPLACE = {'com.twofortyfouram.locale.intent.extra.BLURB', 'net.dinglisch.android.tasker.RELEVANT_VARIABLES',
                'net.dinglisch.android.tasker.extras.VARIABLE_REPLACE_KEYS', 'plugininstanceid', 'plugintypeid',
                'net.dinglisch.android.tasker.subbundled', 'net.dinglisch.android.tasker.JSON_ENCODED_KEYS'}


def instance_id(name):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f'esolat-tasker/{name}'))


def plugin_bundle(template, name, overrides, blurb):
    vals = {k: [v, t] for k, v, t in TPL[template]}
    for k, v in overrides.items():
        if k not in vals:
            sys.exit(f'build: {template} has no key {k}')
        vals[k][0] = v
    vals['plugininstanceid'][0] = instance_id(name)
    vals['com.twofortyfouram.locale.intent.extra.BLURB'][0] = blurb
    replace = [k for k, (v, t) in vals.items()
               if t == 'java.lang.String' and v not in ('', '<null>') and k not in SKIP_REPLACE]
    vals['net.dinglisch.android.tasker.extras.VARIABLE_REPLACE_KEYS'][0] = \
        ' '.join(replace + ['plugininstanceid', 'plugintypeid']) + ' '
    body = ''.join(f'<{k}>{x(v)}</{k}><{k}-type>{x(t)}</{k}-type>' for k, (v, t) in vals.items())
    return f'<Bundle sr="arg0"><Vals sr="val">{body}</Vals></Bundle>'


def an_action(code, template, name, overrides, blurb, timeout, **kw):
    pkg, activity = TPL[f'{template}_args']
    return A(code, [plugin_bundle(template, name, overrides, blurb), Str('arg1', pkg), Str('arg2', activity),
                    Int('arg3', timeout), Int('arg4', 1)], cont=True, **kw)


NULL = '<null>'


def an_notify(name, o, blurb, **kw):
    return an_action(166160670, 'an_notify', name, o, blurb, 20, **kw)


def table_notify(with_refresh, **kw):
    """The timetable notification. Unused button slots are cleared, so the
    error version's Muat Semula button goes away once the data is back."""
    buttons = [(CMD_SETTINGS, 'Tetapan', 'true')]
    if with_refresh:
        buttons.append((CMD_REFRESH, 'Muat Semula', 'false'))
    o = {
        'notificaitionid': 'PrayerTimeTable',
        'config_notification_title': '%EsTitle',
        'config_notification_text': '%EsText',
        'TitleExpanded': 'WAKTU SOLAT',
        'TextExpanded': '%EsJadualHtml',
        'config_notification_icon': ICON_URL,
        'UseHTML': 'true',
        'config_notification_persistent': 'true',
        'config_notification_priority': '-2',
        # Tap the notification: settings menu.
        'config_notification_action': CMD_SETTINGS,
        # Live countdown to the next prayer (%EsNextMs, set by run.js).
        'UseChronometer': 'true',
        'ChronometerCountDown': 'true',
        'Time': '%EsNextMs',
        'GroupKey': 'eSolat_table',
        'NotificationChannelId': 'eSolat_time',
    }
    blurb = ('Use HTML: true\nTitle: %EsTitle\nText: %EsText\nTitle Expanded: WAKTU SOLAT\nId: PrayerTimeTable\n'
             f'Persistent: true\nAction: {CMD_SETTINGS}\nTime: %EsNextMs (countdown)')
    for i in range(1, 4):
        cmd, label, unlock = buttons[i - 1] if i <= len(buttons) else (NULL, NULL, 'false')
        o[f'config_notification_action_button{i}'] = cmd
        o[f'config_notification_action_label{i}'] = label
        o[f'config_action_{i}_icon'] = 'ic_launcher' if cmd != NULL else NULL
        o[f'Button{i}UnlockScreen'] = unlock
        if cmd != NULL:
            blurb += f'\nButton {i}: {cmd} ({label})'
    label = 'Notifikasi jadual (ralat)' if with_refresh else 'Notifikasi jadual'
    return an_notify('jadual', o, blurb, label=label, **kw)


def an_command_event(name, command):
    pkg, activity = TPL['an_command_args']
    bundle = plugin_bundle('an_command', name, {
        'config_notification_command': command,
        'message_single_exact': 'true',
    }, f'Event Behaviour\nFilter: {command} (exact)')
    return (f'<Event sr="con0" ve="2"><code>1825107102</code><pri>0</pri>{bundle}'
            f'{Str("arg1", pkg)}{Str("arg2", activity)}<Int sr="arg3" val="1"/></Event>')


# ---------------------------------------------------------------------------
# Tasks
# ---------------------------------------------------------------------------
DL_FLAG = [('%need_dl', MATCH, '1')]
ZONE_FLAG = [('%need_zone', MATCH, '1')]
NEXT_FLAG = [('%need_next', MATCH, '1')]
SUB_FLAG = [('%set_done', NOT_MATCH, '1')]


def esolat_download(**kw):
    # This year's times for %EsZone (period=year) into eSolat/muat_turun.json.
    return http_get(ESOLAT_URL, 'eSolat/muat_turun.json',
                    query='r:esolatApi/takwimsolat\nperiod:year\nzone:%EsZone',
                    trust_any_cert=True, label='Muat turun data', **kw)


def refresh_steps(cond=None):
    # Muat Semula: download again, save if valid (refresh.js), redraw.
    return [
        flash('eSolat: memuat turun data waktu solat...', cond=cond),
        delete_file('eSolat/muat_turun.json', cond=cond),
        esolat_download(cond=cond),
        javascriptlet('refresh', 'Simpan data baru', cond=cond),
        perform_task(T_MAIN, cond=cond),
    ]


def update_steps(cond=None):
    # Kemas Kini: download the latest project file and compare (update.js).
    return [
        flash('eSolat: memuat turun versi terkini...', cond=cond),
        create_dir(UPDATE_FILE.rsplit('/', 1)[0], cond=cond),
        delete_file(UPDATE_FILE, cond=cond),
        http_get(PROJECT_URL, UPDATE_FILE, follow_redirects=True, label='Muat turun projek', cond=cond),
        javascriptlet('update', 'Semak versi', cond=cond),
    ]


def result_dialog(button, cond=None):
    # The result (res_title, res_items from showResult) in a list dialog.
    return [
        array_set('%resitems', '%res_items', cond=cond),
        var_clear('%ld_selected', cond=cond),
        var_clear('%ld_button', cond=cond),
        list_dialog('%res_title', '%resitems', button, label='Dialog keputusan', cond=cond),
    ]


SETTINGS_LOCALS = ['%set_items', '%set_done', '%set_show', '%set_refresh', '%set_close', '%set_msg',
                   '%set_kind', '%sub_title', '%sub_items', '%set_more',
                   '%res_title', '%res_items', '%dl_file', '%dl_name', '%dl_key', '%dl_need', '%dl_ok']
# Action number of 'Senarai kedua' in the Tetapan task: after the clears and
# the 7 main-menu actions (checked by the tests).
SECOND_LIST = len(SETTINGS_LOCALS) + 8


def chosen_azan_download(glob, need, label):
    """The azan sound (global EsBunyiAzan / EsBunyiSubuh, a file name from
    audio/azan, set by prepare.js): when prepare.js says it isn't downloaded
    yet (local `need` = 1), download it into eSolat/azan. A good download
    (HTTP 200, no error) records the name in <global>Ok; a failed one is
    deleted and tried again next run. (No Test File: a test that fails clears
    its variable rather than setting it to false.)"""
    path, get, ok = AZAN_PHONE_DIR + glob, [(need, MATCH, '1')], need + '_ok'
    return [
        create_dir(AZAN_PHONE_DIR.rstrip('/'), cond=get),
        var_clear('%err', cond=get),
        var_clear('%http_response_code', cond=get),
        var_clear(ok, cond=get),
        http_get(AZAN_DIR_URL + glob, path, follow_redirects=True, timeout=300, label=label, cond=get),
        var_set(ok, '1', cond=get + [('%http_response_code', MATCH, '200'), ('%err', NOT_SET, '')]),
        var_set(glob + 'Ok', glob, cond=get + [(ok, MATCH, '1')]),
        delete_file(path, cond=get + [(ok, NOT_MATCH, '1')]),
    ]


def sound_dl_steps(cond):
    # Tetapan > Bunyi azan: fetch the sound just chosen if it isn't downloaded
    # yet (dl_need, from settings_apply.js); sound_dl.js records and reports it.
    path = AZAN_PHONE_DIR + '%dl_file'
    get = cond + [('%dl_need', MATCH, '1')]
    return [
        flash('eSolat: memuat turun bunyi azan...', cond=get),
        create_dir(AZAN_PHONE_DIR.rstrip('/'), cond=get),
        var_clear('%err', cond=get),
        var_clear('%http_response_code', cond=get),
        http_get(AZAN_DIR_URL + '%dl_file', path, follow_redirects=True, timeout=300,
                 label='Muat turun bunyi azan', cond=get),
        var_set('%dl_ok', '1', cond=get + [('%http_response_code', MATCH, '200'), ('%err', NOT_SET, '')]),
        delete_file(path, cond=get + [('%dl_ok', NOT_MATCH, '1')]),
        javascriptlet('sound_dl', 'Keputusan muat turun', cond=cond),
    ]


TASKS = [
    (901, T_MAIN, [
        javascriptlet('prepare', 'Sediakan'),
        perform_task(T_ZONE, cond=ZONE_FLAG),
        stop(cond=ZONE_FLAG),
        flash('eSolat: memuat turun data waktu solat...', cond=DL_FLAG),
        delete_file('eSolat/muat_turun.json', cond=DL_FLAG),
        esolat_download(cond=DL_FLAG),
        *chosen_azan_download('%EsBunyiAzan', '%dl_azan', 'Muat turun bunyi azan'),
        *chosen_azan_download('%EsBunyiSubuh', '%dl_subuh', 'Muat turun bunyi azan Subuh'),
        javascriptlet('run', 'Kira waktu solat'),
        *volume_back(),
        var_set('%EsDiagMain', '%DATE %TIME set=%vol_set', cond=[('%vol_set', IS_SET, '')]),
        # After the notification is up: December fetch of next year's data.
        delete_file(NEXT_TMP, cond=NEXT_FLAG),
        http_request(ESOLAT_URL, NEXT_TMP, method=HTTP_POST,
                     headers='Content-Type:application/x-www-form-urlencoded',
                     query='r:esolatApi/takwimsolat\nperiod:duration\nzone:%EsZone', body='%next_body',
                     trust_any_cert=True, label='Muat turun tahun depan', cond=NEXT_FLAG),
        javascriptlet('housekeep', 'Simpan tahun depan, buang fail lama'),
    ]),
    (902, T_ZONE, [
        javascriptlet('zone_states', 'Senarai negeri'),
        array_set('%states', '%state_items'),
        var_clear('%ld_selected'),
        var_clear('%ld_button'),
        list_dialog('Pilih Negeri', '%states', 'Batal', label='Dialog negeri'),
        flash('Pemilihan zon dibatalkan', cond=[('%ld_selected', NOT_SET, '')]),
        stop(cond=[('%ld_selected', NOT_SET, '')]),
        javascriptlet('zone_list', 'Senarai zon'),
        array_set('%zones', '%zone_items'),
        var_clear('%ld_selected'),
        var_clear('%ld_button'),
        list_dialog('Pilih Zon', '%zones', 'Batal', label='Dialog zon'),
        # Batal: back to the list of states (action 1).
        goto(1, label='Kembali ke negeri', cond=[('%ld_selected', NOT_SET, '')]),
        javascriptlet('zone_save', 'Simpan zon'),
        stop(cond=[('%zone_ok', NOT_MATCH, '1')]),
        flash('Zon solat: %EsZone'),
        perform_task(T_MAIN),
    ]),
    (903, T_TABLE, [
        # Buttons: Tetapan always; Muat Semula too while run.js shows an error
        # (the global EsRalat is 1). The other actions are in the Tetapan menu.
        table_notify(with_refresh=True, cond=[('%EsRalat', MATCH, '1')]),
        table_notify(with_refresh=False, cond=[('%EsRalat', NOT_MATCH, '1')]),
    ]),
    (904, T_ALERT, [
        # run.js fills %EsAlertText before calling this task. If the task runs
        # any other way (e.g. by hand from Tasker) it is still unset, so give
        # it the standard wording rather than an empty expanded text.
        var_set('%EsAlertText', 'Telah masuk waktu solat fardhu %EsAlertName bagi kawasan %EsZoneName '
                'dan kawasan-kawasan yang sewaktu dengannya. Marilah menunaikan solat.',
                cond=[('%EsAlertText', NOT_SET, '')], label='Teks azan lalai'),
        an_notify('azan', {
            'notificaitionid': 'AzanNotify',
            'config_notification_title': 'Telah masuk waktu %EsAlertName',
            'config_notification_text': '%EsAlertTime · %EsZoneName',
            'TitleExpanded': 'Telah masuk waktu %EsAlertName · %EsAlertTime',
            'TextExpanded': '%EsAlertText',
            'config_notification_icon': ICON_URL,
            'UseHTML': 'true',
            'config_notification_persistent': 'false',
            'config_notification_priority': NULL,
            'config_notification_action_on_dismiss': CMD_STOP,
            'config_notification_action_button1': CMD_STOP,
            'config_notification_action_label1': 'Henti Azan',
            'config_action_1_icon': 'ic_launcher',
            'Button1UnlockScreen': 'false',
            'config_notification_action_button2': NULL,
            'config_notification_action_label2': NULL,
            'config_action_2_icon': NULL,
            'Button2UnlockScreen': 'false',
            'GroupKey': 'Azan',
            'NotificationChannelId': 'AzanNotification',
        }, f'Use HTML: true\nTitle: Telah masuk waktu %EsAlertName\nText: %EsAlertTime · %EsZoneName\nId: AzanNotify\n'
           f'Action on Dismiss: {CMD_STOP}\nButton 1: {CMD_STOP} (Henti Azan)', label='Notifikasi azan'),
    ]),
    (909, T_REMIND, [
        an_notify('peringatan', {
            # Same id as the azan notification, so the prayer's own alert
            # replaces the reminder when the time comes.
            'notificaitionid': 'AzanNotify',
            'config_notification_title': '%EsRemindTitle',
            'config_notification_text': '%EsZoneName',
            'TitleExpanded': '%EsRemindTitle',
            'TextExpanded': '%EsRemindText',
            'config_notification_icon': ICON_URL,
            'UseHTML': 'true',
            'config_notification_persistent': 'false',
            'config_notification_priority': NULL,
            'config_notification_action_on_dismiss': NULL,
            'config_notification_action_button1': NULL,
            'config_notification_action_label1': NULL,
            'config_action_1_icon': NULL,
            'Button1UnlockScreen': 'false',
            'config_notification_action_button2': NULL,
            'config_notification_action_label2': NULL,
            'config_action_2_icon': NULL,
            'Button2UnlockScreen': 'false',
            'GroupKey': 'Azan',
            'NotificationChannelId': 'AzanNotification',
        }, 'Use HTML: true\nTitle: %EsRemindTitle\nText: %EsZoneName\nId: AzanNotify', label='Notifikasi peringatan'),
    ]),
    (905, T_PLAY, [
        # No JavaScriptlet here: at azan time on 2026-12-09 the azan_vol script
        # (which only read and set variables) failed with "add wait task", which
        # stopped the task before Music Play. So it is all native actions.
        music_stop(),
        var_clear('%play'),
        var_clear('%vol_set'),
        # The phone's own media volume, so Henti Azan can put it back. The
        # user's Tasker has no %VOLM (seen 2026-12-09), so it is read from
        # Android's system setting; Run Shell is the fallback if that is empty.
        custom_setting_read('volume_music_speaker', '%vol_asal', label='Kelantangan telefon'),
        run_shell('settings get system volume_music_speaker', '%vol_sh', label='Kelantangan telefon (shell)',
                  cond=[('%vol_asal', NOT_MATCH, DIGIT)]),
        # The file: %par1 from run.js; else EsAzanPlay, which run.js sets just
        # before (the phone has been seen to drop par1), used once; else, run by
        # hand, the chosen azan (not the Subuh one) if it has been downloaded.
        # Otherwise %play stays unset and nothing plays.
        var_set('%play', '%par1', label='Fail azan', cond=[('%par1', IS_SET, '')]),
        var_set('%play', '%EsAzanPlay', cond=[('%play', NOT_SET, ''), ('%EsAzanPlay', IS_SET, '')]),
        var_set('%play', AZAN_PHONE_DIR + '%EsBunyiAzanOk',
                cond=[('%play', NOT_SET, ''), ('%EsBunyiAzanOk', MATCH, '%EsBunyiAzan')]),
        var_clear('%EsAzanPlay'),
        # The azan volume chosen in Tetapan (EsAzanVol, empty = Ikut telefon).
        # EsVolAsal keeps the phone's level until Henti Azan, or the main task
        # after 15 minutes, puts it back; a second azan before then keeps it.
        var_set('%EsVolAsal', '%vol_asal', label='Simpan kelantangan telefon',
                cond=PLAY_VOL + [('%EsVolAsal', NOT_MATCH, DIGIT), ('%vol_asal', MATCH, DIGIT)]),
        var_set('%EsVolAsal', '%vol_sh',
                cond=PLAY_VOL + [('%EsVolAsal', NOT_MATCH, DIGIT), ('%vol_sh', MATCH, DIGIT)]),
        var_set('%EsVolMs', '%TIMEMS', cond=PLAY_VOL),
        var_set('%vol_set', '%EsAzanVol', cond=PLAY_VOL),
        media_vol('%vol_set', label='Kelantangan', cond=[('%vol_set', IS_SET, '')]),
        custom_setting_read('volume_music_speaker', '%vol_1', label='Diag: kelantangan sebelum main'),
        music_play('%play', label='Main azan', cond=[('%play', IS_SET, '')]),
        # At Subuh on 2026-12-17 the level set above had not taken (8 set, still
        # 4 after the azan started), though it works when run by hand. So set it
        # again once the azan is playing.
        wait(2, cond=[('%vol_set', IS_SET, '')]),
        media_vol('%vol_set', label='Kelantangan semula', cond=[('%vol_set', IS_SET, '')]),
        wait(1, cond=[('%vol_set', IS_SET, '')]),
        # Temporary (2026-12-16): the azan volume works by hand but not at real
        # azan time. These EsDiag* notes show which task touched the volume.
        custom_setting_read('volume_music_speaker', '%vol_now', label='Diag: kelantangan sekarang'),
        var_set('%EsDiagPlay', '%DATE %TIME skrin=%SCREEN pilih=%EsAzanVol asal=%vol_asal set=%vol_set '
                'sebelum=%vol_1 sekarang=%vol_now'),
    ]),
    (906, T_STOP, [
        music_stop(),
        javascriptlet('azan_restore', 'Kelantangan asal', timeout=10),
        *volume_back(),
        var_set('%EsDiagStop', '%DATE %TIME set=%vol_set'),
    ]),
    (907, T_REFRESH, [
        # The Muat Semula button, shown on the notification after a failed load.
        *refresh_steps(),
        *result_dialog('Tutup'),
    ]),
    (910, T_SETTINGS, [
        # Start of each loop (the Goto actions below come back here): clear what
        # the last pass set, so nothing from it carries over.
        *[var_clear(v, label='Kosongkan' if i == 0 else None) for i, v in enumerate(SETTINGS_LOCALS)],
        javascriptlet('settings_menu', 'Menu tetapan'),
        array_set('%setitems', '%set_items'),
        var_clear('%ld_selected'),
        var_clear('%ld_button'),
        list_dialog('Tetapan eSolat', '%setitems', 'Tutup', label='Dialog tetapan'),
        stop(cond=[('%ld_selected', NOT_SET, '')]),
        javascriptlet('settings_pick', 'Pilihan tetapan'),
        # The second list. Zon comes back here once: states first, then zones.
        array_set('%subitems', '%sub_items', label='Senarai kedua', cond=SUB_FLAG),
        var_clear('%ld_selected', cond=SUB_FLAG),
        var_clear('%ld_button', cond=SUB_FLAG),
        list_dialog('%sub_title', '%subitems', 'Batal', label='Dialog pilihan', cond=SUB_FLAG),
        # Batal (or timeout) in the second list: back to the main menu.
        goto(1, label='Kembali ke menu', cond=SUB_FLAG + [('%ld_selected', NOT_SET, '')]),
        javascriptlet('settings_apply', 'Simpan tetapan', cond=SUB_FLAG),
        goto(SECOND_LIST, label='Senarai seterusnya', cond=[('%set_more', MATCH, '1')]),
        # Kemas Kini and Muat Semula run here, then show their result; any
        # choice or Kembali goes back to the menu (the Goto at the end).
        *update_steps(cond=[('%set_kind', MATCH, 'update')]),
        *refresh_steps(cond=[('%set_kind', MATCH, 'refresh')]),
        *sound_dl_steps(cond=[('%set_kind', MATCH, 'sound_dl')]),
        *result_dialog('Kembali', cond=[('%res_title', IS_SET, '')]),
        flash('%set_msg', cond=[('%set_show', MATCH, '1')]),
        perform_task(T_MAIN, cond=[('%set_refresh', MATCH, '1')]),
        stop(cond=[('%set_close', MATCH, '1')]),
        # Show the main menu again with the new value; Tutup ends the task.
        goto(1, label='Menu semula'),
    ]),
    (920, T_WARN, [
        an_notify('amaran', {
            'notificaitionid': 'eSolatAmaran',
            'config_notification_title': '%EsWarnTitle',
            'config_notification_text': '%EsZoneName',
            'TitleExpanded': '%EsWarnTitle',
            'TextExpanded': '%EsWarnText',
            'config_notification_icon': ICON_URL,
            'UseHTML': 'true',
            'config_notification_persistent': 'false',
            'config_notification_priority': NULL,
            'config_notification_action_on_dismiss': NULL,
            'config_notification_action_button1': NULL,
            'config_notification_action_label1': NULL,
            'config_action_1_icon': NULL,
            'Button1UnlockScreen': 'false',
            'config_notification_action_button2': NULL,
            'config_notification_action_label2': NULL,
            'config_action_2_icon': NULL,
            'Button2UnlockScreen': 'false',
            'GroupKey': 'eSolat_amaran',
            'NotificationChannelId': 'AzanNotification',
        }, 'Use HTML: true\nTitle: %EsWarnTitle\nText: %EsZoneName\nId: eSolatAmaran', label='Notifikasi amaran'),
    ]),
    (908, T_INFO, [
        # Friday morning (al-Kahfi) and the sunnah fast the evening before.
        an_notify('info', {
            'notificaitionid': 'eSolatInfo',
            'config_notification_title': '%EsInfoTitle',
            'config_notification_text': '%EsZoneName',
            'TitleExpanded': '%EsInfoTitle',
            'TextExpanded': '%EsInfoText',
            'config_notification_icon': ICON_URL,
            'UseHTML': 'true',
            'config_notification_persistent': 'false',
            'config_notification_priority': NULL,
            'config_notification_action_on_dismiss': NULL,
            'config_notification_action_button1': NULL,
            'config_notification_action_label1': NULL,
            'config_action_1_icon': NULL,
            'Button1UnlockScreen': 'false',
            'config_notification_action_button2': NULL,
            'config_notification_action_label2': NULL,
            'config_action_2_icon': NULL,
            'Button2UnlockScreen': 'false',
            'GroupKey': 'eSolat_info',
            'NotificationChannelId': 'AzanNotification',
        }, 'Use HTML: true\nTitle: %EsInfoTitle\nText: %EsZoneName\nId: eSolatInfo', label='Notifikasi info'),
    ]),
]

TASK_IDS = {name: tid for tid, name, _ in TASKS}

# ---------------------------------------------------------------------------
# Profiles
# ---------------------------------------------------------------------------
PROFILES = [
    (911, 'eSolat Boot', T_MAIN, '<Event sr="con0" ve="2"><code>411</code><pri>0</pri></Event>'),
    (912, 'eSolat Tengah Malam', T_MAIN, '<Time sr="con0"><fh>0</fh><fm>1</fm><th>0</th><tm>1</tm></Time>'),
    (913, 'eSolat Waktu Solat', T_MAIN,
     '<Time sr="con0"><fromvar>%EsNextTime</fromvar><tovar>%EsNextTime</tovar></Time>'),
    (914, 'eSolat Henti Azan', T_STOP, an_command_event('cmd-stop', CMD_STOP)),
    (915, 'eSolat Muat Semula', T_REFRESH, an_command_event('cmd-refresh', CMD_REFRESH)),
    (918, 'eSolat Tetapan', T_SETTINGS, an_command_event('cmd-settings', CMD_SETTINGS)),
]

DESCRIPTION = """<p>
    Waktu solat Malaysia (data JAKIM e-Solat) dalam notifikasi, dengan azan apabila masuk waktu.
</p>
<p>
    Fungsi:
    <ul>
        <li>Notifikasi jadual waktu solat, dengan butang <b>Tetapan</b> (dan <b>Muat Semula</b> jika data gagal dimuat turun)</li>
        <li>Notifikasi dan azan apabila masuk waktu (azan Subuh berasingan; Jumaat tanpa azan; tiada azan dalam mod senyap atau Jangan Ganggu)</li>
        <li>Peringatan beberapa minit sebelum masuk waktu, dan notifikasi Imsak dalam bulan Ramadan</li>
        <li>Notifikasi waktu Dhuha (tanpa azan); tajuk "Menuju Dhuha" selepas Syuruk</li>
        <li>Peringatan puasa sunat pada waktu Isyak malam sebelumnya (Isnin, Khamis, Ayyamul Bidh, Arafah, Tasua, Asyura, enam Syawal), dan tanda "Puasa sunat" pada jadual</li>
        <li>Peringatan pagi Jumaat (Surah al-Kahfi, waktu solat Jumaat)</li>
        <li>Bunyi azan: pilih dalam Tetapan (dimuat turun dari GitHub ke eSolat/azan), dengan kelantangan azan</li>
        <li>Leret atau tekan <b>Henti Azan</b> pada notifikasi azan untuk menghentikan azan</li>
        <li>Kiraan detik ke waktu solat seterusnya pada notifikasi, dan tanda ▸ pada jadual (selepas Isyak, jadual esok)</li>
        <li><b>Tetapan</b> (butang, atau tekan notifikasi jadual): azan, bunyi azan, peringatan, Dhuha, puasa sunat, Jumaat, WiFi senyap, zon, Muat Semula dan Kemas Kini</li>
        <li>Amaran dari 28 Disember jika data tahun depan belum diterbitkan</li>
    </ul>
</p>
<p>
    Tetapan (dari menu Tetapan, atau pemboleh ubah global):
    <ul>
        <li><b>%EsAzan</b> = off untuk notifikasi sahaja tanpa azan</li>
        <li><b>%EsSenyapWifi</b> = senarai nama WiFi (dipisah koma); azan tidak dimainkan apabila salah satunya berdekatan atau disambung</li>
        <li><b>%EsPeringatan</b> = minit peringatan sebelum waktu solat (5 hingga 60, lalai 10), atau off</li>
        <li><b>%EsDhuha</b>, <b>%EsJumaat</b> = off untuk mematikan notifikasi Dhuha / peringatan Jumaat</li>
        <li><b>%EsPuasa</b> = all, isnin (Isnin &amp; Khamis sahaja), khas (hari khas sahaja) atau off</li>
    </ul>
</p>
<p>
    Memerlukan: AutoNotification.<br>
    Data dimuat turun setahun sekali dari <a target="_blank" href="https://www.e-solat.gov.my/">Portal e-Solat</a>, JAKIM,
    dan disimpan dalam folder eSolat.
</p>
<p>
    Untuk sebarang komen / cadangan, sila hubungi <strong><a target="_blank" href="https://t.me/o2uk3yo">2uk3y</a></strong>
</p>"""


def build():
    parts = ['<TaskerData sr="" dvi="1" tv="6.7.9">']
    for pid, name, task, context in PROFILES:
        parts.append(f'<Profile sr="prof{pid}" ve="2"><cdate>{NOW_MS}</cdate><clp>true</clp><edate>{NOW_MS}</edate>'
                     f'<id>{pid}</id><mid0>{TASK_IDS[task]}</mid0><nme>{x(name)}</nme>{context}</Profile>')
    parts.append(
        '<Project sr="proj0" ve="2">'
        f'<cdate>{NOW_MS}</cdate><id>{uuid.uuid5(uuid.NAMESPACE_URL, "esolat-tasker/project")}</id>'
        '<name>eSolat</name>'
        f'<pids>{",".join(str(p[0]) for p in PROFILES)}</pids>'
        f'<tids>{",".join(str(t[0]) for t in TASKS)}</tids>'
        f'<Share sr="Share"><b>false</b><d>{x(DESCRIPTION)}</d><g>AutoNotification,Notifications</g>'
        '<p>true</p><t>eSolat</t></Share>'
        '</Project>')
    for tid, name, actions in TASKS:
        body = ''.join(a.xml(i) for i, a in enumerate(actions))
        parts.append(f'<Task sr="task{tid}"><cdate>{NOW_MS}</cdate><edate>{NOW_MS}</edate><id>{tid}</id>'
                     f'<nme>{x(name)}</nme><pri>100</pri>{body}</Task>')
    parts.append('</TaskerData>')
    xml = '\n'.join(parts) + '\n'

    ET.fromstring(xml)   # must be well-formed
    if CHECK:
        stale = [] if OUT.read_text(encoding='utf-8') == xml else [str(OUT.relative_to(ROOT))]
        for name, code in JS_SCRIPTS.items():
            f = DIST / 'js' / f'{name}.js'
            if not f.exists() or f.read_text(encoding='utf-8') != code:
                stale.append(str(f.relative_to(ROOT)))
        if stale:
            sys.exit('build --check: out of date (run python3 build.py and commit dist/): ' + ', '.join(stale))
        print('build --check: dist/ matches src/')
        return
    DIST.mkdir(exist_ok=True)
    OUT.write_text(xml, encoding='utf-8')

    # Also write the bundled scripts, for the Node tests and for review.
    jsdir = DIST / 'js'
    jsdir.mkdir(exist_ok=True)
    for name, code in JS_SCRIPTS.items():
        (jsdir / f'{name}.js').write_text(code, encoding='utf-8')
        if shutil.which('node'):
            r = subprocess.run(['node', '--check', str(jsdir / f'{name}.js')], capture_output=True, text=True)
            if r.returncode:
                sys.exit(f'build: syntax error in {name}.js\n{r.stderr}')

    print(f'built {OUT.relative_to(ROOT)}: {len(PROFILES)} profiles, {len(TASKS)} tasks, '
          f'{sum(len(a) for _, _, a in TASKS)} actions')


if __name__ == '__main__':
    build()
