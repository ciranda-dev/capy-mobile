// Strings the onboarding (and the foundation's shared pieces) show that the desktop's dictionaries
// (src/i18n/*.js) don't have, keyed by the English text. i18n.ts merges every area's
// file at load, under the desktop's.
export default {
  'pt-BR': {
    // 0.0.4 (item 16): the first run into Capy first, the words, the lock and a device after
    'Your messages, rooms and meetings are encrypted end to end and go straight between people whenever they can. No sign-up and no account on a server: Capy makes your identity on this phone.':
      'Suas mensagens, salas e reuniões são criptografadas de ponta a ponta e vão direto entre as pessoas sempre que possível. Sem cadastro e sem conta em servidor: o Capy cria sua identidade neste celular.',
    'Keeps the name “capy”': 'Mantém o nome “capy”',
    // 0.0.3 (item 15): the words sealed by the keychain, and a keychain that didn't open them
    'I couldn’t open your words on this phone. Type them and you’re back in.':
      'Não consegui abrir suas palavras neste celular. Digite-as e você volta a entrar.',
    'Sign in · Your words': 'Entrar · Suas palavras',
    'Your words didn’t open on this phone': 'Suas palavras não abriram neste celular',
    'Capy keeps your 24 words sealed by this phone’s keychain, and this time it didn’t open them. Type your 24 words to sign in again: your rooms come back with them.':
      'O Capy guarda suas 24 palavras lacradas pelo chaveiro deste celular, e desta vez ele não as abriu. Digite suas 24 palavras para entrar de novo: suas salas voltam com elas.',
    'Trying…': 'Tentando…',
    'Type your 24 words. They’re sealed on this phone again.':
      'Digite suas 24 palavras. Elas voltam a ficar lacradas neste celular.',
    'The keychain still didn’t open them. Use Recovery with your 24 words.':
      'O chaveiro ainda não as abriu. Use a Recuperação com suas 24 palavras.',
    'Capy couldn’t seal your words on this device. Nothing was saved: try again.':
      'O Capy não conseguiu lacrar suas palavras neste dispositivo. Nada foi salvo: tente de novo.',
    // 0.0.2 (items 4, 5, 9, 14)
    'Hold for a moment': 'Segure por um instante',
    // 0.0.2 (items 4, 5, 9, 14)
    'Anyone with these 24 words can take over your Capy account. Keep your paper somewhere safe and never share them.':
      'Quem tiver estas 24 palavras pode assumir sua conta do Capy. Guarde seu papel num lugar seguro e nunca as compartilhe.',
    'In order. On paper, or in a note only you can open. Never in a screenshot: Capy blurs them in the app switcher.':
      'Em ordem. No papel, ou numa nota que só você abre. Nunca numa captura de tela: o Capy as desfoca no seletor de apps.',
    'Save them in order: on paper, or in a note only you can open.':
      'Guarde-as em ordem: no papel, ou numa nota que só você abre.',
    'Type word {number}': 'Digite a palavra {number}',
    'Type three of your words from memory. Capy checks them here; nothing leaves this phone.':
      'Digite três das suas palavras de memória. O Capy confere aqui; nada sai deste celular.',
    'Keep this screen open: when Capy goes to the background the search pauses.':
      'Deixe esta tela aberta: quando o Capy vai para segundo plano, a busca pausa.',
    'Pick the app’s language': 'Escolha o idioma do app',
    'Back to {name}': 'Voltar para {name}',
    // 1.0.12 (16.1): signing in by linking to your account, on a phone
    'or paste the link': 'ou cole o link',
    'Camera, pointed at the code on your other device':
      'Câmera, apontada para o código do seu outro dispositivo',
    'Capy can’t use the camera. Allow it in Settings → Capy → Camera.':
      'O Capy não pode usar a câmera. Permita em Ajustes → Capy → Câmera.',
    'Capy can’t use the camera. Allow it in Settings → Apps → Capy → Permissions.':
      'O Capy não pode usar a câmera. Permita em Configurações → Apps → Capy → Permissões.',
    'Point the camera at the code': 'Aponte a câmera para o código',
    'Looking for your other device': 'Procurando seu outro dispositivo',
    'Keep this screen open: in the background the wait pauses.':
      'Deixe esta tela aberta: em segundo plano, a espera fica pausada.',
    'This phone is already signed in': 'Este celular já está conectado a uma conta',
    'This link adds a device to an account. To add this phone to another account, log out first; to add a device to this one, open Settings → Devices → Add a device.':
      'Este link adiciona um dispositivo a uma conta. Para adicionar este celular a outra conta, saia da conta primeiro; para adicionar um dispositivo a esta, abra Ajustes → Dispositivos → Adicionar um dispositivo.',
    'If Capy is open on another device with these words, it lets this one in by itself and your rooms and messages come over; files come when you open them. You don’t need one: your 24 words are enough.':
      'Se o Capy estiver aberto em outro dispositivo com estas palavras, ele deixa este entrar sozinho e suas salas e mensagens vêm junto; os arquivos vêm quando você os abre. Você não precisa de outro: suas 24 palavras bastam.',
    'Capy couldn’t open your files. Try again, or type your words.':
      'O Capy não conseguiu abrir seus arquivos. Tente de novo ou digite suas palavras.',
    'Capy couldn’t open your files. Close Capy and open it again, or type your words.':
      'O Capy não conseguiu abrir seus arquivos. Feche o Capy e abra de novo, ou digite suas palavras.'
  } as Record<string, string | string[]>,
  es: {
    // 0.0.4 (item 16): the first run into Capy first, the words, the lock and a device after
    'Your messages, rooms and meetings are encrypted end to end and go straight between people whenever they can. No sign-up and no account on a server: Capy makes your identity on this phone.':
      'Tus mensajes, salas y reuniones están cifrados de extremo a extremo y van directo entre las personas siempre que se puede. Sin registro y sin cuenta en un servidor: Capy crea tu identidad en este teléfono.',
    'Keeps the name “capy”': 'Mantiene el nombre “capy”',
    // 0.0.3 (item 15): the words sealed by the keychain, and a keychain that didn't open them
    'I couldn’t open your words on this phone. Type them and you’re back in.':
      'No pude abrir tus palabras en este teléfono. Escríbelas y vuelves a entrar.',
    'Sign in · Your words': 'Iniciar sesión · Tus palabras',
    'Your words didn’t open on this phone': 'Tus palabras no se abrieron en este teléfono',
    'Capy keeps your 24 words sealed by this phone’s keychain, and this time it didn’t open them. Type your 24 words to sign in again: your rooms come back with them.':
      'Capy guarda tus 24 palabras selladas por el llavero de este teléfono, y esta vez no las abrió. Escribe tus 24 palabras para volver a iniciar sesión: tus salas vuelven con ellas.',
    'Trying…': 'Intentando…',
    'Type your 24 words. They’re sealed on this phone again.':
      'Escribe tus 24 palabras. Vuelven a quedar selladas en este teléfono.',
    'The keychain still didn’t open them. Use Recovery with your 24 words.':
      'El llavero sigue sin abrirlas. Usa la Recuperación con tus 24 palabras.',
    'Capy couldn’t seal your words on this device. Nothing was saved: try again.':
      'Capy no pudo sellar tus palabras en este dispositivo. No se guardó nada: inténtalo de nuevo.',
    // 0.0.2 (items 4, 5, 9, 14)
    'Hold for a moment': 'Mantén pulsado un momento',
    // 0.0.2 (items 4, 5, 9, 14)
    'Anyone with these 24 words can take over your Capy account. Keep your paper somewhere safe and never share them.':
      'Cualquiera con estas 24 palabras puede apoderarse de tu cuenta de Capy. Guarda tu papel en un lugar seguro y nunca las compartas.',
    'In order. On paper, or in a note only you can open. Never in a screenshot: Capy blurs them in the app switcher.':
      'En orden. En papel, o en una nota que solo tú puedas abrir. Nunca en una captura: Capy las difumina en el selector de apps.',
    'Save them in order: on paper, or in a note only you can open.':
      'Guárdalas en orden: en papel, o en una nota que solo tú puedas abrir.',
    'Type word {number}': 'Escribe la palabra {number}',
    'Type three of your words from memory. Capy checks them here; nothing leaves this phone.':
      'Escribe tres de tus palabras de memoria. Capy las comprueba aquí; nada sale de este teléfono.',
    'Keep this screen open: when Capy goes to the background the search pauses.':
      'Mantén esta pantalla abierta: cuando Capy pasa a segundo plano, la búsqueda se pausa.',
    'Pick the app’s language': 'Elige el idioma de la app',
    'Back to {name}': 'Volver a {name}',
    'or paste the link': 'o pega el enlace',
    'Camera, pointed at the code on your other device':
      'Cámara, apuntando al código de tu otro dispositivo',
    'Capy can’t use the camera. Allow it in Settings → Capy → Camera.':
      'Capy no puede usar la cámara. Permítelo en Ajustes → Capy → Cámara.',
    'Capy can’t use the camera. Allow it in Settings → Apps → Capy → Permissions.':
      'Capy no puede usar la cámara. Permítelo en Configuración → Apps → Capy → Permisos.',
    'Point the camera at the code': 'Apunta la cámara al código',
    'Looking for your other device': 'Buscando tu otro dispositivo',
    'Keep this screen open: in the background the wait pauses.':
      'Mantén esta pantalla abierta: en segundo plano, la espera se pausa.',
    'This phone is already signed in': 'Este teléfono ya tiene una sesión iniciada',
    'This link adds a device to an account. To add this phone to another account, log out first; to add a device to this one, open Settings → Devices → Add a device.':
      'Este enlace agrega un dispositivo a una cuenta. Para agregar este teléfono a otra cuenta, cierra sesión primero; para agregar un dispositivo a esta, abre Configuración → Dispositivos → Agregar un dispositivo.',
    'If Capy is open on another device with these words, it lets this one in by itself and your rooms and messages come over; files come when you open them. You don’t need one: your 24 words are enough.':
      'Si Capy está abierto en otro dispositivo con estas palabras, deja entrar a este por sí solo y tus salas y mensajes llegan; los archivos llegan cuando los abres. No necesitas otro: tus 24 palabras bastan.',
    'Capy couldn’t open your files. Try again, or type your words.':
      'Capy no pudo abrir tus archivos. Inténtalo de nuevo o escribe tus palabras.',
    'Capy couldn’t open your files. Close Capy and open it again, or type your words.':
      'Capy no pudo abrir tus archivos. Cierra Capy y vuelve a abrirlo, o escribe tus palabras.'
  } as Record<string, string | string[]>,
  ar: {
    // 0.0.4 (item 16): the first run into Capy first, the words, the lock and a device after
    'Your messages, rooms and meetings are encrypted end to end and go straight between people whenever they can. No sign-up and no account on a server: Capy makes your identity on this phone.':
      'رسائلك وغرفك واجتماعاتك مشفّرة من طرف إلى طرف، وتنتقل مباشرةً بين الأشخاص كلما أمكن. لا تسجيل ولا حساب على خادم: يُنشئ Capy هويتك على هذا الهاتف.',
    'Keeps the name “capy”': 'يُبقي الاسم “capy”',
    // 0.0.3 (item 15): the words sealed by the keychain, and a keychain that didn't open them
    'I couldn’t open your words on this phone. Type them and you’re back in.':
      'لم أتمكن من فتح كلماتك على هذا الهاتف. اكتبها وتعود إلى حسابك.',
    'Sign in · Your words': 'تسجيل الدخول · كلماتك',
    'Your words didn’t open on this phone': 'لم تُفتح كلماتك على هذا الهاتف',
    'Capy keeps your 24 words sealed by this phone’s keychain, and this time it didn’t open them. Type your 24 words to sign in again: your rooms come back with them.':
      'يحفظ Capy كلماتك الـ24 مختومةً بمخزن مفاتيح هذا الهاتف، ولم يفتحها هذه المرة. اكتب كلماتك الـ24 لتسجّل الدخول من جديد: تعود غرفك معها.',
    'Trying…': 'جارٍ المحاولة…',
    'Type your 24 words. They’re sealed on this phone again.':
      'اكتب كلماتك الـ24. تُختم على هذا الهاتف من جديد.',
    'The keychain still didn’t open them. Use Recovery with your 24 words.':
      'ما زال مخزن المفاتيح لا يفتحها. استخدم الاستعادة بكلماتك الـ24.',
    'Capy couldn’t seal your words on this device. Nothing was saved: try again.':
      'تعذّر على Capy ختم كلماتك على هذا الجهاز. لم يُحفظ شيء: حاول مرة أخرى.',
    // 0.0.2 (items 4, 5, 9, 14)
    'Hold for a moment': 'اضغط مطوّلًا للحظة',
    // 0.0.2 (items 4, 5, 9, 14)
    'Anyone with these 24 words can take over your Capy account. Keep your paper somewhere safe and never share them.':
      'يستطيع أي شخص يملك هذه الكلمات الـ24 الاستيلاء على حسابك في Capy. احتفظ بورقتك في مكان آمن ولا تشاركها أبدًا.',
    'In order. On paper, or in a note only you can open. Never in a screenshot: Capy blurs them in the app switcher.':
      'بالترتيب. على ورقة، أو في ملاحظة لا يفتحها غيرك. ولا تحفظها في لقطة شاشة أبدًا: يموّهها Capy في مبدّل التطبيقات.',
    'Save them in order: on paper, or in a note only you can open.':
      'احفظها بالترتيب: على ورقة، أو في ملاحظة لا يفتحها غيرك.',
    'Type word {number}': 'اكتب الكلمة {number}',
    'Type three of your words from memory. Capy checks them here; nothing leaves this phone.':
      'اكتب ثلاثًا من كلماتك من الذاكرة. يتحقق منها Capy هنا، ولا يغادر شيء هذا الهاتف.',
    'Keep this screen open: when Capy goes to the background the search pauses.':
      'أبقِ هذه الشاشة مفتوحة: حين ينتقل Capy إلى الخلفية يتوقف البحث مؤقتًا.',
    'Pick the app’s language': 'اختر لغة التطبيق',
    'Back to {name}': 'العودة إلى {name}',
    'or paste the link': 'أو الصق الرابط',
    'Camera, pointed at the code on your other device':
      'الكاميرا، موجّهة إلى الرمز على جهازك الآخر',
    'Capy can’t use the camera. Allow it in Settings → Capy → Camera.':
      'لا يستطيع Capy استخدام الكاميرا. اسمح بذلك من الإعدادات ← Capy ← الكاميرا.',
    'Capy can’t use the camera. Allow it in Settings → Apps → Capy → Permissions.':
      'لا يستطيع Capy استخدام الكاميرا. اسمح بذلك من الإعدادات ← التطبيقات ← Capy ← الأذونات.',
    'Point the camera at the code': 'وجّه الكاميرا إلى الرمز',
    'Looking for your other device': 'جارٍ البحث عن جهازك الآخر',
    'Keep this screen open: in the background the wait pauses.':
      'أبقِ هذه الشاشة مفتوحة: في الخلفية يتوقف الانتظار مؤقتًا.',
    'This phone is already signed in': 'تم تسجيل الدخول على هذا الهاتف بالفعل',
    'This link adds a device to an account. To add this phone to another account, log out first; to add a device to this one, open Settings → Devices → Add a device.':
      'يضيف هذا الرابط جهازًا إلى حساب. لإضافة هذا الهاتف إلى حساب آخر، سجّل الخروج أولًا؛ ولإضافة جهاز إلى هذا الحساب، افتح الإعدادات ← الأجهزة ← إضافة جهاز.',
    'If Capy is open on another device with these words, it lets this one in by itself and your rooms and messages come over; files come when you open them. You don’t need one: your 24 words are enough.':
      'إذا كان Capy مفتوحًا على جهاز آخر بهذه الكلمات، فإنه يُدخل هذا الجهاز من تلقاء نفسه وتنتقل غرفك ورسائلك؛ وتصل الملفات عندما تفتحها. لا تحتاج إلى جهاز آخر: كلماتك الأربع والعشرون تكفي.',
    'Capy couldn’t open your files. Try again, or type your words.':
      'تعذّر على Capy فتح ملفاتك. حاول مرة أخرى، أو اكتب كلماتك.',
    'Capy couldn’t open your files. Close Capy and open it again, or type your words.':
      'تعذّر على Capy فتح ملفاتك. أغلق Capy ثم افتحه من جديد، أو اكتب كلماتك.'
  } as Record<string, string | string[]>
}
