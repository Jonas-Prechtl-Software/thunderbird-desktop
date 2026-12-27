import os,shutil,datetime,email.utils
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.mime.application import MIMEApplication
P='prof'; shutil.rmtree(P,ignore_errors=True); os.makedirs(P)
now=datetime.datetime.now()
def dt(h): return email.utils.format_datetime((now-datetime.timedelta(hours=h)).astimezone())
HTML='''<html><body style="font-family:sans-serif"><p>Hallo Max,</p><p>der Projektstatus f\u00fcr diese Woche ist fertig. Alle Aufgaben liegen im Zeitplan.</p><p><b>N\u00e4chste Schritte:</b></p><ul><li>Notizen durchlesen</li><li>Offene Fragen sammeln</li><li>R\u00fcckmeldung geben</li></ul><p>Sag kurz Bescheid, falls etwas fehlt.</p><p>Viele Gr\u00fc\u00dfe<br>Anna</p></body></html>'''
H2='''<html><body style="font-family:sans-serif"><p>Hallo Max,</p><p>anbei findest du die Unterlagen f\u00fcr die Besprechung am Donnerstag. Schau sie dir vorher bitte kurz an.</p><p><b>Themen:</b></p><ul><li>R\u00fcckblick auf den letzten Monat</li><li>Aufgaben f\u00fcr die n\u00e4chsten Wochen</li><li>Offene Fragen</li></ul><p>Wenn du ein weiteres Thema hast, schreib mir einfach.</p><p>Viele Gr\u00fc\u00dfe<br>Erika</p></body></html>'''
def msg(i,frm,to,sub,h,read,body=None,star=0,att=None,ref=None,html=None,tag=''):
    b0=(MIMEText(html,'html','utf-8') if html else MIMEText(body or f'Hallo Max,\n\n{sub} \u2013 Details wie besprochen.\n\nViele Gr\u00fc\u00dfe\n{frm.split(" <")[0]}\n','plain','utf-8'))
    m=MIMEMultipart() if att else b0
    if att: m.attach(b0)
    for a in att or []:
        x=MIMEApplication(b'0'*48213,'pdf'); x.add_header('Content-Disposition','attachment',filename=a); m.attach(x)
    m['From']=frm;m['To']=to;m['Subject']=sub;m['Date']=dt(h);m['Message-ID']=f'<{i}@example.org>'
    if ref: m['In-Reply-To']=f'<{ref}@example.org>'; m['References']=f'<{ref}@example.org>'
    st=(1 if read else 0)|(4 if star else 0)
    return f'From - Mon Jan  1 00:00:00 2026\nX-Mozilla-Status: {st:04x}\nX-Mozilla-Status2: 00000000\nX-Mozilla-Keys: {tag}\n'+m.as_string()+'\n\n'
A='Max Mustermann <max@example.org>'
I=[msg('a1','Anna Beispiel <anna@example.org>',A,'Projektstatus diese Woche',1,0,att=['Status.pdf','Notizen.pdf'],html=HTML,star=1),
msg('a1b','Peter Muster <peter@example.org>',A,'Re: Projektstatus diese Woche',.7,0,ref='a1'),
msg('a1c','Anna Beispiel <anna@example.org>',A,'Re: Projektstatus diese Woche',.4,0,ref='a1'),
msg('a2','Erika Beispiel <erika@example.net>',A,'Unterlagen f\u00fcr die Besprechung',2.5,0,html=H2,att=['Agenda.pdf','Unterlagen.pdf'],tag='$label1'),
msg('a3','Kundenservice <service@example.com>',A,'Ihre Anfrage ist eingegangen',5,1),
msg('a4','Thomas Muster <thomas@example.org>',A,'Protokoll der Besprechung',8,1,tag='$label2'),
msg('a5','Julia Beispiel <julia@example.net>',A,'Fotos vom Ausflug',22,1,star=1),
msg('a6','Beispiel GmbH <info@example.org>',A,'Beispielrechnung',26,1,att=['Rechnung.pdf']),
msg('a7','Laura Muster <laura@example.org>',A,'Terminvorschlag',30,0),
msg('a8','Paul Beispiel <paul@example.net>',A,'Kurze R\u00fcckfrage',50,1),
msg('a9','Anna Beispiel <anna@example.org>',A,'Entwurf, zweite Fassung',55,1,att=['Entwurf.pdf'],tag='$label4'),
msg('b1','Newsletter <news@example.com>',A,'Neuigkeiten im Dezember',74,1),
msg('b2','Peter Muster <peter@example.org>',A,'Zusammenfassung',80,1),
msg('b3','Erika Beispiel <erika@example.net>',A,'Einladung zum Workshop',98,1),
msg('b4','Verein <info@example.net>',A,'Erinnerung',120,1),
msg('b5','Thomas Muster <thomas@example.org>',A,'Beispieldatei',140,1)]
def box(d,name,ms): 
    os.makedirs(d,exist_ok=True); open(f'{d}/{name}','w',encoding='utf-8',newline='\n').write(''.join(ms))
