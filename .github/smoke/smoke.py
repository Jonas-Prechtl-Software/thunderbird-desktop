"""smoke.py <thunderbird binary> <outdir>: drives a real build and checks the app bar."""
import base64, os, subprocess, sys, time
exe, out = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]); os.makedirs(out, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__)); os.chdir(here)
subprocess.run([sys.executable, 'mkprof.py'], check=True)
with open('prof/user.js', 'a') as f: f.write('\nuser_pref("marionette.port", 2840);\n')
from mar import M
os.environ['MOZ_REMOTE_ALLOW_SYSTEM_ACCESS'] = '1'
log = open(os.path.join(out, 'app.log'), 'w')
app = subprocess.Popen([exe, '--no-remote', '--profile', os.path.join(here, 'prof'), '--marionette', '--remote-allow-system-access'], stdout=log, stderr=log)
bad = []
def check(name, got, want):
    ok = got == want; print('PASS' if ok else 'FAIL', name, got if ok else f'got {got!r} want {want!r}', flush=True)
    if not ok: bad.append(name)
P = '''const w=Services.wm.getMostRecentWindow("mail:3pane");const d=w.document,r=d.documentElement,t=d.getElementById("tabmail"),S=Services.prefs;const ms=n=>new Promise(r=>setTimeout(r,n));
const q=s=>d.querySelector(s);const shown=e=>!!e&&e.getBoundingClientRect().height>0&&w.getComputedStyle(e).visibility=="visible";const ents=()=>[...d.querySelectorAll("#appBarTabs .spaces-toolbar-button")];
const state=()=>({bar:r.hasAttribute("app-bar"),tabs:shown(q("#tabs-toolbar")),col:r.hasAttribute("navigation-column")});'''
try:
    m = M(2840, 90)
    js = lambda s, *a: m.js(P + s, *a)
    def snap(n): open(os.path.join(out, n + '.png'), 'wb').write(base64.b64decode(m.c('WebDriver:TakeScreenshot', {'full': False})['value']))
    time.sleep(4)
    print(js('return [Services.appinfo.name,Services.appinfo.version,Services.appinfo.appBuildID,Services.appinfo.OS,Services.locale.appLocaleAsBCP47]'))
    js('''w.moveTo(0,0);w.resizeTo(1440,900);const {MailServices}=ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");const a=t.currentAbout3Pane;
a.displayFolder(MailServices.accounts.accounts[0].incomingServer.rootFolder.subFolders.find(f=>f.name=="Inbox"));await ms(2500);a.paneLayout.messagePaneSplitter.width=600;a.paneLayout.folderPaneSplitter.width=225;a.threadTree.selectedIndex=1;S.setBoolPref("mail.tabs.autoHide",false);await ms(1500)''')
    check('default', js('return state()'), dict(bar=False, tabs=True, col=True)); snap('0-off')
    check('toggle on', js('S.setBoolPref("mail.appearance.appBar",true);await ms(1200);return state()'), dict(bar=True, tabs=False, col=False)); snap('1-mail')
    check('labels', js('return ["mail","addressBook","calendar","tasks","chat","settings"].every(n=>{const b=q("#"+n+"Button");return shown(b)&&b.dataset.label&&!b.dataset.label.includes("(")})'), True)
    print('  labels:', js('return [...d.querySelectorAll("#spacesToolbar [data-label]")].map(b=>b.dataset.label+(b.scrollWidth>b.clientWidth?" CLIPPED":""))'))
    check('no entries', js('return ents().length'), 0)
    js('const a=t.currentAbout3Pane;w.openTab("mailMessageTab",{messageURI:a.gDBView.URIForFirstSelectedMessage,viewWrapper:a.gViewWrapper});await ms(2500)'); snap('2-opened')
    check('message entry', js('return [ents().length,ents()[0]?.classList.contains("current"),q("#spacesToolbar").hasAttribute("tab-selected")]'), [1, True, True])
    check('mail button returns', js('q("#mailButton").click();await ms(500);return [t.tabInfo.indexOf(t.currentTabInfo),q("#spacesToolbar").hasAttribute("tab-selected")]'), [0, False])
    check('entry switches', js('ents()[0].click();await ms(400);return t.tabInfo.indexOf(t.currentTabInfo)'), 1)
    check('entry closes', js('q(".app-bar-tab-close").click();await ms(600);return [t.tabInfo.length,ents().length]'), [1, 0])
    check('all spaces', js('const o=[];for(const n of ["addressBook","calendar","tasks","chat","settings","mail"]){q("#"+n+"Button").click();await ms(1300);o.push(q("#"+n+"Button").classList.contains("current"))}return [o.every(x=>x),ents().length]'), [True, 0])
    js('q("#calendarButton").click();await ms(1500)'); snap('3-calendar')
    js('q("#addressBookButton").click();await ms(1500)'); snap('4-addressbook')
    check('settings checkbox', js('q("#settingsButton").click();await ms(800);w.openPreferencesTab("paneAppearance");await ms(1500);const c=()=>t.currentTabInfo.browser.contentDocument.getElementById("appearanceAppBar");const o=[c().checked,!!c().label];c().click();await ms(600);o.push(state().bar,state().tabs);c().click();await ms(600);o.push(state().bar,state().tabs);return o'), [True, True, False, True, True, False]); snap('5-settings')
    check('toolbar hidden shows tabs', js('w.gSpacesToolbar.toggleToolbar(true);await ms(500);const a=state();w.gSpacesToolbar.toggleToolbar(false);await ms(500);return [a.bar,a.tabs,state().bar,state().tabs]'), [False, True, True, False])
    js('q("#mailButton").click();S.setIntPref("ui.systemUsesDarkTheme",1);await ms(1200)'); snap('6-dark'); js('S.setIntPref("ui.systemUsesDarkTheme",0);await ms(300)')
    for dsg in ('graphite', 'paper', 'classic', 'slate'):
        check('design ' + dsg, js('S.setStringPref("mail.appearance.design",args[0]);await ms(700);return state()', dsg), dict(bar=True, tabs=False, col=False)); snap('7-' + dsg)
    for l in (1, 2, 0):
        check(f'layout {l}', js('S.setIntPref("mail.pane_config.dynamic",args[0]);await ms(700);const b=t.currentTabInfo.chromeBrowser.getBoundingClientRect(),n=q("#navigation-toolbox").getBoundingClientRect(),s=q("#status-bar").getBoundingClientRect();return [Math.abs(b.top-n.bottom)<2,Math.abs(b.bottom-s.top)<2]', l), [True, True])
    check('toggle off', js('S.setBoolPref("mail.appearance.appBar",false);await ms(900);return state()'), dict(bar=False, tabs=True, col=True)); snap('8-off-again')
    errs = js('return Services.console.getMessageArray().map(x=>x.message).filter(x=>/appBar|app-bar|navigationColumn|designs\\/|appearance-app/i.test(x)).slice(0,10)'); check('console', errs, [])
finally:
    app.terminate()
    try: app.wait(15)
    except subprocess.TimeoutExpired: app.kill()
print('FAILED: ' + ', '.join(bad) if bad else 'ALL PASSED'); sys.exit(bool(bad))
