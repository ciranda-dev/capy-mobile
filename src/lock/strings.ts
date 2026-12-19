// Strings the lock shows (src/lock, src/ui/Pin.tsx) that the desktop's dictionaries (src/i18n/*.js)
// don't have, keyed by the English text: the phone's own forms of the desktop's lock
// (Face ID and the fingerprint where the desktop says Touch ID, "this phone" where it says "this
// computer"). i18n.ts merges it with every area's file, under the desktop's. The words follow the
// desktop's own translations of the same lines (Touch ID para abrir, Bloquear o Capy, رمز PIN…).
export default {
  'pt-BR': {
    'The PIN can’t be checked on this phone. “Forgot your PIN?” gets you back in.':
      'O PIN não pode ser conferido neste celular. “Esqueceu o PIN?” deixa você entrar de novo.',
    'The old PIN is gone and Capy is open. Six digits lock Capy on this phone again; Skip leaves it unlocked (Settings → Privacy & security sets one later).':
      'O PIN antigo foi removido e o Capy está aberto. Seis dígitos voltam a bloquear o Capy neste celular; Pular deixa desbloqueado (Ajustes → Privacidade e segurança define um depois).',
    'Set PIN': 'Definir PIN',
    'Six digits, kept only on this phone. It locks Capy here; it isn’t the same as your recovery words.':
      'Seis dígitos, guardados só neste celular. Ele bloqueia o Capy aqui; não é o mesmo que suas palavras de recuperação.',
    'Only another of your devices can answer, and only from Capy 1.0.12 or later. Nothing else about this phone is sent.':
      'Só outro dispositivo seu pode responder, e só a partir do Capy 1.0.12. Nada mais sobre este celular é enviado.',
    'The PIN only locks Capy on this phone; what Capy keeps here is protected by your phone’s own lock. To reset it, prove it’s you:':
      'O PIN só bloqueia o Capy neste celular; o que o Capy guarda aqui é protegido pelo bloqueio do próprio celular. Para redefini-lo, prove que é você:',
    'Ask again': 'Pedir de novo',
    'Face ID': 'Face ID',
    'Face ID to open': 'Face ID para abrir',
    'Face ID is asking…': 'O Face ID está pedindo…',
    'Face ID didn’t open Capy': 'O Face ID não abriu o Capy',
    'Try Face ID again': 'Tentar o Face ID de novo',
    'Use Face ID': 'Usar o Face ID',
    Fingerprint: 'Digital',
    'Fingerprint to open': 'Digital para abrir',
    'Touch the sensor': 'Toque no sensor',
    'Fingerprint didn’t open Capy': 'A digital não abriu o Capy',
    'Try fingerprint again': 'Tentar a digital de novo',
    'Use fingerprint': 'Usar a digital',
    'Face ID to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Face ID para adicionar um dispositivo. Adicionar um vale tanto quanto mostrar suas 24 palavras, então o bloqueio pede antes.',
    'Touch ID to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Touch ID para adicionar um dispositivo. Adicionar um vale tanto quanto mostrar suas 24 palavras, então o bloqueio pede antes.',
    'Your fingerprint to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Sua digital para adicionar um dispositivo. Adicionar um vale tanto quanto mostrar suas 24 palavras, então o bloqueio pede antes.',
    'Enter your PIN to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Digite seu PIN para adicionar um dispositivo. Adicionar um vale tanto quanto mostrar suas 24 palavras, então o bloqueio pede antes.',
    'Face ID to see the words': 'Face ID para ver as palavras',
    'Your fingerprint to see the words': 'Sua digital para ver as palavras',
    'Face ID to accept': 'Face ID para aceitar',
    'Touch ID to accept': 'Touch ID para aceitar',
    'Your fingerprint to accept': 'Sua digital para aceitar',
    'Enter your PIN to accept': 'Digite seu PIN para aceitar',
    'PIN, {n} of 6 digits': 'PIN, {n} de 6 dígitos',
    'add a device': 'adicionar um dispositivo',
    'approve a PIN reset': 'aprovar a redefinição de um PIN',
    // M5: the words' screens while the screen is captured, and after a screenshot (src/lock/capture.ts)
    'Your screen is being recorded or shared, so your words stay hidden until it stops.':
      'Sua tela está sendo gravada ou compartilhada, então suas palavras ficam escondidas até isso parar.',
    'A screenshot was taken while your words showed. If it has them, delete it from Photos, then from Recently Deleted.':
      'Uma captura de tela foi feita enquanto suas palavras apareciam. Se ela as mostrar, apague-a do Fotos e depois dos itens apagados recentemente.'
  } as Record<string, string | string[]>,
  es: {
    'The PIN can’t be checked on this phone. “Forgot your PIN?” gets you back in.':
      'El PIN no se puede comprobar en este teléfono. “¿Olvidaste el PIN?” te devuelve el acceso.',
    'The old PIN is gone and Capy is open. Six digits lock Capy on this phone again; Skip leaves it unlocked (Settings → Privacy & security sets one later).':
      'El PIN anterior ya no está y Capy está abierto. Seis dígitos vuelven a bloquear Capy en este teléfono; Omitir lo deja desbloqueado (Configuración → Privacidad y seguridad crea uno después).',
    'Set PIN': 'Crear PIN',
    'Six digits, kept only on this phone. It locks Capy here; it isn’t the same as your recovery words.':
      'Seis dígitos, guardados solo en este teléfono. Bloquea Capy aquí; no es lo mismo que tus palabras de recuperación.',
    'Only another of your devices can answer, and only from Capy 1.0.12 or later. Nothing else about this phone is sent.':
      'Solo otro de tus dispositivos puede responder, y solo desde Capy 1.0.12 o posterior. No se envía nada más sobre este teléfono.',
    'The PIN only locks Capy on this phone; what Capy keeps here is protected by your phone’s own lock. To reset it, prove it’s you:':
      'El PIN solo bloquea Capy en este teléfono; lo que Capy guarda aquí lo protege el bloqueo de tu propio teléfono. Para restablecerlo, demuestra que eres tú:',
    'Ask again': 'Pedir de nuevo',
    'Face ID': 'Face ID',
    'Face ID to open': 'Face ID para abrir',
    'Face ID is asking…': 'Esperando a Face ID…',
    'Face ID didn’t open Capy': 'Face ID no abrió Capy',
    'Try Face ID again': 'Intentar Face ID de nuevo',
    'Use Face ID': 'Usar Face ID',
    Fingerprint: 'Huella digital',
    'Fingerprint to open': 'Huella para abrir',
    'Touch the sensor': 'Toca el sensor',
    'Fingerprint didn’t open Capy': 'La huella no abrió Capy',
    'Try fingerprint again': 'Intentar la huella de nuevo',
    'Use fingerprint': 'Usar la huella',
    'Face ID to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Face ID para agregar un dispositivo. Agregar uno vale tanto como mostrar tus 24 palabras, así que el bloqueo lo pide primero.',
    'Touch ID to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Touch ID para agregar un dispositivo. Agregar uno vale tanto como mostrar tus 24 palabras, así que el bloqueo lo pide primero.',
    'Your fingerprint to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Tu huella para agregar un dispositivo. Agregar uno vale tanto como mostrar tus 24 palabras, así que el bloqueo lo pide primero.',
    'Enter your PIN to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Ingresa tu PIN para agregar un dispositivo. Agregar uno vale tanto como mostrar tus 24 palabras, así que el bloqueo lo pide primero.',
    'Face ID to see the words': 'Face ID para ver las palabras',
    'Your fingerprint to see the words': 'Tu huella para ver las palabras',
    'Face ID to accept': 'Face ID para aceptar',
    'Touch ID to accept': 'Touch ID para aceptar',
    'Your fingerprint to accept': 'Tu huella para aceptar',
    'Enter your PIN to accept': 'Ingresa tu PIN para aceptar',
    'PIN, {n} of 6 digits': 'PIN, {n} de 6 dígitos',
    'add a device': 'agregar un dispositivo',
    'approve a PIN reset': 'aprobar el restablecimiento de un PIN',
    // M5: the words' screens while the screen is captured, and after a screenshot (src/lock/capture.ts)
    'Your screen is being recorded or shared, so your words stay hidden until it stops.':
      'Tu pantalla se está grabando o compartiendo, así que tus palabras quedan ocultas hasta que pare.',
    'A screenshot was taken while your words showed. If it has them, delete it from Photos, then from Recently Deleted.':
      'Se hizo una captura de pantalla mientras se veían tus palabras. Si las muestra, bórrala de Fotos y después de Eliminado recientemente.'
  } as Record<string, string | string[]>,
  ar: {
    'The PIN can’t be checked on this phone. “Forgot your PIN?” gets you back in.':
      'لا يمكن التحقق من الرمز على هذا الهاتف. يتيح لك «نسيت رمز PIN؟» الدخول من جديد.',
    'The old PIN is gone and Capy is open. Six digits lock Capy on this phone again; Skip leaves it unlocked (Settings → Privacy & security sets one later).':
      'زال رمز PIN القديم وCapy مفتوح الآن. ستة أرقام تقفل Capy على هذا الهاتف من جديد؛ و«تخطي» يتركه بلا قفل (يمكنك تعيين رمز لاحقًا من الإعدادات ← الخصوصية والأمان).',
    'Set PIN': 'تعيين الرمز',
    'Six digits, kept only on this phone. It locks Capy here; it isn’t the same as your recovery words.':
      'ستة أرقام، محفوظة على هذا الهاتف فقط. تقفل Capy هنا، وليست هي كلمات الاستعادة.',
    'Only another of your devices can answer, and only from Capy 1.0.12 or later. Nothing else about this phone is sent.':
      'لا يستطيع الرد إلا جهاز آخر من أجهزتك، وابتداءً من Capy 1.0.12 فقط. ولا يُرسل أي شيء آخر عن هذا الهاتف.',
    'The PIN only locks Capy on this phone; what Capy keeps here is protected by your phone’s own lock. To reset it, prove it’s you:':
      'لا يقفل رمز PIN إلا Capy على هذا الهاتف؛ أما ما يحفظه Capy هنا فيحميه قفل هاتفك نفسه. لإعادة تعيينه، أثبت أنك أنت:',
    'Ask again': 'اطلب مرة أخرى',
    'Face ID': 'Face ID',
    'Face ID to open': 'الفتح بـFace ID',
    'Face ID is asking…': 'جارٍ الطلب عبر Face ID…',
    'Face ID didn’t open Capy': 'لم يفتح Face ID تطبيق Capy',
    'Try Face ID again': 'جرّب Face ID مرة أخرى',
    'Use Face ID': 'استخدام Face ID',
    Fingerprint: 'البصمة',
    'Fingerprint to open': 'الفتح بالبصمة',
    'Touch the sensor': 'المس المستشعر',
    'Fingerprint didn’t open Capy': 'لم تفتح البصمة تطبيق Capy',
    'Try fingerprint again': 'جرّب البصمة مرة أخرى',
    'Use fingerprint': 'استخدام البصمة',
    'Face ID to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Face ID لإضافة جهاز. إضافة جهاز تعادل عرض كلماتك الـ24، لذا يطلب القفل أولًا.',
    'Touch ID to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'Touch ID لإضافة جهاز. إضافة جهاز تعادل عرض كلماتك الـ24، لذا يطلب القفل أولًا.',
    'Your fingerprint to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'بصمتك لإضافة جهاز. إضافة جهاز تعادل عرض كلماتك الـ24، لذا يطلب القفل أولًا.',
    'Enter your PIN to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.':
      'أدخل رمز PIN لإضافة جهاز. إضافة جهاز تعادل عرض كلماتك الـ24، لذا يطلب القفل أولًا.',
    'Face ID to see the words': 'عرض الكلمات بـFace ID',
    'Your fingerprint to see the words': 'عرض الكلمات ببصمتك',
    'Face ID to accept': 'القبول بـFace ID',
    'Touch ID to accept': 'القبول بـTouch ID',
    'Your fingerprint to accept': 'القبول ببصمتك',
    'Enter your PIN to accept': 'أدخل رمز PIN للقبول',
    'PIN, {n} of 6 digits': 'رمز PIN، {n} من 6 أرقام',
    'add a device': 'إضافة جهاز',
    'approve a PIN reset': 'الموافقة على إعادة تعيين رمز PIN',
    // M5: the words' screens while the screen is captured, and after a screenshot (src/lock/capture.ts)
    'Your screen is being recorded or shared, so your words stay hidden until it stops.':
      'تُسجَّل شاشتك أو تُشارَك الآن، لذا تبقى كلماتك مخفية حتى يتوقف ذلك.',
    'A screenshot was taken while your words showed. If it has them, delete it from Photos, then from Recently Deleted.':
      'التُقطت لقطة شاشة بينما كانت كلماتك ظاهرة. إن كانت تُظهرها، فاحذفها من الصور ثم من المحذوفة مؤخرًا.'
  } as Record<string, string | string[]>
}
