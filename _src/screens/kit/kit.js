/* SecondBrain screen kit (kit.js): the shared runtime for the recorded app screens.
 *
 * Load after kit.css:  <link rel="stylesheet" href="../kit/kit.css">
 *                      <script src="../kit/kit.js"></script>
 * Then build the page at load and call KIT.run({ duration, seek }).
 *
 * Page contract (../README.md): 393 x 852, ?lang=en|it, window.SCREEN.duration,
 * CSS @keyframes / Web Animations created at load (the recorder pauses them and
 * sets currentTime), JS-driven state in window.seek(t) (pure, seeded), and a
 * preview loop when opened without record=1. KIT.run() implements all of that.
 *
 * API (all on window.KIT)
 *   lang, rec, card       'en'|'it'; record=1; card=1 (render the pop-out card only)
 *   param(name)           any other query parameter (string or null)
 *   t(key, vars)          app strings, i18next style: t('chat:tapToRecord'),
 *                         t('settings:exportDoneBody', {count: 217}),
 *                         t('chat:stepsCount', {count: 3}) picks _one/_other.
 *                         Namespaces: common tabs chat calendar settings notes
 *                         briefing tutorial connectAi notifications.
 *   pick({en, it})        the value for the current language.
 *   esc(s)                HTML-escape.
 *   clamp lerp            numbers.
 *   ease.{linear,outCubic,outQuart,outQuint,inOutCubic,inOutSine,outExpo}
 *   prog(t, t0, dur, ease=outCubic)  0..1 progress of a segment.
 *   spring(t, {response=0.45, damping=1})  step response 0 -> 1 of an Apple-style
 *                         spring (response = period in s, damping = ratio).
 *   springEasing({response, damping}) -> {easing, duration}: the same spring as a
 *                         CSS linear() easing, for keyframes and el.animate().
 *   springIn(t, t0, {response, damping, dur})  like spring() from t0 but lands on exactly 1
 *                         at t0 + dur (default 1.6 x response) and stays there.
 *   glide(t, tStop, len=1.2)  a clock that runs 1:1, then eases to a stop at tStop
 *                         (for loops like the orb's morph that must hold still at the end).
 *   rng(seed)             seeded PRNG (mulberry32) -> () => [0,1). Never Math.random.
 *   noise(seed)           smooth 1D value noise -> (x) => [0,1).
 *   icon(name, {size=24, stroke=2, color, fill, cls, style})  inline SVG.
 *                         Lucide (the app's content icons): message-circle network
 *                         calendar calendar-days folder-open folder sunrise trash-2
 *                         keyboard paperclip x search refresh-cw crosshair chevron-*
 *                         bell clock plus minus arrow-left square square-check-big
 *                         settings link-2 download rotate-ccw shield shield-check
 *                         file file-text mic play pause check user user-x
 *                         loader-circle house circle-check copy share-2 save lock
 *                         sparkles globe mail repeat send arrow-up image users ...
 *                         SF-Symbol look-alikes (the iOS chrome): sf-message
 *                         sf-brain-head sf-calendar sf-folder sf-sun-horizon
 *                         sf-trash sf-xmark.
 *   statusBar()           9:41, signal, Wi-Fi, battery (HTML string; z-index 100).
 *   tabBar(active, {set}) FloatingTabBar; active = 'record'|'brain'|'calendar'|'notes';
 *                         set 'sf' (iOS, default) or 'lucide' (the app's fallback icons).
 *   drawerButton(o)       the top-left sun.horizon circle; trashButton(o) the top-right one.
 *                         o: {set, variant: 'glass'|'plain'|'flat', size=44, top=65, side=16, dim}.
 *   cornerButtons({bottom=98})  the chat's keyboard and paperclip circles.
 *   brainLogo(size, color='#1e1e1e')  the app logo (node-graph brain) as SVG.
 *   brainMark(size, color='#707070')  BrainLoader's mark (AgentSteps rows).
 *   orb({size, glass, sub, color})  VoiceBlobOrb. Returns {el, svg, line, set(clock, wob, scale)}:
 *                         call set() from seek(t). orbWobble(intensity) = 0.05 + 0.16 i
 *                         (idle 0, thinking 0.5, recording 1).
 *   blobPath(cx, cy, r, wob, clock, ph=0, n=180)  lib/orbMotion traceBlob as SVG d.
 *   chat.user(text) chat.voice(seconds) chat.steps([{text, chevron}]) chat.noteCard({title, preview})
 *                         MessageList pieces as HTML strings (see kit.css .chat).
 *   stream(el)            splits el's text into word spans; returns {count, show(n)}:
 *                         show(n) reveals n words (fractional = the next one fading in).
 *   touch(x, y, at, {parent})  a tap indicator that lands at time 'at' (Web Animation).
 *   setSwitch(el, p)      iOS switch progress 0 (off) .. 1 (on); p may overshoot.
 *   switchHTML(cls)       a switch; cls 's26' gives the iOS 26 one (63 x 28, capsule knob).
 *   cardBox(rect, scale)  {x, y, w, h} of a pop-out card scaled from an element's rect,
 *                         centred on it (393 x 852 screen space).
 *   popCard(el, {scale, at, radius, background, border})  sets window.CARD and, with
 *                         ?card=1, shows only el's card on a clear page (see kit/cards.mjs).
 *   run({duration, seek}) sets window.SCREEN and window.seek, pauses everything with
 *                         record=1, or loops a preview (with ?t=1.5 it freezes at 1.5 s).
 */
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var lang = params.get('lang') === 'it' ? 'it' : 'en';
  var rec = params.get('record') === '1';
  var card = params.get('card') === '1';
  document.documentElement.lang = lang;
  if (card) document.documentElement.classList.add('card-mode');

  // ------------------------------------------------------------ strings
  // Copied from the app's locale files (lib/i18n/locales/{en,it}).
  var STR = {"en":{"common":{"cancel":"Cancel","delete":"Delete","save":"Save","edit":"Edit","done":"Done","confirm":"Confirm","error":"Error","loading":"Loading...","yes":"Yes","no":"No","ok":"OK","create":"Create","rename":"Rename","close":"Close","reset":"Reset","appName":"SecondBrain","deleteConfirmTitle":"Are you sure?","deleteConfirmMessage":"This action cannot be undone.","accept":"Accept","decline":"Decline","copy":"Copy","copied":"Copied","webShareCopied":"Copied to the clipboard. Paste it wherever you want to send it.","share":"Share","swipe":"Swipe","retry":"Retry","offline":{"title":"No internet connection"},"attach":"Attach","openInAnotherApp":"Open in another app","downloadFile":"Download","recenter":"Recenter","settings":"Settings","fileTypes":{"pdf":"PDF document","image":"Image","text":"Text document"},"previewUnavailableHere":"This file cannot be shown here.","previewNoData":"There is nothing to show for this file."},"tabs":{"record":"Record","notes":"Notes","brain":"Brain","calendar":"Calendar"},"chat":{"showInBrain":"Show in brain","tapToSpeak":"Tap to speak or type below","typeNote":"Type a note...","dropToAttach":"Drop files to attach","askSecondBrain":"Ask your SecondBrain...","askAnything":"Ask anything about your notes","chatTooLong":"Chat is too long. Reset to continue.","resetChat":"Reset Chat","resetChatConfirm":"Clear all messages?","secondBrain":"SecondBrain","online":"Online","tapToRecord":"tap to record","listening":"listening","thinking":"thinking","processing1":"Thinking...","processing2":"Reading your notes...","processing3":"Organizing thoughts...","processing4":"Almost there...","processing5":"Connecting ideas...","processing6":"Wrapping up...","liveVoice":"Listening to your message","liveText":"Reading your message","liveFiles":"Looking at the files you sent","stepsCount_one":"{{count}} step","stepsCount_other":"{{count}} steps","stepsShow":"Show the steps","stepsHide":"Hide the steps","stepDetailShow":"Show details","stepDetailHide":"Hide details","typeInstead":"Type instead","history":"History","useVoice":"Use voice","reviewShared":"Review shared note","recording":"Recording","tapToStop":"Tap to stop","openNote":"Open note","you":"You","addNoteOptional":"Add a note (optional)","send":"Send","resend":"Resend","voiceMessage":"Voice message","voiceCopied":"Voice message copied","maxLengthReached":"Max length reached, sending","messageActions":"Message","micSilentTitle":"We could not hear anything","micSilentMessage":"The recording came out silent. Check that nothing else is using the microphone, then try again."},"calendar":{"title":"Calendar","noEvents":"No events for this day","selectDay":"Select a day to view events","newEvent":"New Event","editEvent":"Edit Event","eventTitle":"Event title","description":"Description (optional)","startTime":"Start Time","endTime":"End Time","reminderTime":"Time","type":"Type","typeEvent":"Event","typeReminder":"Reminder","urgency":"Urgency","urgencyLow":"Low","urgencyMedium":"Medium","urgencyHigh":"High","urgencyCritical":"Critical","saving":"Saving...","createEvent":"Create Event","updateEvent":"Update Event","deleteEvent":"Delete Event","deleteEventConfirm":"Delete this event?","deleteThisEvent":"Delete this event","deleteAllOccurrences":"Delete all occurrences","linkedNote":"Linked Note","completed":"done","recurring":"Recurring","deviceEventManaged":"This event is imported from your device calendar. Edit or delete it in the Calendar app: SecondBrain keeps it in sync automatically.","months":{"0":"January","1":"February","2":"March","3":"April","4":"May","5":"June","6":"July","7":"August","8":"September","9":"October","10":"November","11":"December"},"weekdays":{"0":"Sun","1":"Mon","2":"Tue","3":"Wed","4":"Thu","5":"Fri","6":"Sat"},"viewMonth":"Month","viewWeek":"Week"},"settings":{"title":"Settings","displayName":"Display Name","language":"Language","languages":{"en":"English","it":"Italiano","es":"Español","fr":"Français","de":"Deutsch"},"sectionData":"Data","sectionLegal":"Legal","sectionAccount":"Account","sectionNotifications":"Notifications","morningBriefing":"Morning briefing","morningBriefingDesc":"Daily AI summary of your day. Pro only.","morningBriefingTime":"Briefing time","morningBriefingTimeDesc":"We'll ping you here every day","ringtone":"Ringtones","ringtoneDesc":"Pick a sound for each urgency level, separately for events and reminders.","ringtones":{"default":"System default","alarmed":"Alarmed","beeper":"Beeper","belligerent":"Belligerent","calm":"Calm","chord":"Chord","chord2":"Chord 2","chord2_rev":"Chord 2 Reverse","cloud":"Cloud","enharpment":"Enharpment","glass":"Glass","glisten":"Glisten","jinja":"Jinja","jinja2":"Jinja 2","polite":"Polite","reverie":"Reverie","sharp":"Sharp","taptap":"Tap Tap","whistleronic":"Whistleronic","whistleronic_down":"Whistleronic Down"},"calendarSync":"iPhone Calendar sync","calendarSync_android":"Android Calendar sync","calendarSyncDesc":"Mirror events to the system Calendar","calendarSyncEnable":"Enable sync","calendarSyncEnabled":"Sync is on. New events mirror to your iPhone Calendar.","calendarSyncEnabled_android":"Sync is on. New events mirror to your Android Calendar.","calendarSyncDisabled":"Sync is off.","calendarSyncPermissionDenied":"Calendar permission denied. Enable it in Settings > SecondBrain.","calendarSyncBackfill":"Sync existing events now","calendarSyncBackfillDone":"Existing events synced.","calendarSyncRemoveAll":"Remove all from iPhone","calendarSyncRemoveAll_android":"Remove all from Android","calendarSyncRemoveAllConfirm":"This deletes every SecondBrain event and reminder from your iPhone Calendar and Reminders apps. Your data in SecondBrain is not affected.","calendarSyncRemoveAllConfirm_android":"This deletes every SecondBrain event from your Android Calendar app. Your data in SecondBrain is not affected.","calendarSyncRemoveAllDone":"Removed from iPhone.","calendarSyncRemoveAllDone_android":"Removed from Android.","calendarImport":"Calendar import","calendarImportEnable":"Import device calendar","calendarImportEnabled":"Import is on. Upcoming events from your device calendar appear in SecondBrain.","calendarImportDisabled":"Import is off. Turn it on so SecondBrain can see your upcoming device calendar events.","calendarImportNow":"Import upcoming events now","calendarImportDone":"Device calendar imported.","resetNotes":"Reset All Notes","resetNotesDesc":"Delete all notes, folders, and events","resetNotesConfirm":"This will permanently delete all your notes, folders, and calendar events. This action cannot be undone.","resetting":"Resetting...","resetDoneTitle":"Done","resetDoneMessage":"All notes, folders, and events have been deleted.","resetErrorMessage":"Failed to reset notes. Please try again.","deleteAccount":"Delete Account","deleteAccountDesc":"Permanently delete your account and all data","deleteAccountConfirm":"This will permanently delete your account and all data. This cannot be undone.","deleting":"Deleting...","deleteErrorMessage":"Failed to delete account. Please try again.","signOut":"Sign Out","signOutConfirm":"Are you sure you want to log out?","disclaimerPrivacy":"Disclaimer & Privacy","disclaimerPrivacyDesc":"AI usage, data processing, and legal notices","privacyPolicy":"Privacy Policy","privacyPolicyDesc":"How we handle your data","termsOfUse":"Terms of Use","termsOfUseDesc":"Rules and guidelines","version":"Version","resetEverything":"Reset Everything","sectionSupport":"Support","contactSupport":"Contact support","getAppTitle":"Get the mobile app","getAppDesc":"Voice notes, reminders and widgets on your phone","sectionConnections":"Connections","connectAi":"Connect Claude or ChatGPT","connectAiDesc":"Use your SecondBrain memory inside your AI assistant","exportNotes":"Export all notes","exportNotesDesc":"Download every note as Markdown, in a zip","exporting":"Preparing your export…","exportDoneTitle":"Export ready","exportDoneBody":"{{count}} notes exported. Choose where to save the file.","exportEmpty":"You do not have any notes to export yet.","exportRateLimited":"You have exported your notes a few times today. Try again tomorrow.","exportFailed":"We could not prepare your export. Please try again.","briefingNoNotifTitle":"Briefing enabled","briefingNoNotifBody":"Notifications are off, so we can't send a reminder, but your briefing will still be ready when you open the app. Open Settings to turn notifications on.","openSettings":"Open Settings"},"notes":{"searchPlaceholder":"Search notes","searchBrainPlaceholder":"Search your brain","noResults":"No matching notes","title":"Notes","home":"Home","emptyFolder":"This folder is empty","noNotes":"No notes yet. Start recording!","newFolder":"New Folder","folderName":"Folder name","deleteFolder":"Delete Folder","deleteFolderConfirm":"Delete this folder and all its contents?","deleteNote":"Delete Note","deleteNoteConfirm":"This action cannot be undone.","renameFolder":"Rename Folder","newName":"New name","selectFolder":"Select a folder","audioRecordings":"Audio Recordings","originalFiles":"Original Files","originalFileOnDevice":"Kept on this device","originalFileMissing":"No longer on this device","openOriginal":"Open {{name}}","growBrain":"Start recording to grow your brain","resetBrainLayoutTitle":"Reset the layout?","resetBrainLayoutMessage":"Folders and notes you moved go back to their place.","createNote":"New Note","noteTitle":"Note title","titlePlaceholder":"Title","bodyPlaceholder":"Start writing…","itemsCountBoth":"{{folders}} · {{notes}}","itemsCountFolders_one":"{{folders}} folder","itemsCountFolders_other":"{{folders}} folders","itemsCountNotes_one":"{{notes}} note","itemsCountNotes_other":"{{notes}} notes","folderExists":"A folder with this name already exists here."},"briefing":{"headerToday":"Today","regenerate":"Regenerate briefing","loading":"Building your briefing...","empty":"Nothing on your plate today. Enjoy the quiet.","errorRetry":"We couldn't build your briefing. Tap to try again.","lockedTitle":"Morning briefing","lockedSubtitle":"Your daily plan, written by AI. Pro only.","activateTitle":"Morning briefing is off","activateSubtitle":"Turn it on from Settings to get a daily plan and reminder.","activateCta":"Activate from Settings","notificationTitle":"Your morning briefing is ready","notificationBody":"Tap to see what's on your plate today.","proRequired":"Pro required","activatePromptTitle":"You're Pro. Turn on Morning Briefing?","activatePromptBody":"Every morning, a quick AI todo list of your day. We'll ping you at {{time}} so you don't have to remember.","activatePromptEnable":"Enable now","activatePromptLater":"Maybe later","activatePromptTimeLabel":"Briefing time"},"tutorial":{"skip":"Skip","next":"Continue","back":"Back","done":"Got it","dismiss":"Dismiss","of":"of","intro_eyebrow":"Quick capture","intro_title":"Record a note without opening the app.","intro_body":"Put a SecondBrain button on your phone: one tap and you're already recording. Setup takes a minute. Two easy ways, pick your favorite:","intro_method1":"Control Center","intro_method1_sub":"One tap from any screen","intro_method2":"Back Tap","intro_method2_sub":"Double-tap the back of your iPhone","cc_eyebrow":"Method 1 · Control Center","cc_title":"Add the Voice Note button.","cc_step1_a":"Swipe down from the top-right corner of the screen to open ","cc_step1_b":"Control Center","cc_step1_c":".","cc_step2_a":"Press and hold an empty spot, then tap ","cc_step2_b":"Add a Control","cc_step2_c":" at the bottom.","cc_step3_a":"Type ","cc_step3_b":"SecondBrain","cc_step3_c":" in the search bar, then tap ","cc_step3_d":"Voice Note","cc_step3_e":" to add it.","cc_outcome":"That's it: swipe down, tap the button, talk.","sc_eyebrow":"Method 2 · Step 1 of 2","sc_title":"First, create the shortcut.","sc_step1_a":"Open Apple's ","sc_step1_b":"Shortcuts","sc_step1_c":" app (it's already on your iPhone).","sc_step2_a":"Tap ","sc_step2_b":"+","sc_step2_c":" at the top, then search for ","sc_step2_d":"Record Voice Note","sc_step2_e":".","sc_step3_a":"Tap the SecondBrain action once. Done, on to step 2.","bt_eyebrow":"Method 2 · Step 2 of 2","bt_title":"Now put it on Back Tap.","bt_step1_a":"Open ","bt_step1_b":"Settings → Accessibility → Touch","bt_step1_c":".","bt_step2_a":"Scroll to the bottom, tap ","bt_step2_b":"Back Tap","bt_step2_c":", then ","bt_step2_d":"Double Tap","bt_step2_e":".","bt_step3_a":"Under Shortcuts, choose ","bt_step3_b":"Record Voice Note","bt_step3_c":".","bt_outcome":"That's it: double-tap the back of your iPhone and talk."},"connectAi":{"title":"Connect SecondBrain to your favorite AI","body":"And let it remember you. What you tell it today, it still knows tomorrow, in every chat.","worksWith":"Works with Claude, ChatGPT, Gemini and more. Setup takes two minutes.","cta":"Show me how","later":"Not now"},"notifications":{"critical":"🔴 Critical","high":"🟠 High","medium":"🟡 Medium","urgentBody":"Urgent: needs immediate attention","reminder":"Reminder","eventStarting":"Event starting","inMinutes":"In {{minutes}} min","markDone":"✓ Done","postpone10m":"+10 min","postpone1h":"+1 hour","dismiss":"Dismiss","alarmDismiss":"Dismiss","promoTitle":"Try SecondBrain Pro, free for a week","promoBody":"Unlimited notes, morning briefings and higher AI limits. Tap to start your 7 days free."}},"it":{"common":{"cancel":"Annulla","delete":"Elimina","save":"Salva","edit":"Modifica","done":"Fatto","confirm":"Conferma","error":"Errore","loading":"Caricamento...","yes":"Sì","no":"No","ok":"OK","create":"Crea","rename":"Rinomina","close":"Chiudi","reset":"Reimposta","appName":"SecondBrain","deleteConfirmTitle":"Sei sicuro?","deleteConfirmMessage":"Questa azione non può essere annullata.","accept":"Accetta","decline":"Rifiuta","copy":"Copia","copied":"Copiato","webShareCopied":"Copiato negli appunti. Incollalo dove vuoi inviarlo.","share":"Condividi","swipe":"Scorri","retry":"Riprova","offline":{"title":"Nessuna connessione"},"attach":"Allega","openInAnotherApp":"Apri in un'altra app","downloadFile":"Scarica","recenter":"Centra","settings":"Impostazioni","fileTypes":{"pdf":"Documento PDF","image":"Immagine","text":"Documento di testo"},"previewUnavailableHere":"Questo file non si può aprire qui.","previewNoData":"Non c’è niente da mostrare per questo file."},"tabs":{"record":"Registra","notes":"Note","brain":"Brain","calendar":"Calendario"},"chat":{"showInBrain":"Mostra nel Brain","tapToSpeak":"Tocca per parlare o scrivi sotto","typeNote":"Scrivi una nota...","dropToAttach":"Rilascia i file per allegarli","askSecondBrain":"Chiedi al tuo SecondBrain...","askAnything":"Chiedi qualsiasi cosa sulle tue note","chatTooLong":"La chat è troppo lunga. Resetta per continuare.","resetChat":"Resetta Chat","resetChatConfirm":"Cancellare tutti i messaggi?","secondBrain":"SecondBrain","online":"Online","tapToRecord":"tocca per registrare","listening":"ascolto","thinking":"penso","processing1":"Sto pensando...","processing2":"Leggo le tue note...","processing3":"Organizzo i pensieri...","processing4":"Quasi pronto...","processing5":"Collego le idee...","processing6":"Concludo...","liveVoice":"Ascolto il tuo messaggio","liveText":"Leggo il tuo messaggio","liveFiles":"Guardo i file che mi hai mandato","stepsCount_one":"{{count}} passaggio","stepsCount_other":"{{count}} passaggi","stepsShow":"Mostra i passaggi","stepsHide":"Nascondi i passaggi","stepDetailShow":"Mostra i dettagli","stepDetailHide":"Nascondi i dettagli","typeInstead":"Scrivi","history":"Cronologia","useVoice":"Usa la voce","reviewShared":"Rivedi nota condivisa","recording":"Sto registrando","tapToStop":"Tocca per fermare","openNote":"Apri nota","you":"Tu","addNoteOptional":"Aggiungi una nota (facoltativo)","send":"Invia","resend":"Invia di nuovo","voiceMessage":"Messaggio vocale","voiceCopied":"Messaggio vocale copiato","maxLengthReached":"Durata massima raggiunta, invio in corso","messageActions":"Messaggio","micSilentTitle":"Non abbiamo sentito nulla","micSilentMessage":"La registrazione è risultata muta. Controlla che nessun altra app stia usando il microfono e riprova."},"calendar":{"title":"Calendario","noEvents":"Nessun evento per questo giorno","selectDay":"Seleziona un giorno per vedere gli eventi","newEvent":"Nuovo Evento","editEvent":"Modifica Evento","eventTitle":"Titolo evento","description":"Descrizione (opzionale)","startTime":"Ora di inizio","endTime":"Ora di fine","reminderTime":"Orario","type":"Tipo","typeEvent":"Evento","typeReminder":"Promemoria","urgency":"Urgenza","urgencyLow":"Bassa","urgencyMedium":"Media","urgencyHigh":"Alta","urgencyCritical":"Critica","saving":"Salvataggio...","createEvent":"Crea Evento","updateEvent":"Aggiorna Evento","deleteEvent":"Elimina Evento","deleteEventConfirm":"Eliminare questo evento?","deleteThisEvent":"Elimina questo evento","deleteAllOccurrences":"Elimina tutte le ricorrenze","linkedNote":"Nota collegata","completed":"completato","recurring":"Ricorrente","deviceEventManaged":"Questo evento è importato dal calendario del tuo dispositivo. Modificalo o eliminalo nell'app Calendario: SecondBrain lo mantiene sincronizzato automaticamente.","months":{"0":"Gennaio","1":"Febbraio","2":"Marzo","3":"Aprile","4":"Maggio","5":"Giugno","6":"Luglio","7":"Agosto","8":"Settembre","9":"Ottobre","10":"Novembre","11":"Dicembre"},"weekdays":{"0":"Dom","1":"Lun","2":"Mar","3":"Mer","4":"Gio","5":"Ven","6":"Sab"},"viewMonth":"Mese","viewWeek":"Settimana"},"settings":{"title":"Impostazioni","displayName":"Nome visualizzato","language":"Lingua","languages":{"en":"English","it":"Italiano","es":"Español","fr":"Français","de":"Deutsch"},"sectionData":"Dati","sectionLegal":"Legale","sectionAccount":"Account","sectionNotifications":"Notifiche","morningBriefing":"Briefing mattutino","morningBriefingDesc":"Riepilogo AI giornaliero. Solo Pro.","morningBriefingTime":"Orario del briefing","morningBriefingTimeDesc":"Ti scriviamo a questa ora ogni giorno","ringtone":"Suonerie","ringtoneDesc":"Scegli un suono per ogni livello di urgenza, separatamente per eventi e promemoria.","ringtones":{"default":"Predefinito di sistema","alarmed":"Allarmato","beeper":"Cicalino","belligerent":"Belligerante","calm":"Calmo","chord":"Accordo","chord2":"Accordo 2","chord2_rev":"Accordo 2 Inverso","cloud":"Nuvola","enharpment":"Arpa","glass":"Vetro","glisten":"Scintillio","jinja":"Jinja","jinja2":"Jinja 2","polite":"Gentile","reverie":"Fantasia","sharp":"Acuto","taptap":"Tap Tap","whistleronic":"Fischio","whistleronic_down":"Fischio Discendente"},"calendarSync":"Sync con Calendario iPhone","calendarSync_android":"Sync con Calendario Android","calendarSyncDesc":"Copia gli eventi nel Calendario di sistema","calendarSyncEnable":"Attiva sincronizzazione","calendarSyncEnabled":"Sync attivo. I nuovi eventi verranno copiati nel Calendario iPhone.","calendarSyncEnabled_android":"Sync attivo. I nuovi eventi verranno copiati nel Calendario Android.","calendarSyncDisabled":"Sync disattivato.","calendarSyncPermissionDenied":"Permesso calendario negato. Attivalo in Impostazioni > SecondBrain.","calendarSyncBackfill":"Sincronizza ora gli eventi esistenti","calendarSyncBackfillDone":"Eventi esistenti sincronizzati.","calendarSyncRemoveAll":"Rimuovi tutti dall'iPhone","calendarSyncRemoveAll_android":"Rimuovi tutti dal Calendario Android","calendarSyncRemoveAllConfirm":"Elimina tutti gli eventi e i promemoria di SecondBrain dalle app Calendario e Promemoria dell'iPhone. I dati in SecondBrain non vengono toccati.","calendarSyncRemoveAllConfirm_android":"Elimina tutti gli eventi di SecondBrain dall'app Calendario di Android. I dati in SecondBrain non vengono toccati.","calendarSyncRemoveAllDone":"Rimossi dall'iPhone.","calendarSyncRemoveAllDone_android":"Rimossi dal Calendario Android.","calendarImport":"Importa calendario","calendarImportEnable":"Importa il calendario del dispositivo","calendarImportEnabled":"Importazione attiva. I prossimi eventi del calendario del dispositivo appaiono in SecondBrain.","calendarImportDisabled":"Importazione disattivata. Attivala per far vedere a SecondBrain i tuoi prossimi eventi del calendario.","calendarImportNow":"Importa ora i prossimi eventi","calendarImportDone":"Calendario del dispositivo importato.","resetNotes":"Reimposta Tutte le Note","resetNotesDesc":"Elimina tutte le note, cartelle e eventi","resetNotesConfirm":"Questo eliminerà permanentemente tutte le tue note, cartelle e eventi del calendario. Questa azione non può essere annullata.","resetting":"Reimpostazione...","resetDoneTitle":"Fatto","resetDoneMessage":"Tutte le note, cartelle e eventi sono stati eliminati.","resetErrorMessage":"Impossibile reimpostare le note. Riprova.","deleteAccount":"Elimina Account","deleteAccountDesc":"Elimina permanentemente il tuo account e tutti i dati","deleteAccountConfirm":"Questo eliminerà permanentemente il tuo account e tutti i dati. Non può essere annullato.","deleting":"Eliminazione...","deleteErrorMessage":"Impossibile eliminare l'account. Riprova.","signOut":"Esci","signOutConfirm":"Sei sicuro di voler uscire?","disclaimerPrivacy":"Disclaimer e Privacy","disclaimerPrivacyDesc":"Uso dell'IA, elaborazione dati e avvisi legali","privacyPolicy":"Informativa sulla Privacy","privacyPolicyDesc":"Come gestiamo i tuoi dati","termsOfUse":"Termini di Utilizzo","termsOfUseDesc":"Regole e linee guida","version":"Versione","resetEverything":"Reimposta Tutto","sectionSupport":"Supporto","contactSupport":"Contatta il supporto","getAppTitle":"Scarica l'app mobile","getAppDesc":"Note vocali, promemoria e widget sul tuo telefono","sectionConnections":"Connessioni","connectAi":"Collega Claude o ChatGPT","connectAiDesc":"Usa la memoria di SecondBrain dentro il tuo assistente AI","exportNotes":"Esporta tutte le note","exportNotesDesc":"Scarica ogni nota in Markdown, in un file zip","exporting":"Preparo l’esportazione…","exportDoneTitle":"Esportazione pronta","exportDoneBody":"{{count}} note esportate. Scegli dove salvare il file.","exportEmpty":"Non hai ancora note da esportare.","exportRateLimited":"Hai già esportato le note più volte oggi. Riprova domani.","exportFailed":"Non siamo riusciti a preparare l’esportazione. Riprova.","briefingNoNotifTitle":"Briefing attivato","briefingNoNotifBody":"Le notifiche sono disattivate, quindi non possiamo inviarti un promemoria, ma il briefing sarà comunque pronto quando apri l'app. Apri Impostazioni per attivare le notifiche.","openSettings":"Apri Impostazioni"},"notes":{"searchPlaceholder":"Cerca note","searchBrainPlaceholder":"Cerca nel tuo Brain","noResults":"Nessuna nota corrispondente","title":"Note","home":"Home","emptyFolder":"Questa cartella è vuota","noNotes":"Nessuna nota ancora. Inizia a registrare!","newFolder":"Nuova Cartella","folderName":"Nome cartella","deleteFolder":"Elimina Cartella","deleteFolderConfirm":"Eliminare questa cartella e tutto il suo contenuto?","deleteNote":"Elimina Nota","deleteNoteConfirm":"Questa azione non può essere annullata.","renameFolder":"Rinomina Cartella","newName":"Nuovo nome","selectFolder":"Seleziona una cartella","audioRecordings":"Registrazioni Audio","originalFiles":"File Originali","originalFileOnDevice":"Conservato su questo dispositivo","originalFileMissing":"Non è più su questo dispositivo","openOriginal":"Apri {{name}}","growBrain":"Inizia a registrare per far crescere il tuo brain","resetBrainLayoutTitle":"Ripristinare la disposizione?","resetBrainLayoutMessage":"Le cartelle e le note che hai spostato tornano al loro posto.","createNote":"Nuova Nota","noteTitle":"Titolo nota","titlePlaceholder":"Titolo","bodyPlaceholder":"Inizia a scrivere…","itemsCountBoth":"{{folders}} · {{notes}}","itemsCountFolders_one":"{{folders}} cartella","itemsCountFolders_other":"{{folders}} cartelle","itemsCountNotes_one":"{{notes}} nota","itemsCountNotes_other":"{{notes}} note","folderExists":"Qui esiste già una cartella con questo nome."},"briefing":{"headerToday":"Oggi","regenerate":"Rigenera briefing","loading":"Sto preparando il tuo briefing...","empty":"Niente in programma oggi. Goditi la tranquillità.","errorRetry":"Non sono riuscito a creare il briefing. Tocca per riprovare.","lockedTitle":"Briefing mattutino","lockedSubtitle":"Il tuo piano giornaliero, scritto dall'AI. Solo Pro.","activateTitle":"Briefing mattutino disattivato","activateSubtitle":"Attivalo dalle impostazioni per ricevere il piano giornaliero e la notifica.","activateCta":"Attiva dalle impostazioni","notificationTitle":"Il tuo briefing mattutino è pronto","notificationBody":"Tocca per vedere cosa hai in programma oggi.","proRequired":"Richiede Pro","activatePromptTitle":"Sei Pro. Vuoi attivare il briefing mattutino?","activatePromptBody":"Ogni mattina, una rapida lista AI della tua giornata. Ti scriviamo alle {{time}} così non devi ricordartelo.","activatePromptEnable":"Attiva ora","activatePromptLater":"Forse dopo","activatePromptTimeLabel":"Orario briefing"},"tutorial":{"skip":"Salta","next":"Continua","back":"Indietro","done":"Ho capito","dismiss":"Chiudi","of":"di","intro_eyebrow":"Cattura rapida","intro_title":"Registra una nota senza aprire l'app.","intro_body":"Metti un pulsante SecondBrain sul telefono: un tocco e stai già registrando. Bastano un paio di minuti. Due modi semplici, scegli il tuo preferito:","intro_method1":"Centro di Controllo","intro_method1_sub":"Un tocco da qualsiasi schermata","intro_method2":"Tocco posteriore","intro_method2_sub":"Due tocchi sul retro dell'iPhone","cc_eyebrow":"Metodo 1 · Centro di Controllo","cc_title":"Aggiungi il pulsante Nota Vocale.","cc_step1_a":"Scorri giù dall'angolo in alto a destra per aprire il ","cc_step1_b":"Centro di Controllo","cc_step1_c":".","cc_step2_a":"Tieni premuto su un punto vuoto, poi tocca ","cc_step2_b":"Aggiungi un controllo","cc_step2_c":" in basso.","cc_step3_a":"Scrivi ","cc_step3_b":"SecondBrain","cc_step3_c":" nella barra di ricerca, poi tocca ","cc_step3_d":"Nota Vocale","cc_step3_e":" per aggiungerla.","cc_outcome":"Fatto: scorri giù, tocca il pulsante e parla.","sc_eyebrow":"Metodo 2 · Passo 1 di 2","sc_title":"Prima crea il comando rapido.","sc_step1_a":"Apri l'app ","sc_step1_b":"Comandi Rapidi","sc_step1_c":" di Apple (è già sul tuo iPhone).","sc_step2_a":"Tocca ","sc_step2_b":"+","sc_step2_c":" in alto, poi cerca ","sc_step2_d":"Registra nota vocale","sc_step2_e":".","sc_step3_a":"Tocca una volta l'azione SecondBrain. Fatto, passa al passo 2.","bt_eyebrow":"Metodo 2 · Passo 2 di 2","bt_title":"Ora collegalo al Tocco posteriore.","bt_step1_a":"Apri ","bt_step1_b":"Impostazioni → Accessibilità → Tocco","bt_step1_c":".","bt_step2_a":"Scorri fino in fondo, tocca ","bt_step2_b":"Tocco posteriore","bt_step2_c":", poi ","bt_step2_d":"Doppio tocco","bt_step2_e":".","bt_step3_a":"Sotto Comandi Rapidi scegli ","bt_step3_b":"Registra nota vocale","bt_step3_c":".","bt_outcome":"Fatto: due tocchi sul retro dell'iPhone e parla."},"connectAi":{"title":"Collega SecondBrain alla tua AI preferita","body":"E lascia che si ricordi di te: quello che le dici oggi, lo saprà anche domani, in ogni chat.","worksWith":"Funziona con Claude, ChatGPT, Gemini e altri. Bastano due minuti.","cta":"Scopri come fare","later":"Non ora"},"notifications":{"critical":"🔴 Critico","high":"🟠 Alto","medium":"🟡 Medio","urgentBody":"Urgente: richiede attenzione immediata","reminder":"Promemoria","eventStarting":"Evento in partenza","inMinutes":"Tra {{minutes}} min","markDone":"✓ Fatto","postpone10m":"+10 min","postpone1h":"+1 ora","dismiss":"Ignora","alarmDismiss":"Ignora","promoTitle":"Prova SecondBrain Pro, una settimana gratis","promoBody":"Note illimitate, briefing del mattino e più richieste AI. Tocca per iniziare i 7 giorni gratis."}}};

  function lookup(table, path) {
    var cur = table;
    for (var i = 0; i < path.length; i++) {
      if (cur == null) return undefined;
      cur = cur[path[i]];
    }
    return cur;
  }
  function t(key, vars) {
    var ns = 'common', k = key;
    var colon = key.indexOf(':');
    if (colon >= 0) { ns = key.slice(0, colon); k = key.slice(colon + 1); }
    else if (key.indexOf('.') > 0) { ns = key.slice(0, key.indexOf('.')); k = key.slice(key.indexOf('.') + 1); }
    var table = STR[lang][ns] || {};
    var path = k.split('.');
    var val;
    if (vars && typeof vars.count === 'number') {
      var last = path[path.length - 1];
      var plural = vars.count === 1 ? '_one' : '_other';
      val = lookup(table, path.slice(0, -1).concat(last + plural));
    }
    if (val === undefined) val = lookup(table, path);
    if (val === undefined) val = lookup(STR.en[ns] || {}, path);
    if (val === undefined) return key;
    if (vars) val = String(val).replace(/\{\{(\w+)\}\}/g, function (_, v) { return vars[v] != null ? vars[v] : ''; });
    return val;
  }
  function pick(o) { return o[lang] != null ? o[lang] : o.en; }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  // ------------------------------------------------------------ math
  function clamp(x, a, b) { if (a === undefined) a = 0; if (b === undefined) b = 1; return x < a ? a : x > b ? b : x; }
  function lerp(a, b, p) { return a + (b - a) * p; }
  var ease = {
    linear: function (p) { return p; },
    outCubic: function (p) { return 1 - Math.pow(1 - p, 3); },
    outQuart: function (p) { return 1 - Math.pow(1 - p, 4); },
    outQuint: function (p) { return 1 - Math.pow(1 - p, 5); },
    outExpo: function (p) { return p >= 1 ? 1 : 1 - Math.pow(2, -10 * p); },
    inOutCubic: function (p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; },
    inOutSine: function (p) { return -(Math.cos(Math.PI * p) - 1) / 2; },
  };
  function prog(t, t0, dur, fn) { return (fn || ease.outCubic)(clamp((t - t0) / dur)); }
  // Step response of a damped spring, Apple's (response, dampingRatio) form.
  function spring(t, o) {
    o = o || {};
    var response = o.response || 0.45, z = o.damping == null ? 1 : o.damping;
    if (t <= 0) return 0;
    var w0 = 2 * Math.PI / response;
    if (z < 1) {
      var wd = w0 * Math.sqrt(1 - z * z);
      return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t));
    }
    if (z === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
    var s1 = -w0 * (z - Math.sqrt(z * z - 1)), s2 = -w0 * (z + Math.sqrt(z * z - 1));
    return 1 + (s2 * Math.exp(s1 * t) - s1 * Math.exp(s2 * t)) / (s1 - s2);
  }
  function springEasing(o) {
    var dt = 1 / 120, tt = 0, pts = [0], settled = 0;
    while (tt < 4) {
      tt += dt;
      var v = spring(tt, o);
      pts.push(v);
      if (Math.abs(1 - v) < 0.0015) { if (++settled > 6) break; } else settled = 0;
    }
    pts[pts.length - 1] = 1;
    return { easing: 'linear(' + pts.map(function (v) { return +v.toFixed(4); }).join(', ') + ')', duration: Math.round(tt * 1000) };
  }
  // A spring from 0 that lands on exactly 1 at t0 + dur and stays there, so the
  // last frames of a screen are perfectly still (o.dur defaults to 1.6 x response).
  function springIn(t, t0, o) {
    o = o || {};
    var response = o.response || 0.45, dur = o.dur || response * 1.6;
    var u = clamp((t - t0) / dur);
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    var tail = 1 - spring(dur, o);
    return spring(t - t0, o) + tail * u * u * (3 - 2 * u);
  }
  // A clock that runs 1:1 and glides to a stop at tStop (zero velocity there).
  function glide(t, tStop, len) {
    len = len || 1.2;
    var a = tStop - len;
    if (t <= a) return t;
    var u = clamp((t - a) / len);
    return a + len * (u - u * u / 2);
  }

  // ------------------------------------------------------------ randomness
  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var x = a;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  function noise(seed) {
    var r = rng(seed), table = [];
    for (var i = 0; i < 512; i++) table.push(r());
    return function (x) {
      var i0 = Math.floor(x), f = x - i0;
      var a = table[((i0 % 512) + 512) % 512], b = table[(((i0 + 1) % 512) + 512) % 512];
      var s = f * f * (3 - 2 * f);
      return a + (b - a) * s;
    };
  }

  // ------------------------------------------------------------ icons
  var ICONS = {"message-circle":"<path d=\"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719\"/>","network":"<rect x=\"16\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"2\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"9\" y=\"2\" width=\"6\" height=\"6\" rx=\"1\"/><path d=\"M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3\"/><path d=\"M12 12V8\"/>","calendar":"<path d=\"M8 2v3\"/><path d=\"M16 2v3\"/><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18\"/>","calendar-days":"<path d=\"M8 2v3\"/><path d=\"M16 2v3\"/><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18\"/><path d=\"M8 13h.01\"/><path d=\"M12 13h.01\"/><path d=\"M16 13h.01\"/><path d=\"M8 17h.01\"/><path d=\"M12 17h.01\"/><path d=\"M16 17h.01\"/>","folder-open":"<path d=\"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2\"/>","folder":"<path d=\"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z\"/>","sunrise":"<path d=\"M12 2v8\"/><path d=\"m4.93 10.93 1.41 1.41\"/><path d=\"M2 18h2\"/><path d=\"M20 18h2\"/><path d=\"m19.07 10.93-1.41 1.41\"/><path d=\"M22 22H2\"/><path d=\"m8 6 4-4 4 4\"/><path d=\"M16 18a4 4 0 0 0-8 0\"/>","trash":"<path d=\"M10 11v6\"/><path d=\"M14 11v6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\"/><path d=\"M3 6h18\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/>","trash-2":"<path d=\"M10 11v6\"/><path d=\"M14 11v6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\"/><path d=\"M3 6h18\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/>","keyboard":"<path d=\"M10 8h.01\"/><path d=\"M12 12h.01\"/><path d=\"M14 8h.01\"/><path d=\"M16 12h.01\"/><path d=\"M18 8h.01\"/><path d=\"M6 8h.01\"/><path d=\"M7 16h10\"/><path d=\"M8 12h.01\"/><rect width=\"20\" height=\"16\" x=\"2\" y=\"4\" rx=\"2\"/>","paperclip":"<path d=\"m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551\"/>","x":"<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>","search":"<path d=\"m21 21-4.34-4.34\"/><circle cx=\"11\" cy=\"11\" r=\"8\"/>","refresh-cw":"<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>","crosshair":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"22\" x2=\"18\" y1=\"12\" y2=\"12\"/><line x1=\"6\" x2=\"2\" y1=\"12\" y2=\"12\"/><line x1=\"12\" x2=\"12\" y1=\"6\" y2=\"2\"/><line x1=\"12\" x2=\"12\" y1=\"22\" y2=\"18\"/>","chevron-left":"<path d=\"m15 18-6-6 6-6\"/>","chevron-right":"<path d=\"m9 18 6-6-6-6\"/>","chevron-down":"<path d=\"m6 9 6 6 6-6\"/>","chevron-up":"<path d=\"m18 15-6-6-6 6\"/>","bell":"<path d=\"M10.268 21a2 2 0 0 0 3.464 0\"/><path d=\"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326\"/>","clock":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>","plus":"<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>","minus":"<path d=\"M5 12h14\"/>","arrow-left":"<path d=\"m12 19-7-7 7-7\"/><path d=\"M19 12H5\"/>","square":"<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/>","square-check-big":"<path d=\"M21 10.656V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.344\"/><path d=\"m9 11 3 3L22 4\"/>","settings":"<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>","link-2":"<path d=\"M9 17H7A5 5 0 0 1 7 7h2\"/><path d=\"M15 7h2a5 5 0 1 1 0 10h-2\"/><line x1=\"8\" x2=\"16\" y1=\"12\" y2=\"12\"/>","download":"<path d=\"M12 15V3\"/><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><path d=\"m7 10 5 5 5-5\"/>","rotate-ccw":"<path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\"/><path d=\"M3 3v5h5\"/>","shield-check":"<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"m9 12 2 2 4-4\"/>","shield":"<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/>","file-text":"<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M10 9H8\"/><path d=\"M16 13H8\"/><path d=\"M16 17H8\"/>","file":"<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/>","mic":"<path d=\"M12 19v3\"/><path d=\"M19 10v2a7 7 0 0 1-14 0v-2\"/><rect x=\"9\" y=\"2\" width=\"6\" height=\"13\" rx=\"3\"/>","play":"<path d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\"/>","pause":"<rect x=\"14\" y=\"3\" width=\"5\" height=\"18\" rx=\"1\"/><rect x=\"5\" y=\"3\" width=\"5\" height=\"18\" rx=\"1\"/>","check":"<path d=\"M20 6 9 17l-5-5\"/>","user-x":"<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><line x1=\"17\" x2=\"22\" y1=\"8\" y2=\"13\"/><line x1=\"22\" x2=\"17\" y1=\"8\" y2=\"13\"/>","user":"<path d=\"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2\"/><circle cx=\"12\" cy=\"7\" r=\"4\"/>","loader-circle":"<path d=\"M21 12a9 9 0 1 1-6.219-8.56\"/>","house":"<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\"/><path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>","circle-check":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m16 9-5.5 5.5L8 12\"/>","copy":"<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\"/><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\"/>","share-2":"<circle cx=\"18\" cy=\"5\" r=\"3\"/><circle cx=\"6\" cy=\"12\" r=\"3\"/><circle cx=\"18\" cy=\"19\" r=\"3\"/><line x1=\"8.59\" x2=\"15.42\" y1=\"13.51\" y2=\"17.49\"/><line x1=\"15.41\" x2=\"8.59\" y1=\"6.51\" y2=\"10.49\"/>","save":"<path d=\"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z\"/><path d=\"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7\"/><path d=\"M7 3v4a1 1 0 0 0 1 1h7\"/>","lock":"<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\"/><path d=\"M7 11V7a5 5 0 0 1 10 0v4\"/>","sparkles":"<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\"/><path d=\"M20 2v4\"/><path d=\"M22 4h-4\"/><circle cx=\"4\" cy=\"20\" r=\"2\"/>","globe":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\"/><path d=\"M2 12h20\"/>","mail":"<path d=\"m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7\"/><rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/>","repeat":"<path d=\"m17 2 4 4-4 4\"/><path d=\"M3 11v-1a4 4 0 0 1 4-4h14\"/><path d=\"m7 22-4-4 4-4\"/><path d=\"M21 13v1a4 4 0 0 1-4 4H3\"/>","send":"<path d=\"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z\"/><path d=\"m21.854 2.147-10.94 10.939\"/>","arrow-up":"<path d=\"m5 12 7-7 7 7\"/><path d=\"M12 19V5\"/>","image":"<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"/><circle cx=\"9\" cy=\"9\" r=\"2\"/><path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\"/>","users":"<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><path d=\"M16 3.128a4 4 0 0 1 0 7.744\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/>","music":"<path d=\"M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19\"/><circle cx=\"18\" cy=\"16\" r=\"3\"/><circle cx=\"6\" cy=\"19\" r=\"3\"/>","smartphone":"<rect x=\"6\" y=\"2\" width=\"12\" height=\"20\" rx=\"2\" ry=\"2\"/><path d=\"M12 18h.01\"/>","list":"<path d=\"M3 5h.01\"/><path d=\"M3 12h.01\"/><path d=\"M3 19h.01\"/><path d=\"M8 5h13\"/><path d=\"M8 12h13\"/><path d=\"M8 19h13\"/>","zap":"<path d=\"M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z\"/>","star":"<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z\"/>","info":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 16v-4\"/><path d=\"M12 8h.01\"/>","external-link":"<path d=\"M15 3h6v6\"/><path d=\"M10 14 21 3\"/><path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\"/>","ellipsis":"<circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"19\" cy=\"12\" r=\"1\"/><circle cx=\"5\" cy=\"12\" r=\"1\"/>","pencil":"<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/><path d=\"m15 5 4 4\"/>","square-pen":"<path d=\"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7\"/><path d=\"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z\"/>","inbox":"<polyline points=\"22 12 16 12 14 15 10 15 8 12 2 12\"/><path d=\"M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\"/>","layout-grid":"<rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\"/>","sf-message":"<path d=\"M8.6 17.85C9.7 18.1 11 18.25 12.4 18.25C17.4 18.25 21.4 15 21.4 11C21.4 7 17.4 3.8 12.4 3.8C7.4 3.8 3.4 7 3.4 11C3.4 13.3 4.7 15.3 6.7 16.6C6.5 17.7 5.7 18.9 4.6 19.7C6.4 19.8 7.7 19 8.6 17.85Z\"/>","sf-calendar":"<rect x=\"3.2\" y=\"3.8\" width=\"17.6\" height=\"16.6\" rx=\"3.4\"/><path d=\"M3.2 7.2a3.4 3.4 0 0 1 3.4-3.4h10.8a3.4 3.4 0 0 1 3.4 3.4v1.6H3.2z\" fill=\"currentColor\" stroke=\"none\"/><g fill=\"currentColor\" stroke=\"none\"><circle cx=\"10.3\" cy=\"11.9\" r=\"0.95\"/><circle cx=\"13.7\" cy=\"11.9\" r=\"0.95\"/><circle cx=\"17.1\" cy=\"11.9\" r=\"0.95\"/><circle cx=\"6.9\" cy=\"14.8\" r=\"0.95\"/><circle cx=\"10.3\" cy=\"14.8\" r=\"0.95\"/><circle cx=\"13.7\" cy=\"14.8\" r=\"0.95\"/><circle cx=\"17.1\" cy=\"14.8\" r=\"0.95\"/><circle cx=\"6.9\" cy=\"17.7\" r=\"0.95\"/><circle cx=\"10.3\" cy=\"17.7\" r=\"0.95\"/><circle cx=\"13.7\" cy=\"17.7\" r=\"0.95\"/></g>","sf-folder":"<path d=\"M3 17.8V6.2c0-1.1.9-2 2-2h4.1c.5 0 1 .2 1.4.6L12 6.3h7c1.1 0 2 .9 2 2v9.5c0 1.1-.9 2-2 2H5c-1.1 0-2-.9-2-2z\"/><path d=\"M3 9.3h18\"/>","sf-brain-head":"<path d=\"M17.4 21.4v-3.9c1.9-1.5 3.1-3.7 3.1-6.3 0-4.8-3.7-8.4-8.6-8.4-4.4 0-7.7 3-8 7.1L2.6 12.8c-.3.4-.1.9.4 1l1.2.3v1.9c0 1.3 1 2.2 2.3 2.2h1.8v3.2\"/><path d=\"M10.3 11.6c-1-.3-1.5-1.4-1-2.3.3-.6.9-1 1.6-.9.1-1.1 1.1-1.9 2.2-1.8.6-.8 1.8-1 2.6-.4 1-.2 2 .6 2 1.7.9.4 1.3 1.5.9 2.4.5.8.1 1.9-.8 2.2-.3 1-1.4 1.5-2.3 1.1-.7.7-1.9.7-2.6 0-1 .2-1.9-.5-1.9-1.5\" stroke-width=\"1.15\"/><path d=\"M12.3 8.6c.5.4.6 1.1.2 1.6M14.8 9.3c-.6.2-.8.9-.5 1.4M12.2 12.1c.2-.6.9-.9 1.5-.6M15.9 11.7c0-.5-.4-1-.9-1\" stroke-width=\"1.05\"/>","sf-sun-horizon":"<path d=\"M2.6 16.6h18.8\"/><path d=\"M8.1 16.6a3.9 3.9 0 0 1 7.8 0\"/><path d=\"M12 7.4v2.2M6.6 10l1.3 1.3M17.4 10l-1.3 1.3M3.4 13.6h2.1M18.5 13.6h2.1\"/>","sf-trash":"<path d=\"M4 6.6h16\"/><path d=\"M9.1 6.4V5.1c0-.9.6-1.5 1.5-1.5h2.8c.9 0 1.5.6 1.5 1.5v1.3\"/><path d=\"M5.9 6.8l1 12.8c.1 1 .9 1.8 1.9 1.8h6.4c1 0 1.8-.8 1.9-1.8l1-12.8\"/><path d=\"M9.7 10v8.3M12 10v8.3M14.3 10v8.3\"/>","sf-xmark":"<path d=\"M4.2 4.2l15.6 15.6M19.8 4.2L4.2 19.8\"/>"};
  function icon(name, o) {
    o = o || {};
    var size = o.size || 24, stroke = o.stroke == null ? 2 : o.stroke;
    var inner = ICONS[name];
    if (!inner) { console.error('KIT.icon: unknown icon ' + name); inner = ''; }
    return '<svg class="ic ' + (o.cls || '') + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="' + (o.fill || 'none') +
      '" stroke="' + (o.color || 'currentColor') + '" stroke-width="' + stroke + '" stroke-linecap="round" stroke-linejoin="round"' +
      (o.style ? ' style="' + o.style + '"' : '') + '>' + inner + '</svg>';
  }

  // ------------------------------------------------------------ logo marks
  // The app logo (assets/images/brain-icon-dark.png), traced to its 22 nodes and 41 links.
  var LOGO_N = [[372.2,254.3],[394.8,434.6],[187.7,155.2],[193.4,289.3],[244.7,39.3],[673.6,395],[702.3,270.4],[588.7,258.3],[528.3,159.8],[250.3,449.2],[487.9,326.8],[68.4,128.6],[26.9,258.5],[108.9,380.3],[494.4,506.2],[574.2,439.5],[655,164.6],[325.5,100.4],[401.3,25.7],[302.8,365.5],[524.4,64.7],[451.8,599.2]];
  var LOGO_E = [[0,2],[0,3],[0,8],[0,10],[0,17],[0,19],[1,9],[1,10],[1,14],[1,15],[1,19],[1,21],[2,3],[2,4],[2,11],[3,9],[3,12],[3,13],[4,11],[4,17],[4,18],[5,6],[5,7],[5,15],[6,7],[6,16],[7,8],[7,10],[7,16],[8,17],[8,20],[9,13],[9,19],[10,15],[11,12],[12,13],[14,15],[14,21],[16,20],[17,18],[18,20]];
  function brainLogo(size, color) {
    color = color || '#1e1e1e';
    var w = size, h = size * 626 / 729, s = '';
    for (var i = 0; i < LOGO_E.length; i++) {
      var a = LOGO_N[LOGO_E[i][0]], b = LOGO_N[LOGO_E[i][1]];
      s += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '"/>';
    }
    var c = '';
    for (var j = 0; j < LOGO_N.length; j++) c += '<circle cx="' + LOGO_N[j][0] + '" cy="' + LOGO_N[j][1] + '" r="26"/>';
    return '<svg class="brain-logo" width="' + w + '" height="' + h.toFixed(2) + '" viewBox="0 0 729 626"><g stroke="' + color + '" stroke-width="14" stroke-linecap="round">' + s + '</g><g fill="' + color + '">' + c + '</g></svg>';
  }
  // BrainLoader's static mark (components/common/BrainLoader.tsx), a 60-unit box.
  var MARK_N = [[27,28,3.4],[34,31,3],[20,23,1.9],[22,36,2],[30,19,1.8],[31,41,1.9],[41,22,2],[40,38,1.8],[14,30,1.6],[46,30,1.7],[25,14,1.5],[37,15,1.6],[26,45,1.6],[36,46,1.5]];
  var MARK_E = [[0,1],[0,2],[0,3],[0,4],[0,8],[0,10],[1,5],[1,6],[1,7],[1,9],[1,11],[2,4],[3,12],[4,6],[5,7],[5,13],[6,9],[7,9],[8,2],[11,6]];
  function brainMark(size, color) {
    color = color || '#707070';
    var scale = size / 60, sw = Math.max(0.6, scale * 0.5) / scale, s = '', c = '';
    for (var i = 0; i < MARK_E.length; i++) {
      var a = MARK_N[MARK_E[i][0]], b = MARK_N[MARK_E[i][1]];
      s += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '"/>';
    }
    for (var j = 0; j < MARK_N.length; j++) c += '<circle cx="' + MARK_N[j][0] + '" cy="' + MARK_N[j][1] + '" r="' + MARK_N[j][2] + '"/>';
    return '<svg class="brain-mark" width="' + size + '" height="' + size + '" viewBox="0 0 60 60"><g stroke="' + color + '" stroke-width="' + sw.toFixed(2) + '" stroke-linecap="round" opacity="0.45">' + s + '</g><g fill="' + color + '">' + c + '</g></svg>';
  }

  // ------------------------------------------------------------ status bar
  function statusBar() {
    var bars = '';
    var hs = [4.3, 6.2, 8.1, 10.2];
    for (var i = 0; i < 4; i++) bars += '<rect x="' + (i * 4.2).toFixed(1) + '" y="' + (10.2 - hs[i]).toFixed(1) + '" width="3.1" height="' + hs[i] + '" rx="0.8"/>';
    // Wi-Fi: three annular sectors round the bottom point.
    function sector(r0, r1, half) {
      var cx = 6, cy = 8.9, a0 = -Math.PI / 2 - half, a1 = -Math.PI / 2 + half;
      function p(r, a) { return (cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy + r * Math.sin(a)).toFixed(2); }
      if (r0 <= 0) return 'M' + cx + ' ' + cy + 'L' + p(r1, a0) + 'A' + r1 + ' ' + r1 + ' 0 0 1 ' + p(r1, a1) + 'Z';
      return 'M' + p(r0, a0) + 'L' + p(r1, a0) + 'A' + r1 + ' ' + r1 + ' 0 0 1 ' + p(r1, a1) + 'L' + p(r0, a1) + 'A' + r0 + ' ' + r0 + ' 0 0 0 ' + p(r0, a0) + 'Z';
    }
    var wifi = '<path d="' + sector(0, 2.9, 0.72) + '"/><path d="' + sector(4.05, 5.85, 0.72) + '"/><path d="' + sector(7.0, 8.7, 0.72) + '"/>';
    return '<div class="sb">' +
      '<div class="sb-time">9:41</div>' +
      '<svg class="sb-signal" width="16" height="10.2" viewBox="0 0 16 10.2" fill="#000">' + bars + '</svg>' +
      '<svg class="sb-wifi" width="12" height="9" viewBox="0 0 12 9" fill="#000" style="overflow:hidden">' + wifi + '</svg>' +
      '<svg class="sb-battery" width="21" height="10.4" viewBox="0 0 21 10.4">' +
        '<rect x="0.5" y="0.5" width="18" height="9.4" rx="2.7" fill="none" stroke="#000" stroke-opacity="0.36"/>' +
        '<rect x="2" y="2" width="15" height="6.4" rx="1.4" fill="#000"/>' +
        '<path d="M19.7 3.4v3.6c.7-.2 1.2-1 1.2-1.8s-.5-1.6-1.2-1.8z" fill="#000" fill-opacity="0.4"/>' +
      '</svg>' +
    '</div>';
  }

  // ------------------------------------------------------------ chrome
  // FloatingTabBar TABS: SF Symbols on iOS, the Lucide fallbacks elsewhere.
  // ChromeIcon weights: active 'semibold', inactive 'regular' (Lucide 2.4 / 1.9).
  var TABS = [
    { key: 'record', label: 'tabs:record', icon: 'sf-message', lucide: 'message-circle' },
    { key: 'brain', label: 'tabs:brain', icon: 'sf-brain-head', lucide: 'network' },
    { key: 'calendar', label: 'tabs:calendar', icon: 'sf-calendar', lucide: 'calendar' },
    { key: 'notes', label: 'tabs:notes', icon: 'sf-folder', lucide: 'folder-open' },
  ];
  // o.set: 'sf' (default) or 'lucide'; o.cls / o.style go on the <nav>.
  function tabBar(active, o) {
    o = o || {};
    var lu = o.set === 'lucide';
    var idx = 0, items = '';
    for (var i = 0; i < TABS.length; i++) {
      var on = TABS[i].key === active;
      if (on) idx = i;
      items += '<div class="tab' + (on ? ' on' : '') + '" data-tab="' + TABS[i].key + '">' +
        (lu ? icon(TABS[i].lucide, { size: 22, stroke: on ? 2.4 : 1.9 }) : icon(TABS[i].icon, { size: 22, stroke: on ? 2 : 1.55 })) +
        '<div class="tab-label">' + esc(t(TABS[i].label)) + '</div></div>';
    }
    return '<nav class="tabbar ' + (o.cls || '') + '"' + (o.style ? ' style="' + o.style + '"' : '') + '>' +
      '<div class="tabbar-pill" style="transform: translateX(' + (idx * 100) + '%)"></div>' +
      '<div class="tabbar-row">' + items + '</div></nav>';
  }
  // Header circles (DrawerMenuButton, the chat's trash). Options:
  //   set 'sf' | 'lucide', variant 'glass' (default) | 'plain' | 'flat' (no shadow),
  //   size 44, top 65, left/right 16, dim (disabled: icon at 0.4), cls, style.
  function headerCircle(kind, o) {
    o = o || {};
    var size = o.size || 44, top = o.top == null ? 65 : o.top, side = o.side == null ? 16 : o.side;
    var lu = o.set === 'lucide', ic;
    if (kind === 'drawer') ic = lu ? icon('sunrise', { size: Math.round(size * 0.42), stroke: 1.9 }) : icon('sf-sun-horizon', { size: Math.round(size * 0.43), stroke: 1.6 });
    else ic = lu ? icon('trash-2', { size: Math.round(size * 0.43), stroke: 1.9 }) : icon('sf-trash', { size: Math.round(size * 0.45), stroke: 1.5 });
    var variant = o.variant || (o.plain ? 'plain' : 'glass');
    return '<div class="glass-btn ' + kind + '-btn' + (variant !== 'glass' ? ' ' + variant : '') + ' ' + (o.cls || '') + '" style="' +
      (kind === 'drawer' ? 'left:' : 'right:') + side + 'px;top:' + top + 'px;width:' + size + 'px;height:' + size + 'px;' +
      (kind === 'trash' ? 'color:#646464;' : '') + (o.style || '') + '">' +
      (o.dim ? '<div class="dim">' + ic + '</div>' : ic) + '</div>';
  }
  function drawerButton(o) { return headerCircle('drawer', o); }
  function trashButton(o) { return headerCircle('trash', o); }
  // The chat's bottom corner buttons (AssistantScreen): keyboard left, paperclip right,
  // 46 px, 18 px from the sides, bottom 98 (o.bottom), Lucide 20 in #646464.
  function cornerButtons(o) {
    o = o || {};
    var b = o.bottom == null ? 98 : o.bottom;
    return '<div class="corner-btn kbd-btn ' + (o.cls || '') + '" style="left:18px;bottom:' + b + 'px">' + icon('keyboard', { size: 20, stroke: 2 }) + '</div>' +
      '<div class="corner-btn clip-btn ' + (o.cls || '') + '" style="right:18px;bottom:' + b + 'px">' + icon('paperclip', { size: 20, stroke: 2 }) + '</div>';
  }

  // ------------------------------------------------------------ the orb
  // lib/orbMotion: blobOffset + traceBlob, sampled finer for a smooth outline.
  function blobOffset(a, tt, ph) {
    return Math.sin(a * 3 + tt * 1.1 + ph) * 0.5 + Math.sin(a * 5 - tt * 0.8 + ph * 1.3) * 0.3 + Math.sin(a * 2 + tt * 0.5 + ph * 0.7) * 0.4;
  }
  function blobPath(cx, cy, r, wob, clock, ph, n) {
    ph = ph || 0; n = n || 180;
    var d = '';
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      var rr = r * (1 + wob * blobOffset(a, clock, ph));
      d += (i ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(2) + ' ' + (cy + Math.sin(a) * rr).toFixed(2);
    }
    return d + 'Z';
  }
  function orbWobble(intensity) { return 0.05 + intensity * 0.16; }
  var orbSeq = 0;
  var GLASS_STOPS = [[0.15, 250], [0.19, 246], [0.24, 235], [0.32, 225], [0.4, 218], [0.465, 214], [0.62, 214], [0.66, 216.5], [0.7, 220], [0.73, 222.5], [0.76, 226], [0.79, 231], [0.83, 238]];
  function orb(o) {
    o = o || {};
    var size = o.size || 236, scale = size / 236, id = 'orb' + (++orbSeq);
    var el = document.createElement('div');
    el.className = 'orb ' + (o.cls || '');
    el.style.width = size + 'px';
    el.style.height = size + 'px';
    // Glass face (VoiceBlobOrb glass): a vertical gradient in the orb's box, light at
    // the top, flat grey through the middle, light again at the bottom, plus a soft
    // white rim inside the outline. Stops measured on shot-recording.png.
    var stops = o.glassStops || GLASS_STOPS;
    var glass = o.glass ? (
      '<defs>' +
        '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="' + size + '" gradientUnits="userSpaceOnUse">' +
          stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="rgb(' + s[1] + ',' + s[1] + ',' + s[1] + ')"/>'; }).join('') +
        '</linearGradient>' +
        '<filter id="' + id + 'b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="' + (2.4 * scale).toFixed(2) + '"/></filter>' +
        '<clipPath id="' + id + 'c"><path class="orb-clip"/></clipPath>' +
      '</defs>' +
      '<g clip-path="url(#' + id + 'c)">' +
        '<path class="orb-fill" fill="url(#' + id + 'g)"/>' +
        '<path class="orb-rim" fill="none" stroke="#ffffff" stroke-opacity="' + (o.rimOpacity == null ? 0.5 : o.rimOpacity) + '" stroke-width="' + (6 * scale).toFixed(2) + '" filter="url(#' + id + 'b)"/>' +
      '</g>') : '';
    el.innerHTML = '<svg class="orb-canvas" viewBox="0 0 ' + size + ' ' + size + '">' + glass +
      '<path class="orb-line" fill="none" stroke="' + (o.color || '#0a0a0a') + '" stroke-width="' + (1.8 * scale).toFixed(2) + '" stroke-linejoin="round" stroke-linecap="round"/></svg>' +
      '<div class="orb-logo">' + brainLogo(38 * scale) + '</div>' +
      (o.sub ? '<div class="orb-sub" style="bottom:' + (6 * scale).toFixed(2) + 'px;font-size:' + (9 * scale).toFixed(2) + 'px;line-height:' + (12 * scale).toFixed(1) + 'px">' + esc(o.sub) + '</div>' : '');
    var line = el.querySelector('.orb-line');
    var fill = el.querySelector('.orb-fill'), rim = el.querySelector('.orb-rim'), clip = el.querySelector('.orb-clip');
    function set(clock, wob, r) {
      var d = blobPath(size / 2, size / 2, size * 0.3 * (r || 1), wob, clock, 0, o.points || 180);
      line.setAttribute('d', d);
      if (fill) { fill.setAttribute('d', d); rim.setAttribute('d', d); clip.setAttribute('d', d); }
      return d;
    }
    set(0, orbWobble(0));
    return { el: el, svg: el.querySelector('svg.orb-canvas'), line: line, set: set, size: size };
  }

  // ------------------------------------------------------------ chat chrome
  var FAKE_BARS = [0.4, 0.7, 0.5, 0.9, 0.6, 0.8, 0.45, 0.7, 0.55, 0.85, 0.6, 0.7, 0.5, 0.8, 0.55];
  var chat = {
    label: function () { return '<div class="msg-label">' + esc(t('chat:you')) + '</div>'; },
    user: function (text) { return '<div class="msg-user">' + chat.label() + '<div class="msg-text">' + esc(text) + '</div></div>'; },
    voice: function (seconds, o) {
      o = o || {};
      var s = Math.floor(seconds), bars = '';
      for (var i = 0; i < FAKE_BARS.length; i++) bars += '<i style="height:' + (4 + FAKE_BARS[i] * 16) + 'px"></i>';
      return '<div class="msg-user">' + chat.label() + '<div class="audio-bubble">' +
        '<div class="audio-ring">' + icon(o.play ? 'play' : 'mic', { size: 14, stroke: 2.5 }) + '</div>' +
        '<div class="audio-bars">' + bars + '</div>' +
        '<div class="audio-time">' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '</div></div></div>';
    },
    step: function (text, o) {
      o = o || {};
      return '<div class="step"><span class="step-mark">' + brainMark(18) + '</span><span class="step-text">' + esc(text) + '</span>' +
        (o.chevron ? '<span class="step-chev">' + icon('chevron-down', { size: 16, stroke: 2, color: '#8a8a8a' }) + '</span>' : '') + '</div>';
    },
    steps: function (list) { return '<div class="steps">' + list.map(function (s) { return chat.step(s.text, s); }).join('') + '</div>'; },
    noteCard: function (o) {
      return '<div class="note-card"><div class="nc-icon">' + icon('file-text', { size: 19, stroke: 2 }) + '</div>' +
        '<div class="nc-body"><div class="nc-title">' + esc(o.title) + '</div>' + (o.preview ? '<div class="nc-preview">' + esc(o.preview) + '</div>' : '') + '</div>' +
        '<div class="nc-brain">' + icon('network', { size: 17, stroke: 2 }) + '</div></div>';
    },
  };

  // ------------------------------------------------------------ text streaming
  // Wraps every word of el's text in a span; show(n) reveals the first n words.
  function stream(el) {
    var words = [];
    (function walk(node) {
      var kids = Array.prototype.slice.call(node.childNodes);
      for (var i = 0; i < kids.length; i++) {
        var k = kids[i];
        if (k.nodeType === 3) {
          var parts = k.nodeValue.split(/(\s+)/), frag = document.createDocumentFragment();
          for (var j = 0; j < parts.length; j++) {
            if (!parts[j]) continue;
            if (/^\s+$/.test(parts[j])) { frag.appendChild(document.createTextNode(parts[j])); continue; }
            var sp = document.createElement('span');
            sp.className = 'w';
            sp.textContent = parts[j];
            frag.appendChild(sp);
            words.push(sp);
          }
          node.replaceChild(frag, k);
        } else if (k.nodeType === 1) walk(k);
      }
    })(el);
    // List markers (li::before) appear with their item's first word (via --mk).
    var marks = Array.prototype.slice.call(el.querySelectorAll('li')).map(function (li) {
      var first = li.querySelector('.w');
      return { li: li, at: first ? words.indexOf(first) : 0 };
    });
    function show(n) {
      for (var i = 0; i < words.length; i++) {
        var v = clamp(n - i);
        words[i].style.opacity = v >= 1 ? '' : v.toFixed(3);
      }
      for (var m = 0; m < marks.length; m++) {
        var mv = clamp(n - marks[m].at);
        marks[m].li.style.setProperty('--mk', mv.toFixed(3));
      }
    }
    return { words: words, count: words.length, show: show };
  }

  // ------------------------------------------------------------ small widgets
  function touch(x, y, at, o) {
    o = o || {};
    var d = document.createElement('div');
    d.className = 'touch';
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    (o.parent || document.querySelector('.screen') || document.body).appendChild(d);
    d.animate([
      { opacity: 0, transform: 'scale(0.55)', offset: 0 },
      { opacity: 1, transform: 'scale(0.82)', offset: 0.18 },
      { opacity: 0.85, transform: 'scale(0.9)', offset: 0.42 },
      { opacity: 0, transform: 'scale(1.5)', offset: 1 },
    ], { duration: o.duration || 760, delay: at * 1000, fill: 'both', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    return d;
  }
  function setSwitch(el, p) {
    var on = el.querySelector('.sw-on'), knob = el.querySelector('.sw-knob');
    on.style.opacity = clamp(p).toFixed(3);
    knob.style.transform = 'translateX(' + ((el.classList.contains('s26') ? 22 : 20) * p).toFixed(2) + 'px)';
  }
  function switchHTML(cls) { return '<div class="switch ' + (cls || '') + '"><div class="sw-on"></div><div class="sw-knob"></div></div>'; }
  function cardBox(r, scale) {
    var w = r.width * scale, h = r.height * scale;
    return { x: +(r.left + r.width / 2 - w / 2).toFixed(1), y: +(r.top + r.height / 2 - h / 2).toFixed(1), w: +w.toFixed(1), h: +h.toFixed(1) };
  }

  // ------------------------------------------------------------ pop-out cards
  // popCard(el, {scale=1.2, at, radius=14, background='#fff', border}) measures el at its
  // final state (call it once the page is built; after run() when seek() moves el), stores window.CARD = {x, y, w, h, at} in screen space (the card
  // is el scaled about its centre, sizes rounded to whole device pixels) and, with ?card=1,
  // moves el into a bare rounded card at the page origin and hides the rest of the screen
  // (kit/cards.mjs screenshots it on a transparent page). Returns the rect.
  function popCard(el, o) {
    o = o || {};
    var scale = o.scale || 1.2;
    // Measure the final state: run every animation to its end first (run() seeks them again).
    var anims = document.getAnimations();
    for (var i = 0; i < anims.length; i++) { anims[i].pause(); anims[i].currentTime = 1e7; }
    // JS-driven state too, when run() came first: measure at the last second.
    if (typeof window.seek === 'function' && window.SCREEN) window.seek(window.SCREEN.duration);
    var r = el.getBoundingClientRect();
    var w = Math.round(r.width * scale * 2) / 2, h = Math.round(r.height * scale * 2) / 2;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var box = { x: +(cx - w / 2).toFixed(2), y: +(cy - h / 2).toFixed(2), w: w, h: h, at: o.at };
    window.CARD = box;
    if (!card) return box;
    var wrap = document.createElement('div');
    wrap.className = 'popcard';
    wrap.style.cssText = 'position:absolute;left:0;top:0;width:' + w + 'px;height:' + h + 'px;border-radius:' + (o.radius == null ? 14 : o.radius) + 'px;' +
      'background:' + (o.background || '#fff') + ';overflow:hidden;' + (o.border ? 'box-shadow:inset 0 0 0 ' + o.border + ';' : '');
    var inner = document.createElement('div');
    inner.style.cssText = 'position:absolute;left:' + ((w - r.width * scale) / 2) + 'px;top:' + ((h - r.height * scale) / 2) + 'px;width:' + r.width + 'px;height:' + r.height + 'px;transform:scale(' + scale + ');transform-origin:0 0;';
    function pin() {
      el.style.position = 'absolute';
      el.style.left = '0px';
      el.style.top = '0px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.margin = '0';
      el.style.width = r.width + 'px';
      el.style.height = r.height + 'px';
    }
    pin();
    inner.appendChild(el);
    wrap.appendChild(inner);
    document.body.appendChild(wrap);
    var scr = document.querySelector('.screen');
    if (scr) scr.style.display = 'none';
    // Moving el restarted its CSS animations: hold everything at the end again.
    var again = document.getAnimations();
    for (var j = 0; j < again.length; j++) { again[j].pause(); again[j].currentTime = 1e7; }
    if (typeof window.seek === 'function' && window.SCREEN) window.seek(window.SCREEN.duration);
    pin();
    return box;
  }

  // ------------------------------------------------------------ timeline
  function run(o) {
    var duration = o.duration || 6;
    var seekFn = o.seek || function () {};
    window.SCREEN = { duration: duration };
    window.seek = function (tt) { seekFn(tt); };
    function apply(tt) {
      var anims = document.getAnimations();
      for (var i = 0; i < anims.length; i++) { anims[i].pause(); anims[i].currentTime = tt * 1000; }
      seekFn(tt);
    }
    KIT.apply = apply;
    var fixed = params.get('t');
    if (rec || card || fixed != null) {
      apply(fixed != null ? Math.min(+fixed, duration) : card ? duration : 0);
      return;
    }
    var hold = o.loopHold == null ? 1.6 : o.loopHold, t0 = null;
    function frame(now) {
      if (t0 === null) t0 = now;
      var tt = ((now - t0) / 1000) % (duration + hold);
      apply(Math.min(tt, duration));
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  var KIT = window.KIT = {
    lang: lang, rec: rec, card: card,
    param: function (n) { return params.get(n); },
    t: t, pick: pick, esc: esc,
    clamp: clamp, lerp: lerp, ease: ease, prog: prog, spring: spring, springIn: springIn, springEasing: springEasing, glide: glide,
    rng: rng, noise: noise,
    icon: icon, ICONS: ICONS,
    brainLogo: brainLogo, brainMark: brainMark,
    statusBar: statusBar, tabBar: tabBar, drawerButton: drawerButton, trashButton: trashButton, cornerButtons: cornerButtons,
    blobOffset: blobOffset, blobPath: blobPath, orbWobble: orbWobble, orb: orb,
    chat: chat, stream: stream, touch: touch, setSwitch: setSwitch, switchHTML: switchHTML, cardBox: cardBox, popCard: popCard,
    run: run,
  };
})();