w=P+'/Mail/work';h=P+'/Mail/home'
box(w,'Inbox',I); box(h,'Inbox',[msg('h1','Julia Beispiel <julia@example.net>',A,'Wochenende am See',3,0),msg('h2','Verein <info@example.net>',A,'Jahresversammlung',40,1)])
for d in (w,h):
    for n in ('Drafts','Sent','Archives','Junk','Trash'): box(d,n,[])
box(w,'Drafts',[msg('d1',A,'anna@example.org','Entwurf',3,1)])
for n in ('Projekte','Beispiele','Dokumente'): box(w,n,[msg('p'+n,'Peter Muster <peter@example.org>',A,n+' Notiz',90,n!='Beispiele')])
os.makedirs(P+'/Mail/Local Folders',exist_ok=True)
pp=os.path.abspath(P).replace(chr(92),'/')
pr={'mail.accountmanager.accounts':'account1,account2,account3','mail.accountmanager.defaultaccount':'account1','mail.accountmanager.localfoldersserver':'server3',
'mail.account.account1.server':'server1','mail.account.account1.identities':'id1','mail.account.account2.server':'server2','mail.account.account2.identities':'id2','mail.account.account3.server':'server3'}
for i,(n,d,em) in enumerate([('Arbeit','work','max@example.org'),('Privat','home','max@example.net')],1):
    s=f'mail.server.server{i}.'
    pr.update({s+'type':'pop3',s+'hostname':f'pop{i}.invalid',s+'userName':em,s+'name':n,s+'directory':f'{pp}/Mail/{d}',s+'directory-rel':f'[ProfD]Mail/{d}',s+'login_at_startup':False,s+'check_new_mail':False,s+'download_on_biff':False,s+'storeContractID':'@mozilla.org/msgstore/berkeleystore;1',s+'socketType':3,s+'spamActionTargetAccount':f'mailbox://max%40example.{"org" if i==1 else "net"}@pop{i}.invalid',
    f'mail.identity.id{i}.fullName':'Max Mustermann',f'mail.identity.id{i}.useremail':em,f'mail.identity.id{i}.valid':True})
s='mail.server.server3.';pr.update({s+'type':'none',s+'hostname':'Local Folders',s+'userName':'nobody',s+'name':'Lokale Ordner',s+'directory':f'{pp}/Mail/Local Folders',s+'directory-rel':'[ProfD]Mail/Local Folders'})
pr.update({'mail.provider.suppress_dialog_on_startup':True,'mail.spotlight.firstRunDone':True,'mail.winsearch.firstRunDone':True,'mailnews.start_page.enabled':False,'mailnews.start_page_override.mstone':'ignore','mail.rights.version':1,'app.donation.eoy.version.viewed':999,'datareporting.policy.dataSubmissionEnabled':False,'datareporting.policy.bypassNotification':True,'mail.shell.checkDefaultClient':False,'mail.inappnotifications.enabled':False,'app.update.enabled':False,'extensions.update.enabled':False,'network.online':False,'offline.startup_state':3,'mail.pane_config.dynamic':2,'mail.threadpane.listview':0,'mail.uidensity':1,'browser.cache.disk.enable':False,'mail.biff.show_alert':False,'toolkit.telemetry.enabled':False,'messenger.startup.action':0,'mail.uifontsize':13,'intl.regional_prefs.use_os_locales':True,'devtools.chrome.enabled':True,'remote.prefs.recommended':True,'xpinstall.signatures.required':False,'ui.useOverlayScrollbars':1,'widget.gtk.overlay-scrollbars.enabled':True,'layout.css.devPixelsPerPx':os.environ.get('SMOKE_SCALE','2.0'),'font.name.sans-serif.x-western':'Inter','mail.folder.views.version':1})
j=lambda v:'true' if v is True else 'false' if v is False else str(v) if isinstance(v,int) else '"'+str(v)+'"'
open(P+'/user.js','w',encoding='utf-8').write(''.join(f'user_pref("{k}", {j(v)});\n' for k,v in pr.items()))
