// What the meetings screens say that the desktop's dictionaries (src/i18n/*.js) don't have, keyed
// by the English text. i18n.ts merges every area's file under the desktop's.
// '1 open' is the desktop's own Last time count, missing from its dictionaries.
export default {
  'pt-BR': {
    'Move up': 'Subir',
    'Move down': 'Descer',
    '5 more minutes': 'Mais 5 minutos',
    '5 fewer minutes': 'Menos 5 minutos',
    'Hide the month': 'Esconder o mês',
    'Show the month': 'Mostrar o mês',
    'Share .ics': 'Compartilhar .ics',
    '1 open': '1 em aberto',
    'minutes ready': 'ata pronta',
    'your check-in not written yet': 'seu check-in ainda não foi escrito',
    '{name} organizes': '{name} organiza',
    'Meeting reminders': 'Lembretes de reuniões',
    'You were removed from this room': 'Você foi removido desta sala'
  } as Record<string, string | string[]>,
  es: {
    'Move up': 'Subir',
    'Move down': 'Bajar',
    '5 more minutes': '5 minutos más',
    '5 fewer minutes': '5 minutos menos',
    'Hide the month': 'Ocultar el mes',
    'Show the month': 'Mostrar el mes',
    'Share .ics': 'Compartir .ics',
    '1 open': '1 abierta',
    'minutes ready': 'acta lista',
    'your check-in not written yet': 'tu check-in aún no está escrito',
    '{name} organizes': 'organiza {name}',
    'Meeting reminders': 'Recordatorios de reuniones',
    'You were removed from this room': 'Te quitaron de esta sala'
  } as Record<string, string | string[]>,
  ar: {
    'Move up': 'إلى الأعلى',
    'Move down': 'إلى الأسفل',
    '5 more minutes': '5 دقائق أكثر',
    '5 fewer minutes': '5 دقائق أقل',
    'Hide the month': 'إخفاء الشهر',
    'Show the month': 'إظهار الشهر',
    'Share .ics': 'مشاركة ملف ‎.ics',
    '1 open': 'المفتوحة: 1',
    'minutes ready': 'المحضر جاهز',
    'your check-in not written yet': 'لم تملأ متابعتك بعد',
    '{name} organizes': 'ينظّمه {name}',
    'Meeting reminders': 'تذكيرات الاجتماعات',
    'You were removed from this room': 'أُزلت من هذه الغرفة'
  } as Record<string, string | string[]>
}
