// Strings the chat area shows that the desktop's dictionaries (src/i18n/*.js) don't have, keyed by
// the English text. i18n.ts merges every area's file at load. Arabic texts with a
// {count} give the six plural forms (zero, one, two, few, many, other).
export default {
  'pt-BR': {
    // 0.0.4 (item 16): texts the desktop's 1.0.17 dictionaries no longer carry, kept here as
    // they were translated while the phone still says them
    'Up to 2 minutes. Nothing is sent until you press Send.':
      'Até 2 minutos. Nada é enviado antes de você apertar Enviar.',
    'Let go to send': 'Solte para enviar',
    'Recording a video message': 'Gravando uma mensagem de vídeo',
    // 0.0.3 item 5: hold the camera to record a video message
    'Erased when the call ends. Nothing here can be copied, shared or saved.':
      'Apagada quando a chamada termina. Nada aqui pode ser copiado, compartilhado ou salvo.',
    'Nobody else is online.': 'Ninguém mais está online.',
    'What you send waits on the blind peers and reaches them when they open Capy; a call can’t ring anyone now.':
      'O que você envia espera nos blind peers e chega a eles quando abrirem o Capy; uma chamada não toca para ninguém agora.',
    'Secure room · members connect by key · nothing is kept':
      'Sala segura · os membros se conectam pela chave · nada é guardado',
    'in {room}': 'em {room}',
    '{name} is over {size}, which only Capy on a computer can send.':
      '{name} passa de {size}, o que só o Capy num computador consegue enviar.',
    // 0.0.4 B2: desktop 1.0.15's sizes, read from the worker's table (BYTES), and the worker's
    // sentences that say them (files.js), as the desktop's 1.0.15 dictionaries have them
    'Video messages can be up to {size}, so it stopped there.':
      'Mensagens de vídeo podem ter até {size}, então a gravação parou aí.',
    'Up to {size}. Nothing is sent until you press Send.':
      'Até {size}. Nada é enviado antes de você apertar Enviar.',
    'A file must be at most 10 MB': 'Um arquivo pode ter no máximo 10 MB',
    'A video or voice message can be up to 10 MB':
      'Uma mensagem de vídeo ou de voz pode ter até 10 MB',
    'A file over 10 MB goes in a message of its own':
      'Um arquivo de mais de 10 MB vai numa mensagem só dele',
    "Files over 10 MB can't be shared in this room":
      'Arquivos de mais de 10 MB não podem ser compartilhados nesta sala',
    "Files over 10 MB can't be shared here":
      'Arquivos de mais de 10 MB não podem ser compartilhados aqui',
    'Only GIFs go from here.': 'Daqui só vão GIFs.',
    '1 reply so far': '1 resposta até agora',
    '{count} replies so far': '{count} respostas até agora',
    'Becomes one of the room’s tasks': 'Vira uma das tarefas da sala',
    'Its key is destroyed on every device': 'A chave dela é destruída em todos os dispositivos',
    'Hold to record, let go to send': 'Segure para gravar, solte para enviar',
    yourself: 'você mesmo',
    'Mention someone': 'Mencionar alguém',
    'Replying to {name}': 'Respondendo a {name}',
    'Cancel reply': 'Cancelar resposta',
    'Let go to throw it away': 'Solte para descartar',
    '‹ Slide back to cancel': '‹ Deslize para cancelar',
    'Hold to record a video message': 'Segure para gravar uma mensagem de vídeo',
    'Take a photo or a video': 'Tire uma foto ou grave um vídeo',
    'Up to {size}': 'Até {size}',
    Play: 'Tocar',
    'A big file: download it in Capy on a computer':
      'Um arquivo grande: baixe-o no Capy de um computador',
    '{count} of {total}': '{count} de {total}',
    'nobody else online': 'ninguém mais online',
    'connecting…': 'conectando…',
    'Opening this room…': 'Abrindo esta sala…',
    'What this phone has of it shows in a moment, then what’s new.':
      'O que este celular tem dela aparece em instantes, depois as novidades.',
    'It opens here once a member who is online lets this phone in.':
      'Ela abre aqui assim que um membro online deixar este celular entrar.',
    'Back to {name}': 'Voltar para {name}',
    'Room info': 'Informações da sala',
    'Pick GIFs from your photos': 'Escolher GIFs das suas fotos',
    'The GIFs you send show here, to send again.':
      'Os GIFs que você envia aparecem aqui, para enviar de novo.',
    'Replying to a message that isn’t here': 'Respondendo a uma mensagem que não está aqui',
    'Replying to {name}: {text}. Show it': 'Respondendo a {name}: {text}. Mostrar',
    'Who reacted': 'Quem reagiu',
    '{at} of {count}': '{at} de {count}',
    'Added to the room’s tasks': 'Adicionada às tarefas da sala',
    "Couldn't copy": 'Não foi possível copiar',
    "Couldn't open the camera.": 'Não foi possível abrir a câmera.',
    'People in this room': 'Pessoas nesta sala',
    Keyboard: 'Teclado',
    'Transcribing on this phone…': 'Transcrevendo neste celular…',
    '{name} took a screenshot · {time}': '{name} fez uma captura de tela · {time}',
    '{count} over': '{count} a mais',
    'Hold to record, let go to review': 'Segure para gravar, solte para revisar',
    'Slide up to keep recording hands-free':
      'Deslize para cima para continuar gravando sem segurar',
    'Open anyway': 'Abrir mesmo assim',
    'Opens {host}': 'Abre {host}',
    'Nothing is kept but this chat.': 'Nada é guardado além desta conversa.',
    'Nobody is connected to you right now.': 'Ninguém está conectado a você agora.',
    'Secure room · members connect by key · only this chat, until it’s erased':
      'Sala segura · os membros se conectam pela chave · só esta conversa, até ser apagada',
    'Capy couldn’t open your photos. Try again.':
      'O Capy não conseguiu abrir suas fotos. Tente de novo.',
    'Capy couldn’t open your files. Try again.':
      'O Capy não conseguiu abrir seus arquivos. Tente de novo.',
    'Capy couldn’t open your files. Close Capy and open it again.':
      'O Capy não conseguiu abrir seus arquivos. Feche o Capy e abra de novo.',
    // 0.0.4 item 10: a held video message stops into the review
    'Let go to check it': 'Solte para conferir',
    'Video messages are up to 2 minutes, so it stopped there.':
      'Mensagens de vídeo têm até 2 minutos, então a gravação parou aí.',
    // 0.0.5: a jump to a message (a quote, a pin, a search result) that isn't in the room here
    'Couldn’t find that message here.': 'Não encontramos essa mensagem aqui.',
    // 1.0.21 / 0.0.11
    '({time} for {organizer})': '({time} para {organizer})',
    '+{count}': '+{count}',
    'A secure room has no polls, meetings or minutes':
      'Uma sala segura não tem enquetes, reuniões nem atas',
    'Add a time': 'Adicionar um horário',
    'Add a title and at least two times': 'Adicione um título e pelo menos dois horários',
    'All the proposed times have passed.': 'Todos os horários propostos já passaram.',
    'An approval is signed with your identity and seen by everyone in the room. It says you read these minutes as they are here.':
      'Uma aprovação é assinada com a sua identidade e vista por todos na sala. Ela diz que você leu esta ata como ela está aqui.',
    'Answers that reached this phone': 'Respostas que chegaram a este celular',
    'Answer|times': 'Responder',
    Approval: 'Aprovação',
    Approve: 'Aprovar',
    'Approve these minutes?': 'Aprovar esta ata?',
    'Approved by {first}, {second} and {count} more':
      'Aprovada por {first}, {second} e mais {count}',
    'Approved by {names}': 'Aprovada por {names}',
    'Approving…': 'Aprovando…',
    'Ask the room something': 'Pergunte algo à sala',
    'Cancel proposal': 'Cancelar a proposta',
    'Cancel this proposal?': 'Cancelar esta proposta?',
    'Close poll': 'Encerrar enquete',
    'Close this poll?': 'Encerrar esta enquete?',
    'Closed by you · {when}': 'Encerrada por você · {when}',
    'Closed by {name} · {when}': 'Encerrada por {name} · {when}',
    Closes: 'Encerra',
    'Closes when your Capy is next open after that time. The room’s owner and admins can close it any time.':
      'Encerra na próxima vez que o seu Capy estiver aberto depois desse horário. O dono e os admins da sala podem encerrar a qualquer momento.',
    'Closes when your Capy is next open after {when}':
      'Encerra quando o seu Capy estiver aberto depois de {when}',
    'Closes when {name}’s Capy is next open after {when}':
      'Encerra quando o Capy de {name} estiver aberto depois de {when}',
    'Couldn’t approve: {reason}': 'Não foi possível aprovar: {reason}',
    'Couldn’t cancel the proposal: {reason}': 'Não foi possível cancelar a proposta: {reason}',
    'Couldn’t pick: {reason}': 'Não foi possível escolher: {reason}',
    'Couldn’t propose: {reason}': 'Não foi possível propor: {reason}',
    'Couldn’t send the poll: {reason}': 'Não foi possível enviar a enquete: {reason}',
    'Deleting the poll destroys the key to its question and options on every device. Who voted and which option numbers they chose stay in the room’s history.':
      'Apagar a enquete destrói a chave da pergunta e das opções em todos os dispositivos. Quem votou e os números das opções que escolheu ficam no histórico da sala.',
    'Everyone in the room marks each time Yes, If needed or No, and you pick one. Their answers are seen by the room.':
      'Todos na sala marcam cada horário com Sim, Se precisar ou Não, e você escolhe um. As respostas ficam visíveis para a sala.',
    'Everyone in the room, now and later, will see who voted for what.':
      'Todos na sala, agora e depois, vão ver quem votou em quê.',
    'Everyone sees who voted for what': 'Todos veem quem votou em quê',
    'Everyone who can vote has voted, as far as this phone knows':
      'Todos que podem votar já votaram, pelo que este celular sabe',
    'If needed': 'Se precisar',
    'In 1 hour': 'Em 1 hora',
    'In 24 hours': 'Em 24 horas',
    'In 3 days': 'Em 3 dias',
    'In 4 hours': 'Em 4 horas',
    'In a week': 'Em uma semana',
    'Keep it': 'Manter',
    'Mark every time to send your answers · {marked} of {open}':
      'Marque todos os horários para enviar suas respostas · {marked} de {open}',
    'Mark the times that work for you.': 'Marque os horários que funcionam para você.',
    'Minutes approved by {first}, {second} and {count} more':
      'Ata aprovada por {first}, {second} e mais {count}',
    'Minutes approved by {names}': 'Ata aprovada por {names}',
    'Minutes digest': 'Hash da ata',
    'No polls here': 'Sem enquetes aqui',
    'Nobody approved these minutes yet': 'Ninguém aprovou esta ata ainda',
    'Nobody can answer it once it’s cancelled; nothing is scheduled.':
      'Depois de cancelada, ninguém pode responder; nada é agendado.',
    'Nobody can vote once it’s closed': 'Depois de encerrada, ninguém pode votar',
    'Nobody can vote once it’s closed. The close counts the votes that reached this phone, and every device then counts those. The counts and who voted stay in the room.':
      'Depois de encerrada, ninguém pode votar. O encerramento conta os votos que chegaram a este celular, e todos os dispositivos passam a contar esses. As contagens e quem votou ficam na sala.',
    'Nothing is scheduled': 'Nada é agendado',
    'One answer': 'Uma resposta',
    'One time': 'Um horário',
    'One vote per member of the room.': 'Um voto por membro da sala.',
    'Open the meeting': 'Abrir a reunião',
    'Open until it’s closed': 'Aberta até ser encerrada',
    Options: 'Opções',
    'POLL · nobody voted yet': 'ENQUETE · ninguém votou ainda',
    'POLL · nobody voted · closed': 'ENQUETE · ninguém votou · encerrada',
    'POLL · {count} voted · closed': 'ENQUETE · {count} votaram · encerrada',
    'POLL · {count} voted · open': 'ENQUETE · {count} votaram · aberta',
    'Past its close time': 'Passou do horário de encerramento',
    'Past its close time: it closes when {name}’s Capy is next open, or when the room’s owner or an admin closes it':
      'Passou do horário de encerramento: ela encerra quando o Capy de {name} estiver aberto, ou quando o dono da sala ou um admin encerrar',
    'People can pick': 'As pessoas podem escolher',
    'People on a Capy before 1.0.21 or a phone before 0.0.11 don’t see approvals and can’t approve.':
      'Quem usa um Capy anterior ao 1.0.21 ou um celular anterior ao 0.0.11 não vê as aprovações e não pode aprovar.',
    'People on a Capy before 1.0.21 or a phone before 0.0.11 see a line saying you proposed times, and the meeting once you pick one; they can’t answer.':
      'Quem usa um Capy anterior ao 1.0.21 ou um celular anterior ao 0.0.11 vê uma linha dizendo que você propôs horários, e a reunião quando você escolher um; não pode responder.',
    'People on a Capy before 1.0.21 or a phone before 0.0.11 see the question and its options as a plain message and can’t vote.':
      'Quem usa um Capy anterior ao 1.0.21 ou um celular anterior ao 0.0.11 vê a pergunta e as opções como uma mensagem comum e não pode votar.',
    'Pick a time': 'Escolher um horário',
    'Pick {when}?': 'Escolher {when}?',
    'Picked from {count} proposed times': 'Escolhida entre {count} horários propostos',
    'Picked · {when}': 'Escolhido · {when}',
    'Poll · {question}': 'Enquete · {question}',
    'Poll: {question}': 'Enquete: {question}',
    Propose: 'Propor',
    'Propose again': 'Propor de novo',
    'Propose times': 'Propor horários',
    'Proposed times for “{title}”': 'Horários propostos para “{title}”',
    'Proposing…': 'Propondo…',
    'Read to the end first': 'Leia até o fim primeiro',
    'Remove time {number}': 'Remover o horário {number}',
    'Schedule it': 'Agendar',
    'Scheduled for {when}': 'Agendada para {when}',
    'Several answers': 'Várias respostas',
    'Take back my answers': 'Retirar minhas respostas',
    'Tap your answer again to take it back': 'Toque na sua resposta de novo para retirá-la',
    'The hash of the room’s minutes record. Your approval is tied to it.':
      'O hash do registro da ata da sala. Sua aprovação fica ligada a ele.',
    'The meeting is scheduled at this time for everyone in the room, with the title and agenda you proposed. The proposal closes.':
      'A reunião é agendada neste horário para todos na sala, com o título e a pauta que você propôs. A proposta é encerrada.',
    'The room’s': 'A da sala',
    'The room’s minutes': 'A ata da sala',
    'The room’s minutes · written on this phone': 'A ata da sala · escrita neste celular',
    'The votes the close counted': 'Os votos que o encerramento contou',
    'Their approval is signed and covers this text as it is here.':
      'A aprovação é assinada e vale para este texto como ele está aqui.',
    'This call has no shared minutes': 'Esta chamada não tem ata compartilhada',
    'This proposal isn’t here yet.': 'Esta proposta ainda não chegou aqui.',
    'This time has passed': 'Este horário já passou',
    'Time {number}': 'Horário {number}',
    'Times to propose': 'Horários a propor',
    'Two options say the same thing': 'Duas opções dizem a mesma coisa',
    'Two times are the same': 'Dois horários são iguais',
    'Up to {count} times': 'Até {count} horários',
    'Votes that reached this phone': 'Votos que chegaram a este celular',
    'Waiting for a time': 'Esperando um horário',
    'When I close it': 'Quando eu encerrar',
    'Which minutes': 'Qual ata',
    'Who answered {when}': 'Quem respondeu sobre {when}',
    'Who answered {when}: {count}': 'Quem respondeu sobre {when}: {count}',
    'Who voted for {option}': 'Quem votou em {option}',
    'Who voted for {option}: {count}': 'Quem votou em {option}: {count}',
    'Write a question and at least two options': 'Escreva uma pergunta e pelo menos duas opções',
    'You approved': 'Você aprovou',
    'You can’t answer while you’re muted in this room':
      'Você não pode responder enquanto estiver silenciado nesta sala',
    'You can’t approve while you’re muted in this room':
      'Você não pode aprovar enquanto estiver silenciado nesta sala',
    'You can’t vote while you’re muted in this room':
      'Você não pode votar enquanto estiver silenciado nesta sala',
    'You pick the time; the answers help you choose.':
      'Você escolhe o horário; as respostas ajudam a decidir.',
    'You, the room’s owner or an admin close it.':
      'Você, o dono da sala ou um admin encerram a enquete.',
    'Your approval is signed with your identity and seen by everyone in the room. It says you read the room’s minutes of this call as they are here. It can’t be taken back.':
      'Sua aprovação é assinada com a sua identidade e vista por todos na sala. Ela diz que você leu a ata da sala desta chamada como ela está aqui. Não dá para desfazer.',
    'Your vote wasn’t counted in the close': 'Seu voto não foi contado no encerramento',
    'Yours|minutes': 'A sua',
    'nobody yet': 'ninguém ainda',
    '{answered} of {total} answered, as far as this phone knows':
      '{answered} de {total} responderam, pelo que este celular sabe',
    '{count} haven’t voted yet, as far as this phone knows':
      'Faltam {count} votar, pelo que este celular sabe',
    '{count} if needed': '{count} se precisar',
    '{count} no': '{count} não',
    '{count} times proposed · {length}': '{count} horários propostos · {length}',
    '{count} times · {answered} answered': '{count} horários · {answered} responderam',
    '{count} yes': '{count} sim',
    '{day}, {time}': '{day}, {time}',
    '{names} approved an earlier version': '{names} aprovou uma versão anterior',
    '{name} cancelled the proposal': '{name} cancelou a proposta',
    '{name} picked a time': '{name} escolheu um horário',
    '{name} picks the time; your answers help them choose.':
      '{name} escolhe o horário; suas respostas ajudam na decisão.',
    '{name} proposed times for a meeting': '{name} propôs horários para uma reunião',
    '{option}: {count} ({percent}%), your answer': '{option}: {count} ({percent}%), sua resposta',
    '{when}: does it work for you?': '{when}: funciona para você?',
    '· passed': '· já passou',
    '✦ Written by the AI on your computer, from the call’s transcript. Nobody checked these words: read them against the transcript.':
      '✦ Escrita pela IA no seu computador, a partir da transcrição da chamada. Ninguém conferiu estas palavras: leia comparando com a transcrição.',
    '✦ Written by the AI on {name}’s computer, from the call’s transcript. Nobody checked these words: read them against the transcript.':
      '✦ Escrita pela IA no computador de {name}, a partir da transcrição da chamada. Ninguém conferiu estas palavras: leia comparando com a transcrição.',
    'Editing your message': 'Editando sua mensagem',
    'Editing your reply': 'Editando sua resposta',
    'Editing the caption': 'Editando a legenda',
    'Someone on a Capy before 1.0.21 or a phone before 0.0.11 keeps seeing the first text.':
      'Quem estiver num Capy anterior ao 1.0.21 ou num celular anterior ao 0.0.11 continua vendo o primeiro texto.',
    'Cancel editing': 'Cancelar edição',
    'Finish editing first': 'Termine a edição primeiro',
    'To remove the message, delete it': 'Para tirar a mensagem, apague-a',
    Edited: 'Editada',
    'Edited {day}, {time}': 'Editada {day}, {time}',
    'Edited since': 'Editada depois',
    'The message was edited after this report. The report keeps the text as it was.':
      'A mensagem foi editada depois desta denúncia. A denúncia guarda o texto como estava.',
    'Reported text': 'Texto denunciado',
    'As the reporter’s Capy saw it; edited again since':
      'Como o Capy de quem denunciou viu; editada de novo depois',
    "The reported text didn't match": 'O texto denunciado não confere',
    Translate: 'Traduzir',
    'Hide translation': 'Ocultar tradução',
    'Translate to…': 'Traduzir para…',
    'Translate to': 'Traduzir para',
    'This message is in': 'Esta mensagem está em',
    'Pick it…': 'Escolher…',
    Translation: 'Tradução',
    'Translated on this phone · from {language}': 'Traduzido neste celular · do {language}',
    'Show original': 'Ver original',
    'Show translation': 'Ver tradução',
    'Translating on this phone…': 'Traduzindo neste celular…',
    'Already in {language}': 'Já está em {language}',
    'To translate from {language}, download its model in Settings → Notes & AI.':
      'Para traduzir do {language}, baixe o modelo dele em Ajustes → Notas e IA.',
    'To translate to {language}, download its model in Settings → Notes & AI.':
      'Para traduzir para o {language}, baixe o modelo dele em Ajustes → Notas e IA.',
    'Downloading the {language} model in Settings…': 'Baixando o modelo de {language} em Ajustes…',
    'Nothing to translate: this message is code, links or names.':
      'Nada para traduzir: esta mensagem é código, links ou nomes.',
    'Translation models': 'Modelos de tradução',
    'Captions in calls and messages are translated on this phone with Mozilla’s Bergamot models (MPL 2.0), one for each way. A text in another language goes through English, so it needs its model into English as well. Nothing downloads by itself.':
      'As legendas das chamadas e as mensagens são traduzidas neste celular com os modelos Bergamot da Mozilla (MPL 2.0), um para cada sentido. Um texto em outro idioma passa pelo inglês, então também precisa do modelo dele para o inglês. Nada é baixado sozinho.',
    'Translate messages to': 'Traduzir mensagens para',
    'From English · to {language}': 'Do inglês · para {language}',
    'For your messages and captions': 'Para suas mensagens e legendas',
    'Download the model from {language}': 'Baixar o modelo do {language}',
    // 1.0.21 / 0.0.11
    'Only people who were in the room when it was posted can vote':
      'Só pode votar quem já estava na sala quando a enquete foi postada',
    'Capy room': 'Sala do Capy',
    'Room invite': 'Convite para sala'
  } as Record<string, string | string[]>,
  es: {
    // 0.0.4 (item 16): texts the desktop's 1.0.17 dictionaries no longer carry, kept here as
    // they were translated while the phone still says them
    'Up to 2 minutes. Nothing is sent until you press Send.':
      'Hasta 2 minutos. No se envía nada hasta que presiones Enviar.',
    'Let go to send': 'Suelta para enviar',
    'Recording a video message': 'Grabando un mensaje de video',
    // 0.0.3 item 5: hold the camera to record a video message
    'Erased when the call ends. Nothing here can be copied, shared or saved.':
      'Se borra cuando termina la llamada. Nada de aquí se puede copiar, compartir ni guardar.',
    'Nobody else is online.': 'No hay nadie más en línea.',
    'What you send waits on the blind peers and reaches them when they open Capy; a call can’t ring anyone now.':
      'Lo que envías espera en los pares ciegos y les llega cuando abren Capy; una llamada no puede sonarle a nadie ahora.',
    'Secure room · members connect by key · nothing is kept':
      'Sala segura · los miembros se conectan por la llave · no se guarda nada',
    'in {room}': 'en {room}',
    '{name} is over {size}, which only Capy on a computer can send.':
      '{name} supera los {size}, y eso solo lo envía Capy en una computadora.',
    'Video messages can be up to {size}, so it stopped there.':
      'Los mensajes de video pueden pesar hasta {size}, así que la grabación se detuvo ahí.',
    'Up to {size}. Nothing is sent until you press Send.':
      'Hasta {size}. No se envía nada hasta que presiones Enviar.',
    'A file must be at most 10 MB': 'Un archivo puede pesar 10 MB como máximo',
    'A video or voice message can be up to 10 MB':
      'Un mensaje de video o de voz puede pesar hasta 10 MB',
    'A file over 10 MB goes in a message of its own':
      'Un archivo de más de 10 MB va en un mensaje propio',
    "Files over 10 MB can't be shared in this room":
      'Los archivos de más de 10 MB no se pueden compartir en esta sala',
    "Files over 10 MB can't be shared here":
      'Los archivos de más de 10 MB no se pueden compartir aquí',
    'Only GIFs go from here.': 'Desde aquí solo van GIF.',
    '1 reply so far': '1 respuesta hasta ahora',
    '{count} replies so far': '{count} respuestas hasta ahora',
    'Becomes one of the room’s tasks': 'Pasa a ser una de las tareas de la sala',
    'Its key is destroyed on every device': 'Su llave se destruye en todos los dispositivos',
    'Hold to record, let go to send': 'Mantén pulsado para grabar, suelta para enviar',
    yourself: 'ti mismo',
    'Mention someone': 'Mencionar a alguien',
    'Replying to {name}': 'Respondiendo a {name}',
    'Cancel reply': 'Cancelar respuesta',
    'Let go to throw it away': 'Suelta para descartarlo',
    '‹ Slide back to cancel': '‹ Desliza para cancelar',
    'Hold to record a video message': 'Mantén pulsado para grabar un mensaje de video',
    'Take a photo or a video': 'Toma una foto o graba un video',
    'Up to {size}': 'Hasta {size}',
    Play: 'Reproducir',
    'A big file: download it in Capy on a computer':
      'Un archivo grande: descárgalo en Capy desde una computadora',
    '{count} of {total}': '{count} de {total}',
    'nobody else online': 'nadie más en línea',
    'connecting…': 'conectando…',
    'Opening this room…': 'Abriendo esta sala…',
    'What this phone has of it shows in a moment, then what’s new.':
      'Lo que este teléfono tiene de ella aparece en un momento, y luego lo nuevo.',
    'It opens here once a member who is online lets this phone in.':
      'Se abre aquí en cuanto un miembro en línea deje entrar a este teléfono.',
    'Back to {name}': 'Volver a {name}',
    'Room info': 'Información de la sala',
    'Pick GIFs from your photos': 'Elegir GIF de tus fotos',
    'The GIFs you send show here, to send again.':
      'Los GIF que envías aparecen aquí, para enviarlos otra vez.',
    'Replying to a message that isn’t here': 'Respondiendo a un mensaje que no está aquí',
    'Replying to {name}: {text}. Show it': 'Respondiendo a {name}: {text}. Mostrarlo',
    'Who reacted': 'Quién reaccionó',
    '{at} of {count}': '{at} de {count}',
    'Added to the room’s tasks': 'Añadida a las tareas de la sala',
    "Couldn't copy": 'No se pudo copiar',
    "Couldn't open the camera.": 'No se pudo abrir la cámara.',
    'People in this room': 'Personas en esta sala',
    Keyboard: 'Teclado',
    'Transcribing on this phone…': 'Transcribiendo en este teléfono…',
    '{name} took a screenshot · {time}': '{name} hizo una captura de pantalla · {time}',
    '{count} over': '{count} de más',
    'Hold to record, let go to review': 'Mantén pulsado para grabar, suelta para revisar',
    'Slide up to keep recording hands-free':
      'Desliza hacia arriba para seguir grabando sin mantener pulsado',
    'Open anyway': 'Abrir de todos modos',
    'Opens {host}': 'Abre {host}',
    'Nothing is kept but this chat.': 'No se guarda nada más que este chat.',
    'Nobody is connected to you right now.': 'Nadie está conectado contigo ahora.',
    'Secure room · members connect by key · only this chat, until it’s erased':
      'Sala segura · los miembros se conectan por clave · solo este chat, hasta que se borre',
    'Capy couldn’t open your photos. Try again.':
      'Capy no pudo abrir tus fotos. Inténtalo de nuevo.',
    'Capy couldn’t open your files. Try again.':
      'Capy no pudo abrir tus archivos. Inténtalo de nuevo.',
    'Capy couldn’t open your files. Close Capy and open it again.':
      'Capy no pudo abrir tus archivos. Cierra Capy y vuelve a abrirlo.',
    // 0.0.4 item 10: a held video message stops into the review
    'Let go to check it': 'Suelta para revisarlo',
    'Video messages are up to 2 minutes, so it stopped there.':
      'Los mensajes de video duran hasta 2 minutos, así que la grabación se detuvo ahí.',
    // 0.0.5: a jump to a message (a quote, a pin, a search result) that isn't in the room here
    'Couldn’t find that message here.': 'No encontramos ese mensaje aquí.',
    // 1.0.21 / 0.0.11
    '({time} for {organizer})': '({time} para {organizer})',
    '+{count}': '+{count}',
    'A secure room has no polls, meetings or minutes':
      'Una sala segura no tiene encuestas, reuniones ni actas',
    'Add a time': 'Agregar un horario',
    'Add a title and at least two times': 'Agrega un título y al menos dos horarios',
    'All the proposed times have passed.': 'Ya pasaron todos los horarios propuestos.',
    'An approval is signed with your identity and seen by everyone in the room. It says you read these minutes as they are here.':
      'Una aprobación se firma con tu identidad y la ve todo el mundo en la sala. Dice que leíste esta acta tal como está aquí.',
    'Answers that reached this phone': 'Respuestas que llegaron a este teléfono',
    'Answer|times': 'Responder',
    Approval: 'Aprobación',
    Approve: 'Aprobar',
    'Approve these minutes?': '¿Aprobar esta acta?',
    'Approved by {first}, {second} and {count} more':
      'Aprobada por {first}, {second} y {count} más',
    'Approved by {names}': 'Aprobada por {names}',
    'Approving…': 'Aprobando…',
    'Ask the room something': 'Pregúntale algo a la sala',
    'Cancel proposal': 'Cancelar la propuesta',
    'Cancel this proposal?': '¿Cancelar esta propuesta?',
    'Close poll': 'Cerrar encuesta',
    'Close this poll?': '¿Cerrar esta encuesta?',
    'Closed by you · {when}': 'Cerrada por ti · {when}',
    'Closed by {name} · {when}': 'Cerrada por {name} · {when}',
    Closes: 'Cierra',
    'Closes when your Capy is next open after that time. The room’s owner and admins can close it any time.':
      'Se cierra la próxima vez que tu Capy esté abierto después de esa hora. El propietario y los admins de la sala pueden cerrarla en cualquier momento.',
    'Closes when your Capy is next open after {when}':
      'Se cierra cuando tu Capy esté abierto después de {when}',
    'Closes when {name}’s Capy is next open after {when}':
      'Se cierra cuando el Capy de {name} esté abierto después de {when}',
    'Couldn’t approve: {reason}': 'No se pudo aprobar: {reason}',
    'Couldn’t cancel the proposal: {reason}': 'No se pudo cancelar la propuesta: {reason}',
    'Couldn’t pick: {reason}': 'No se pudo elegir: {reason}',
    'Couldn’t propose: {reason}': 'No se pudo proponer: {reason}',
    'Couldn’t send the poll: {reason}': 'No se pudo enviar la encuesta: {reason}',
    'Deleting the poll destroys the key to its question and options on every device. Who voted and which option numbers they chose stay in the room’s history.':
      'Borrar la encuesta destruye la clave de su pregunta y sus opciones en todos los dispositivos. Quién votó y qué números de opción eligió quedan en el historial de la sala.',
    'Everyone in the room marks each time Yes, If needed or No, and you pick one. Their answers are seen by the room.':
      'Todos en la sala marcan cada horario con Sí, Si hace falta o No, y tú eliges uno. Sus respuestas las ve la sala.',
    'Everyone in the room, now and later, will see who voted for what.':
      'Todos en la sala, ahora y más adelante, verán quién votó por qué.',
    'Everyone sees who voted for what': 'Todos ven quién votó por qué',
    'Everyone who can vote has voted, as far as this phone knows':
      'Todos los que pueden votar ya votaron, hasta donde sabe este teléfono',
    'If needed': 'Si hace falta',
    'In 1 hour': 'En 1 hora',
    'In 24 hours': 'En 24 horas',
    'In 3 days': 'En 3 días',
    'In 4 hours': 'En 4 horas',
    'In a week': 'En una semana',
    'Keep it': 'Mantenerla',
    'Mark every time to send your answers · {marked} of {open}':
      'Marca todos los horarios para enviar tus respuestas · {marked} de {open}',
    'Mark the times that work for you.': 'Marca los horarios que te sirven.',
    'Minutes approved by {first}, {second} and {count} more':
      'Acta aprobada por {first}, {second} y {count} más',
    'Minutes approved by {names}': 'Acta aprobada por {names}',
    'Minutes digest': 'Hash del acta',
    'No polls here': 'Aquí no hay encuestas',
    'Nobody approved these minutes yet': 'Nadie aprobó esta acta todavía',
    'Nobody can answer it once it’s cancelled; nothing is scheduled.':
      'Una vez cancelada, nadie puede responderla; no se programa nada.',
    'Nobody can vote once it’s closed': 'Una vez cerrada, nadie puede votar',
    'Nobody can vote once it’s closed. The close counts the votes that reached this phone, and every device then counts those. The counts and who voted stay in the room.':
      'Una vez cerrada, nadie puede votar. El cierre cuenta los votos que llegaron a este teléfono, y desde entonces todos los dispositivos cuentan esos. Los recuentos y quién votó quedan en la sala.',
    'Nothing is scheduled': 'No se programa nada',
    'One answer': 'Una respuesta',
    'One time': 'Un horario',
    'One vote per member of the room.': 'Un voto por miembro de la sala.',
    'Open the meeting': 'Abrir la reunión',
    'Open until it’s closed': 'Abierta hasta que se cierre',
    Options: 'Opciones',
    'POLL · nobody voted yet': 'ENCUESTA · nadie votó todavía',
    'POLL · nobody voted · closed': 'ENCUESTA · nadie votó · cerrada',
    'POLL · {count} voted · closed': 'ENCUESTA · votaron {count} · cerrada',
    'POLL · {count} voted · open': 'ENCUESTA · votaron {count} · abierta',
    'Past its close time': 'Pasó su hora de cierre',
    'Past its close time: it closes when {name}’s Capy is next open, or when the room’s owner or an admin closes it':
      'Pasó su hora de cierre: se cierra cuando el Capy de {name} esté abierto, o cuando el propietario de la sala o un admin la cierre',
    'People can pick': 'Se puede elegir',
    'People on a Capy before 1.0.21 or a phone before 0.0.11 don’t see approvals and can’t approve.':
      'Quienes usan un Capy anterior a la 1.0.21 o un teléfono anterior a la 0.0.11 no ven las aprobaciones y no pueden aprobar.',
    'People on a Capy before 1.0.21 or a phone before 0.0.11 see a line saying you proposed times, and the meeting once you pick one; they can’t answer.':
      'Quienes usan un Capy anterior a la 1.0.21 o un teléfono anterior a la 0.0.11 ven una línea que dice que propusiste horarios, y la reunión cuando elijas uno; no pueden responder.',
    'People on a Capy before 1.0.21 or a phone before 0.0.11 see the question and its options as a plain message and can’t vote.':
      'Quienes usan un Capy anterior a la 1.0.21 o un teléfono anterior a la 0.0.11 ven la pregunta y sus opciones como un mensaje común y no pueden votar.',
    'Pick a time': 'Elegir un horario',
    'Pick {when}?': '¿Elegir {when}?',
    'Picked from {count} proposed times': 'Elegida entre {count} horarios propuestos',
    'Picked · {when}': 'Elegido · {when}',
    'Poll · {question}': 'Encuesta · {question}',
    'Poll: {question}': 'Encuesta: {question}',
    Propose: 'Proponer',
    'Propose again': 'Proponer de nuevo',
    'Propose times': 'Proponer horarios',
    'Proposed times for “{title}”': 'Horarios propuestos para “{title}”',
    'Proposing…': 'Proponiendo…',
    'Read to the end first': 'Lee hasta el final primero',
    'Remove time {number}': 'Quitar el horario {number}',
    'Schedule it': 'Programarla',
    'Scheduled for {when}': 'Programada para {when}',
    'Several answers': 'Varias respuestas',
    'Take back my answers': 'Retirar mis respuestas',
    'Tap your answer again to take it back': 'Toca tu respuesta otra vez para retirarla',
    'The hash of the room’s minutes record. Your approval is tied to it.':
      'El hash del registro del acta de la sala. Tu aprobación queda ligada a él.',
    'The meeting is scheduled at this time for everyone in the room, with the title and agenda you proposed. The proposal closes.':
      'La reunión se programa a esta hora para todos en la sala, con el título y la agenda que propusiste. La propuesta se cierra.',
    'The room’s': 'La de la sala',
    'The room’s minutes': 'El acta de la sala',
    'The room’s minutes · written on this phone': 'El acta de la sala · escrita en este teléfono',
    'The votes the close counted': 'Los votos que contó el cierre',
    'Their approval is signed and covers this text as it is here.':
      'Su aprobación está firmada y cubre este texto tal como está aquí.',
    'This call has no shared minutes': 'Esta llamada no tiene acta compartida',
    'This proposal isn’t here yet.': 'Esta propuesta todavía no llegó aquí.',
    'This time has passed': 'Este horario ya pasó',
    'Time {number}': 'Horario {number}',
    'Times to propose': 'Horarios para proponer',
    'Two options say the same thing': 'Dos opciones dicen lo mismo',
    'Two times are the same': 'Dos horarios son iguales',
    'Up to {count} times': 'Hasta {count} horarios',
    'Votes that reached this phone': 'Votos que llegaron a este teléfono',
    'Waiting for a time': 'Esperando un horario',
    'When I close it': 'Cuando yo la cierre',
    'Which minutes': 'Qué acta',
    'Who answered {when}': 'Quién respondió sobre {when}',
    'Who answered {when}: {count}': 'Quién respondió sobre {when}: {count}',
    'Who voted for {option}': 'Quién votó por {option}',
    'Who voted for {option}: {count}': 'Quién votó por {option}: {count}',
    'Write a question and at least two options': 'Escribe una pregunta y al menos dos opciones',
    'You approved': 'Aprobaste',
    'You can’t answer while you’re muted in this room':
      'No puedes responder mientras estés silenciado en esta sala',
    'You can’t approve while you’re muted in this room':
      'No puedes aprobar mientras estés silenciado en esta sala',
    'You can’t vote while you’re muted in this room':
      'No puedes votar mientras estés silenciado en esta sala',
    'You pick the time; the answers help you choose.':
      'Tú eliges el horario; las respuestas te ayudan a decidir.',
    'You, the room’s owner or an admin close it.':
      'Tú, el propietario de la sala o un admin la cierran.',
    'Your approval is signed with your identity and seen by everyone in the room. It says you read the room’s minutes of this call as they are here. It can’t be taken back.':
      'Tu aprobación se firma con tu identidad y la ve todo el mundo en la sala. Dice que leíste el acta de la sala de esta llamada tal como está aquí. No se puede deshacer.',
    'Your vote wasn’t counted in the close': 'Tu voto no se contó en el cierre',
    'Yours|minutes': 'La tuya',
    'nobody yet': 'nadie todavía',
    '{answered} of {total} answered, as far as this phone knows':
      '{answered} de {total} respondieron, hasta donde sabe este teléfono',
    '{count} haven’t voted yet, as far as this phone knows':
      'Faltan {count} por votar, hasta donde sabe este teléfono',
    '{count} if needed': '{count} si hace falta',
    '{count} no': '{count} no',
    '{count} times proposed · {length}': '{count} horarios propuestos · {length}',
    '{count} times · {answered} answered': '{count} horarios · {answered} respondieron',
    '{count} yes': '{count} sí',
    '{day}, {time}': '{day}, {time}',
    '{names} approved an earlier version': '{names} aprobó una versión anterior',
    '{name} cancelled the proposal': '{name} canceló la propuesta',
    '{name} picked a time': '{name} eligió un horario',
    '{name} picks the time; your answers help them choose.':
      '{name} elige el horario; tus respuestas le ayudan a decidir.',
    '{name} proposed times for a meeting': '{name} propuso horarios para una reunión',
    '{option}: {count} ({percent}%), your answer': '{option}: {count} ({percent}%), tu respuesta',
    '{when}: does it work for you?': '{when}: ¿te sirve?',
    '· passed': '· ya pasó',
    '✦ Written by the AI on your computer, from the call’s transcript. Nobody checked these words: read them against the transcript.':
      '✦ Escrita por la IA en tu computadora, a partir de la transcripción de la llamada. Nadie revisó estas palabras: léelas junto a la transcripción.',
    '✦ Written by the AI on {name}’s computer, from the call’s transcript. Nobody checked these words: read them against the transcript.':
      '✦ Escrita por la IA en la computadora de {name}, a partir de la transcripción de la llamada. Nadie revisó estas palabras: léelas junto a la transcripción.',
    'Editing your message': 'Editando tu mensaje',
    'Editing your reply': 'Editando tu respuesta',
    'Editing the caption': 'Editando el texto de los archivos',
    'Someone on a Capy before 1.0.21 or a phone before 0.0.11 keeps seeing the first text.':
      'Quien use un Capy anterior a 1.0.21 o un teléfono anterior a 0.0.11 sigue viendo el primer texto.',
    'Cancel editing': 'Cancelar edición',
    'Finish editing first': 'Termina de editar primero',
    'To remove the message, delete it': 'Para quitar el mensaje, elimínalo',
    Edited: 'Editado',
    'Edited {day}, {time}': 'Editado {day}, {time}',
    'Edited since': 'Editado después',
    'The message was edited after this report. The report keeps the text as it was.':
      'El mensaje se editó después de este reporte. El reporte conserva el texto como estaba.',
    'Reported text': 'Texto reportado',
    'As the reporter’s Capy saw it; edited again since':
      'Como lo vio el Capy de quien reportó; editado de nuevo después',
    "The reported text didn't match": 'El texto reportado no coincide',
    Translate: 'Traducir',
    'Hide translation': 'Ocultar traducción',
    'Translate to…': 'Traducir a…',
    'Translate to': 'Traducir a',
    'This message is in': 'Este mensaje está en',
    'Pick it…': 'Elegirlo…',
    Translation: 'Traducción',
    'Translated on this phone · from {language}': 'Traducido en este teléfono · del {language}',
    'Show original': 'Ver original',
    'Show translation': 'Ver traducción',
    'Translating on this phone…': 'Traduciendo en este teléfono…',
    'Already in {language}': 'Ya está en {language}',
    'To translate from {language}, download its model in Settings → Notes & AI.':
      'Para traducir del {language}, descarga su modelo en Configuración → Notas e IA.',
    'To translate to {language}, download its model in Settings → Notes & AI.':
      'Para traducir al {language}, descarga su modelo en Configuración → Notas e IA.',
    'Downloading the {language} model in Settings…':
      'Descargando el modelo de {language} en Configuración…',
    'Nothing to translate: this message is code, links or names.':
      'Nada que traducir: este mensaje es código, enlaces o nombres.',
    'Translation models': 'Modelos de traducción',
    'Captions in calls and messages are translated on this phone with Mozilla’s Bergamot models (MPL 2.0), one for each way. A text in another language goes through English, so it needs its model into English as well. Nothing downloads by itself.':
      'Los subtítulos de las llamadas y los mensajes se traducen en este teléfono con los modelos Bergamot de Mozilla (MPL 2.0), uno para cada sentido. Un texto en otro idioma pasa por el inglés, así que también necesita su modelo hacia el inglés. Nada se descarga solo.',
    'Translate messages to': 'Traducir mensajes a',
    'From English · to {language}': 'Del inglés · a {language}',
    'For your messages and captions': 'Para tus mensajes y subtítulos',
    'Download the model from {language}': 'Descargar el modelo del {language}',
    // 1.0.21 / 0.0.11
    'Only people who were in the room when it was posted can vote':
      'Solo pueden votar quienes ya estaban en la sala cuando se publicó la encuesta',
    'Capy room': 'Sala de Capy',
    'Room invite': 'Invitación a una sala'
  } as Record<string, string | string[]>,
  ar: {
    // 0.0.4 (item 16): texts the desktop's 1.0.17 dictionaries no longer carry, kept here as
    // they were translated while the phone still says them
    'Up to 2 minutes. Nothing is sent until you press Send.':
      'حتى دقيقتين. لا يُرسَل شيء حتى تضغط «إرسال».',
    'Let go to send': 'ارفع إصبعك للإرسال',
    'Recording a video message': 'جارٍ تسجيل رسالة فيديو',
    // 0.0.3 item 5: hold the camera to record a video message
    'Erased when the call ends. Nothing here can be copied, shared or saved.':
      'تُمحى عند انتهاء المكالمة. لا يمكن نسخ أي شيء هنا أو مشاركته أو حفظه.',
    'Nobody else is online.': 'لا أحد غيرك متصل.',
    'What you send waits on the blind peers and reaches them when they open Capy; a call can’t ring anyone now.':
      'ما ترسله ينتظر لدى النظراء العُمي ويصلهم حين يفتحون Capy؛ ولا يمكن لمكالمة أن ترنّ عند أحد الآن.',
    'Secure room · members connect by key · nothing is kept':
      'غرفة آمنة · يتصل الأعضاء بالمفتاح · لا يُحفظ شيء',
    'in {room}': 'في {room}',
    '{name} is over {size}, which only Capy on a computer can send.':
      'يتجاوز حجم {name} ‏{size}، ولا يرسله إلا Capy على حاسوب.',
    'Video messages can be up to {size}, so it stopped there.':
      'يمكن أن يصل حجم رسائل الفيديو إلى {size}، لذا توقف التسجيل عند هذا الحد.',
    'Up to {size}. Nothing is sent until you press Send.':
      'حتى {size}. لا يُرسَل شيء حتى تضغط «إرسال».',
    'A file must be at most 10 MB': 'يجب ألا يزيد حجم الملف عن 10 MB',
    'A video or voice message can be up to 10 MB':
      'يمكن أن يصل حجم رسالة الفيديو أو الرسالة الصوتية إلى 10 MB',
    'A file over 10 MB goes in a message of its own':
      'الملف الذي يتجاوز 10 MB يُرسل في رسالة خاصة به',
    "Files over 10 MB can't be shared in this room":
      'لا يمكن مشاركة ملفات تتجاوز 10 MB في هذه الغرفة',
    "Files over 10 MB can't be shared here": 'لا يمكن مشاركة ملفات تتجاوز 10 MB هنا',
    'Only GIFs go from here.': 'من هنا تُرسل صور GIF فقط.',
    '1 reply so far': 'رد واحد حتى الآن',
    '{count} replies so far': [
      'لا ردود حتى الآن',
      'رد واحد حتى الآن',
      'ردّان حتى الآن',
      '{count} ردود حتى الآن',
      '{count} ردًا حتى الآن',
      '{count} رد حتى الآن'
    ],
    'Becomes one of the room’s tasks': 'تصبح إحدى مهام الغرفة',
    'Its key is destroyed on every device': 'يُتلف مفتاحها على كل جهاز',
    'Hold to record, let go to send': 'اضغط مطولًا للتسجيل، وارفع إصبعك للإرسال',
    yourself: 'نفسك',
    'Mention someone': 'اذكر أحدًا',
    'Replying to {name}': 'ردًا على {name}',
    'Cancel reply': 'إلغاء الرد',
    'Let go to throw it away': 'ارفع إصبعك لتجاهله',
    '‹ Slide back to cancel': '› اسحب للإلغاء',
    'Hold to record a video message': 'اضغط مطولًا لتسجيل رسالة فيديو',
    'Take a photo or a video': 'التقط صورة أو صوّر فيديو',
    'Up to {size}': 'حتى {size}',
    Play: 'تشغيل',
    'A big file: download it in Capy on a computer': 'ملف كبير: نزّله في Capy على حاسوب',
    '{count} of {total}': '{count} من {total}',
    'nobody else online': 'لا أحد غيرك متصل',
    'connecting…': 'جارٍ الاتصال…',
    'Opening this room…': 'جارٍ فتح هذه الغرفة…',
    'What this phone has of it shows in a moment, then what’s new.':
      'يظهر ما لدى هذا الهاتف منها خلال لحظة، ثم الجديد.',
    'It opens here once a member who is online lets this phone in.':
      'تُفتح هنا بمجرد أن يسمح عضو متصل لهذا الهاتف بالدخول.',
    'Back to {name}': 'العودة إلى {name}',
    'Room info': 'معلومات الغرفة',
    'Pick GIFs from your photos': 'اختر صور GIF من صورك',
    'The GIFs you send show here, to send again.': 'تظهر هنا صور GIF التي ترسلها، لترسلها مجددًا.',
    'Replying to a message that isn’t here': 'رد على رسالة ليست هنا',
    'Replying to {name}: {text}. Show it': 'ردًا على {name}: {text}. اعرضها',
    'Who reacted': 'من تفاعل',
    '{at} of {count}': '{at} من {count}',
    'Added to the room’s tasks': 'أُضيفت إلى مهام الغرفة',
    "Couldn't copy": 'تعذّر النسخ',
    "Couldn't open the camera.": 'تعذّر فتح الكاميرا.',
    'People in this room': 'الأشخاص في هذه الغرفة',
    Keyboard: 'لوحة المفاتيح',
    'Transcribing on this phone…': 'جارٍ النسخ على هذا الهاتف…',
    '{name} took a screenshot · {time}': 'التقط {name} لقطة شاشة · {time}',
    '{count} over': [
      'زيادة {count}',
      'زيادة {count}',
      'زيادة {count}',
      'زيادة {count}',
      'زيادة {count}',
      'زيادة {count}'
    ],
    'Hold to record, let go to review': 'اضغط مطولًا للتسجيل، وارفع إصبعك للمراجعة',
    'Slide up to keep recording hands-free': 'اسحب للأعلى لمتابعة التسجيل دون الضغط',
    'Open anyway': 'افتح على أي حال',
    'Opens {host}': 'يفتح {host}',
    'Nothing is kept but this chat.': 'لا يُحفظ شيء سوى هذه الدردشة.',
    'Nobody is connected to you right now.': 'لا أحد متصل بك الآن.',
    'Secure room · members connect by key · only this chat, until it’s erased':
      'غرفة آمنة · يتصل الأعضاء بالمفتاح · هذه الدردشة فقط، إلى أن تُمحى',
    'Capy couldn’t open your photos. Try again.': 'تعذّر على Capy فتح صورك. حاول مرة أخرى.',
    'Capy couldn’t open your files. Try again.': 'تعذّر على Capy فتح ملفاتك. حاول مرة أخرى.',
    'Capy couldn’t open your files. Close Capy and open it again.':
      'تعذّر على Capy فتح ملفاتك. أغلق Capy ثم افتحه من جديد.',
    // 0.0.4 item 10: a held video message stops into the review
    'Let go to check it': 'ارفع إصبعك لمراجعته',
    'Video messages are up to 2 minutes, so it stopped there.':
      'رسائل الفيديو مدتها دقيقتان على الأكثر، لذا توقف التسجيل عند هذا الحد.',
    // 0.0.5: a jump to a message (a quote, a pin, a search result) that isn't in the room here
    'Couldn’t find that message here.': 'لم نجد تلك الرسالة هنا.',
    // 1.0.21 / 0.0.11
    '({time} for {organizer})': '({time} لدى {organizer})',
    '+{count}': '+{count}',
    'A secure room has no polls, meetings or minutes':
      'لا تحتوي الغرفة الآمنة على استطلاعات أو اجتماعات أو محاضر',
    'Add a time': 'إضافة موعد',
    'Add a title and at least two times': 'أضف عنوانًا وموعدين على الأقل',
    'All the proposed times have passed.': 'انقضت جميع المواعيد المقترحة.',
    'An approval is signed with your identity and seen by everyone in the room. It says you read these minutes as they are here.':
      'تُوقَّع الموافقة بهويتك ويراها كل من في الغرفة. وهي تقول إنك قرأت هذا المحضر كما هو هنا.',
    'Answers that reached this phone': 'الإجابات التي وصلت إلى هذا الهاتف',
    'Answer|times': 'أجب',
    Approval: 'الموافقة',
    Approve: 'موافقة',
    'Approve these minutes?': 'هل توافق على هذا المحضر؟',
    'Approved by {first}, {second} and {count} more': [
      'وافق عليه {first} و{second}',
      'وافق عليه {first} و{second} وشخص آخر',
      'وافق عليه {first} و{second} وشخصان آخران',
      'وافق عليه {first} و{second} و{count} أشخاص آخرين',
      'وافق عليه {first} و{second} و{count} شخصًا آخر',
      'وافق عليه {first} و{second} و{count} شخص آخر'
    ],
    'Approved by {names}': 'وافق عليه {names}',
    'Approving…': 'جارٍ إرسال الموافقة…',
    'Ask the room something': 'اطرح سؤالًا على الغرفة',
    'Cancel proposal': 'إلغاء الاقتراح',
    'Cancel this proposal?': 'هل تريد إلغاء هذا الاقتراح؟',
    'Close poll': 'إغلاق الاستطلاع',
    'Close this poll?': 'هل تريد إغلاق هذا الاستطلاع؟',
    'Closed by you · {when}': 'أغلقته أنت · {when}',
    'Closed by {name} · {when}': 'أغلقه {name} · {when}',
    Closes: 'يُغلق',
    'Closes when your Capy is next open after that time. The room’s owner and admins can close it any time.':
      'يُغلق في المرة التالية التي يكون فيها Capy لديك مفتوحًا بعد ذلك الوقت. ويستطيع مالك الغرفة ومسؤولوها إغلاقه في أي وقت.',
    'Closes when your Capy is next open after {when}':
      'يُغلق عندما يكون Capy لديك مفتوحًا بعد {when}',
    'Closes when {name}’s Capy is next open after {when}':
      'يُغلق عندما يكون Capy لدى {name} مفتوحًا بعد {when}',
    'Couldn’t approve: {reason}': 'تعذّرت الموافقة: {reason}',
    'Couldn’t cancel the proposal: {reason}': 'تعذّر إلغاء الاقتراح: {reason}',
    'Couldn’t pick: {reason}': 'تعذّر الاختيار: {reason}',
    'Couldn’t propose: {reason}': 'تعذّر الاقتراح: {reason}',
    'Couldn’t send the poll: {reason}': 'تعذّر إرسال الاستطلاع: {reason}',
    'Deleting the poll destroys the key to its question and options on every device. Who voted and which option numbers they chose stay in the room’s history.':
      'يؤدي حذف الاستطلاع إلى إتلاف مفتاح سؤاله وخياراته على كل جهاز. ويبقى في سجل الغرفة من صوّت وأرقام الخيارات التي اختارها.',
    'Everyone in the room marks each time Yes, If needed or No, and you pick one. Their answers are seen by the room.':
      'يحدد كل من في الغرفة لكل موعد: نعم أو عند الحاجة أو لا، ثم تختار أنت موعدًا. وتظهر إجاباتهم للغرفة.',
    'Everyone in the room, now and later, will see who voted for what.':
      'سيرى كل من في الغرفة، الآن ولاحقًا، من صوّت لماذا.',
    'Everyone sees who voted for what': 'يرى الجميع من صوّت لماذا',
    'Everyone who can vote has voted, as far as this phone knows':
      'صوّت كل من يحق له التصويت، بحسب ما يعرفه هذا الهاتف',
    'If needed': 'عند الحاجة',
    'In 1 hour': 'بعد ساعة',
    'In 24 hours': 'بعد 24 ساعة',
    'In 3 days': 'بعد 3 أيام',
    'In 4 hours': 'بعد 4 ساعات',
    'In a week': 'بعد أسبوع',
    'Keep it': 'الإبقاء عليه',
    'Mark every time to send your answers · {marked} of {open}':
      'حدّد كل المواعيد لإرسال إجاباتك · {marked} من {open}',
    'Mark the times that work for you.': 'حدّد المواعيد التي تناسبك.',
    'Minutes approved by {first}, {second} and {count} more': [
      'وافق على المحضر {first} و{second}',
      'وافق على المحضر {first} و{second} وشخص آخر',
      'وافق على المحضر {first} و{second} وشخصان آخران',
      'وافق على المحضر {first} و{second} و{count} أشخاص آخرين',
      'وافق على المحضر {first} و{second} و{count} شخصًا آخر',
      'وافق على المحضر {first} و{second} و{count} شخص آخر'
    ],
    'Minutes approved by {names}': 'وافق على المحضر {names}',
    'Minutes digest': 'بصمة المحضر',
    'No polls here': 'لا استطلاعات هنا',
    'Nobody approved these minutes yet': 'لم يوافق أحد على هذا المحضر بعد',
    'Nobody can answer it once it’s cancelled; nothing is scheduled.':
      'بعد إلغائه لا يستطيع أحد الإجابة عنه، ولا يُجدول أي شيء.',
    'Nobody can vote once it’s closed': 'بعد إغلاقه لا يستطيع أحد التصويت',
    'Nobody can vote once it’s closed. The close counts the votes that reached this phone, and every device then counts those. The counts and who voted stay in the room.':
      'بعد إغلاقه لا يستطيع أحد التصويت. يحتسب الإغلاق الأصوات التي وصلت إلى هذا الهاتف، ثم تحتسب كل الأجهزة تلك الأصوات. وتبقى الأعداد ومن صوّت في الغرفة.',
    'Nothing is scheduled': 'لا يُجدول أي شيء',
    'One answer': 'إجابة واحدة',
    'One time': 'موعد واحد',
    'One vote per member of the room.': 'صوت واحد لكل عضو في الغرفة.',
    'Open the meeting': 'فتح الاجتماع',
    'Open until it’s closed': 'مفتوح حتى يُغلق',
    Options: 'الخيارات',
    'POLL · nobody voted yet': 'استطلاع · لم يصوّت أحد بعد',
    'POLL · nobody voted · closed': 'استطلاع · لم يصوّت أحد · مغلق',
    'POLL · {count} voted · closed': [
      'استطلاع · لم يصوّت أحد · مغلق',
      'استطلاع · صوّت شخص واحد · مغلق',
      'استطلاع · صوّت شخصان · مغلق',
      'استطلاع · صوّت {count} أشخاص · مغلق',
      'استطلاع · صوّت {count} شخصًا · مغلق',
      'استطلاع · صوّت {count} شخص · مغلق'
    ],
    'POLL · {count} voted · open': [
      'استطلاع · لم يصوّت أحد · مفتوح',
      'استطلاع · صوّت شخص واحد · مفتوح',
      'استطلاع · صوّت شخصان · مفتوح',
      'استطلاع · صوّت {count} أشخاص · مفتوح',
      'استطلاع · صوّت {count} شخصًا · مفتوح',
      'استطلاع · صوّت {count} شخص · مفتوح'
    ],
    'Past its close time': 'تجاوز وقت إغلاقه',
    'Past its close time: it closes when {name}’s Capy is next open, or when the room’s owner or an admin closes it':
      'تجاوز وقت إغلاقه: يُغلق عندما يكون Capy لدى {name} مفتوحًا، أو عندما يغلقه مالك الغرفة أو أحد المسؤولين',
    'People can pick': 'يمكن للأشخاص اختيار',
    'People on a Capy before 1.0.21 or a phone before 0.0.11 don’t see approvals and can’t approve.':
      'من يستخدم Capy أقدم من 1.0.21 أو هاتفًا أقدم من 0.0.11 لا يرى الموافقات ولا يستطيع الموافقة.',
    'People on a Capy before 1.0.21 or a phone before 0.0.11 see a line saying you proposed times, and the meeting once you pick one; they can’t answer.':
      'من يستخدم Capy أقدم من 1.0.21 أو هاتفًا أقدم من 0.0.11 يرى سطرًا يقول إنك اقترحت مواعيد، ثم الاجتماع حين تختار موعدًا؛ ولا يستطيع الإجابة.',
    'People on a Capy before 1.0.21 or a phone before 0.0.11 see the question and its options as a plain message and can’t vote.':
      'من يستخدم Capy أقدم من 1.0.21 أو هاتفًا أقدم من 0.0.11 يرى السؤال وخياراته كرسالة عادية ولا يستطيع التصويت.',
    'Pick a time': 'اختيار موعد',
    'Pick {when}?': 'هل تختار {when}؟',
    'Picked from {count} proposed times': [
      'اختير من بين المواعيد المقترحة',
      'اختير من موعد واحد مقترح',
      'اختير من بين موعدين مقترحين',
      'اختير من بين {count} مواعيد مقترحة',
      'اختير من بين {count} موعدًا مقترحًا',
      'اختير من بين {count} موعد مقترح'
    ],
    'Picked · {when}': 'تم الاختيار · {when}',
    'Poll · {question}': 'استطلاع · {question}',
    'Poll: {question}': 'استطلاع: {question}',
    Propose: 'اقتراح',
    'Propose again': 'اقترح مجددًا',
    'Propose times': 'اقتراح مواعيد',
    'Proposed times for “{title}”': 'مواعيد مقترحة لـ«{title}»',
    'Proposing…': 'جارٍ الاقتراح…',
    'Read to the end first': 'اقرأ حتى النهاية أولًا',
    'Remove time {number}': 'إزالة الموعد {number}',
    'Schedule it': 'جدولته',
    'Scheduled for {when}': 'مجدول في {when}',
    'Several answers': 'عدة إجابات',
    'Take back my answers': 'سحب إجاباتي',
    'Tap your answer again to take it back': 'اضغط على إجابتك مرة أخرى لسحبها',
    'The hash of the room’s minutes record. Your approval is tied to it.':
      'بصمة سجل محضر الغرفة. موافقتك مرتبطة بها.',
    'The meeting is scheduled at this time for everyone in the room, with the title and agenda you proposed. The proposal closes.':
      'يُجدول الاجتماع في هذا الموعد لكل من في الغرفة، بالعنوان وجدول الأعمال اللذين اقترحتهما. ويُغلق الاقتراح.',
    'The room’s': 'محضر الغرفة',
    'The room’s minutes': 'محضر الغرفة',
    'The room’s minutes · written on this phone': 'محضر الغرفة · كُتب على هذا الهاتف',
    'The votes the close counted': 'الأصوات التي احتسبها الإغلاق',
    'Their approval is signed and covers this text as it is here.':
      'موافقتهم موقّعة وتشمل هذا النص كما هو هنا.',
    'This call has no shared minutes': 'لا يوجد محضر مشترك لهذه المكالمة',
    'This proposal isn’t here yet.': 'لم يصل هذا الاقتراح إلى هنا بعد.',
    'This time has passed': 'انقضى هذا الموعد',
    'Time {number}': 'الموعد {number}',
    'Times to propose': 'المواعيد المقترحة',
    'Two options say the same thing': 'خياران يقولان الشيء نفسه',
    'Two times are the same': 'موعدان متطابقان',
    'Up to {count} times': [
      'لا مواعيد',
      'موعد واحد على الأكثر',
      'موعدان على الأكثر',
      '{count} مواعيد على الأكثر',
      '{count} موعدًا على الأكثر',
      '{count} موعد على الأكثر'
    ],
    'Votes that reached this phone': 'الأصوات التي وصلت إلى هذا الهاتف',
    'Waiting for a time': 'بانتظار موعد',
    'When I close it': 'عندما أغلقه',
    'Which minutes': 'أي محضر',
    'Who answered {when}': 'من أجاب عن {when}',
    'Who answered {when}: {count}': 'من أجاب عن {when}: {count}',
    'Who voted for {option}': 'من صوّت لـ{option}',
    'Who voted for {option}: {count}': 'من صوّت لـ{option}: {count}',
    'Write a question and at least two options': 'اكتب سؤالًا وخيارين على الأقل',
    'You approved': 'وافقت',
    'You can’t answer while you’re muted in this room':
      'لا يمكنك الإجابة ما دمت مكتومًا في هذه الغرفة',
    'You can’t approve while you’re muted in this room':
      'لا يمكنك الموافقة ما دمت مكتومًا في هذه الغرفة',
    'You can’t vote while you’re muted in this room':
      'لا يمكنك التصويت ما دمت مكتومًا في هذه الغرفة',
    'You pick the time; the answers help you choose.':
      'أنت من يختار الموعد؛ والإجابات تساعدك على الاختيار.',
    'You, the room’s owner or an admin close it.': 'تغلقه أنت أو مالك الغرفة أو أحد المسؤولين.',
    'Your approval is signed with your identity and seen by everyone in the room. It says you read the room’s minutes of this call as they are here. It can’t be taken back.':
      'تُوقَّع موافقتك بهويتك ويراها كل من في الغرفة. وهي تقول إنك قرأت محضر الغرفة لهذه المكالمة كما هو هنا. ولا يمكن التراجع عنها.',
    'Your vote wasn’t counted in the close': 'لم يُحتسب صوتك في الإغلاق',
    'Yours|minutes': 'محضرك',
    'nobody yet': 'لا أحد بعد',
    '{answered} of {total} answered, as far as this phone knows':
      'أجاب {answered} من {total}، بحسب ما يعرفه هذا الهاتف',
    '{count} haven’t voted yet, as far as this phone knows': [
      'لم يتبقَّ أحد لم يصوّت، بحسب ما يعرفه هذا الهاتف',
      'لم يصوّت شخص واحد بعد، بحسب ما يعرفه هذا الهاتف',
      'لم يصوّت شخصان بعد، بحسب ما يعرفه هذا الهاتف',
      'لم يصوّت {count} أشخاص بعد، بحسب ما يعرفه هذا الهاتف',
      'لم يصوّت {count} شخصًا بعد، بحسب ما يعرفه هذا الهاتف',
      'لم يصوّت {count} شخص بعد، بحسب ما يعرفه هذا الهاتف'
    ],
    '{count} if needed': [
      'لا أحد عند الحاجة',
      'واحد عند الحاجة',
      'اثنان عند الحاجة',
      '{count} عند الحاجة',
      '{count} عند الحاجة',
      '{count} عند الحاجة'
    ],
    '{count} no': [
      'لا أحد بلا',
      'واحد بلا',
      'اثنان بلا',
      '{count} بلا',
      '{count} بلا',
      '{count} بلا'
    ],
    '{count} times proposed · {length}': [
      'لا مواعيد مقترحة · {length}',
      'موعد واحد مقترح · {length}',
      'موعدان مقترحان · {length}',
      '{count} مواعيد مقترحة · {length}',
      '{count} موعدًا مقترحًا · {length}',
      '{count} موعد مقترح · {length}'
    ],
    '{count} times · {answered} answered': [
      'لا مواعيد · أجاب {answered}',
      'موعد واحد · أجاب {answered}',
      'موعدان · أجاب {answered}',
      '{count} مواعيد · أجاب {answered}',
      '{count} موعدًا · أجاب {answered}',
      '{count} موعد · أجاب {answered}'
    ],
    '{count} yes': [
      'لا أحد بنعم',
      'واحد بنعم',
      'اثنان بنعم',
      '{count} بنعم',
      '{count} بنعم',
      '{count} بنعم'
    ],
    '{day}, {time}': '{day}، {time}',
    '{names} approved an earlier version': 'وافق {names} على نسخة سابقة',
    '{name} cancelled the proposal': 'ألغى {name} الاقتراح',
    '{name} picked a time': 'اختار {name} موعدًا',
    '{name} picks the time; your answers help them choose.':
      '{name} هو من يختار الموعد؛ وإجاباتك تساعده على الاختيار.',
    '{name} proposed times for a meeting': 'اقترح {name} مواعيد لاجتماع',
    '{option}: {count} ({percent}%), your answer': '{option}: {count} ({percent}%)، إجابتك',
    '{when}: does it work for you?': '{when}: هل يناسبك؟',
    '· passed': '· انقضى',
    '✦ Written by the AI on your computer, from the call’s transcript. Nobody checked these words: read them against the transcript.':
      '✦ كتبه الذكاء الاصطناعي على حاسوبك، من نص المكالمة المفرَّغ. لم يراجع أحد هذه الكلمات: اقرأها مقارنةً بالنص المفرَّغ.',
    '✦ Written by the AI on {name}’s computer, from the call’s transcript. Nobody checked these words: read them against the transcript.':
      '✦ كتبه الذكاء الاصطناعي على حاسوب {name}، من نص المكالمة المفرَّغ. لم يراجع أحد هذه الكلمات: اقرأها مقارنةً بالنص المفرَّغ.',
    'Editing your message': 'تعديل رسالتك',
    'Editing your reply': 'تعديل ردّك',
    'Editing the caption': 'تعديل التعليق',
    'Someone on a Capy before 1.0.21 or a phone before 0.0.11 keeps seeing the first text.':
      'من يستخدم إصدارًا من Capy أقدم من 1.0.21 أو هاتفًا بإصدار أقدم من 0.0.11 يظل يرى النص الأول.',
    'Cancel editing': 'إلغاء التعديل',
    'Finish editing first': 'أنهِ التعديل أولًا',
    'To remove the message, delete it': 'لإزالة الرسالة، احذفها',
    Edited: 'معدّلة',
    'Edited {day}, {time}': 'عُدّلت {day}، {time}',
    'Edited since': 'عُدّلت بعد ذلك',
    'The message was edited after this report. The report keeps the text as it was.':
      'عُدّلت الرسالة بعد هذا البلاغ. ويحتفظ البلاغ بالنص كما كان.',
    'Reported text': 'النص المُبلَّغ عنه',
    'As the reporter’s Capy saw it; edited again since':
      'كما رآه Capy لدى المُبلِّغ؛ وعُدّلت مرة أخرى بعد ذلك',
    "The reported text didn't match": 'النص المُبلَّغ عنه لا يطابق',
    Translate: 'ترجمة',
    'Hide translation': 'إخفاء الترجمة',
    'Translate to…': 'ترجمة إلى…',
    'Translate to': 'ترجمة إلى',
    'This message is in': 'هذه الرسالة مكتوبة بـ',
    'Pick it…': 'اخترها…',
    Translation: 'الترجمة',
    'Translated on this phone · from {language}': 'تُرجمت على هذا الهاتف · من {language}',
    'Show original': 'عرض الأصل',
    'Show translation': 'عرض الترجمة',
    'Translating on this phone…': 'جارٍ الترجمة على هذا الهاتف…',
    'Already in {language}': 'مكتوبة بالفعل بـ{language}',
    'To translate from {language}, download its model in Settings → Notes & AI.':
      'للترجمة من {language}، نزّل نموذجها من الإعدادات ← الملاحظات والذكاء الاصطناعي.',
    'To translate to {language}, download its model in Settings → Notes & AI.':
      'للترجمة إلى {language}، نزّل نموذجها من الإعدادات ← الملاحظات والذكاء الاصطناعي.',
    'Downloading the {language} model in Settings…': 'جارٍ تنزيل نموذج {language} من الإعدادات…',
    'Nothing to translate: this message is code, links or names.':
      'لا شيء للترجمة: هذه الرسالة شيفرة أو روابط أو أسماء.',
    'Translation models': 'نماذج الترجمة',
    'Captions in calls and messages are translated on this phone with Mozilla’s Bergamot models (MPL 2.0), one for each way. A text in another language goes through English, so it needs its model into English as well. Nothing downloads by itself.':
      'تُترجَم الترجمات المرئية في المكالمات والرسائل على هذا الهاتف بنماذج Bergamot من Mozilla ‏(MPL 2.0)، نموذج لكل اتجاه. والنص المكتوب بلغة أخرى يمر بالإنجليزية، فيحتاج أيضًا إلى نموذجه إلى الإنجليزية. لا يُنزَّل شيء من تلقاء نفسه.',
    'Translate messages to': 'ترجمة الرسائل إلى',
    'From English · to {language}': 'من الإنجليزية · إلى {language}',
    'For your messages and captions': 'لرسائلك وللترجمات المرئية',
    'Download the model from {language}': 'تنزيل النموذج من {language}',
    // 1.0.21 / 0.0.11
    'Only people who were in the room when it was posted can vote':
      'لا يصوّت إلا من كان في الغرفة عند نشر الاستطلاع',
    'Capy room': 'غرفة Capy',
    'Room invite': 'دعوة إلى غرفة'
  } as Record<string, string | string[]>
}
