/* ============================================================
   🦜 Loro Loco — contenido didáctico
   ============================================================ */

const LESSONS = [
  {
    id:'saludos', icon:'👋', title:'Saludos y presentaciones', sub:'Lo primero que dices',
    items:[
      {es:'Hola, ¿cómo estás?', en:'Hi, how are you?'},
      {es:'Buenos días', en:'Good morning'},
      {es:'Buenas tardes', en:'Good afternoon'},
      {es:'Buenas noches', en:'Good night'},
      {es:'Me llamo Jesús', en:'My name is Jesús'},
      {es:'Mucho gusto', en:'Nice to meet you'},
      {es:'¿De dónde eres?', en:'Where are you from?'},
      {es:'Soy de Colombia', en:'I am from Colombia'},
      {es:'Por favor', en:'Please'},
      {es:'Gracias, hasta luego', en:'Thank you, see you later'}
    ]
  },
  {
    id:'restaurante', icon:'🍽️', title:'En el restaurante', sub:'Pedir comida sin miedo',
    items:[
      {es:'Una mesa para dos, por favor', en:'A table for two, please'},
      {es:'Quiero el menú del día', en:'I would like the set menu'},
      {es:'¿Qué me recomienda?', en:'What do you recommend?'},
      {es:'Para mí, una ensalada', en:'A salad for me, please'},
      {es:'La cuenta, por favor', en:'The check, please'},
      {es:'Está delicioso', en:'It is delicious'},
      {es:'Soy vegetariano', en:'I am vegetarian'},
      {es:'Tengo mucha hambre', en:'I am very hungry'},
      {es:'Un vaso de agua, por favor', en:'A glass of water, please'},
      {es:'¿Aceptan tarjeta?', en:'Do you accept cards?'}
    ]
  },
  {
    id:'viaje', icon:'✈️', title:'De viaje', sub:'Aeropuertos, hoteles y calles',
    items:[
      {es:'¿Dónde está la estación?', en:'Where is the station?'},
      {es:'Necesito un boleto a Londres', en:'I need a ticket to London'},
      {es:'¿Cuánto cuesta?', en:'How much does it cost?'},
      {es:'El vuelo sale a las tres', en:'The flight leaves at three'},
      {es:'Mi maleta se perdió', en:'My suitcase is lost'},
      {es:'Estoy perdido', en:'I am lost'},
      {es:'¿Puede ayudarme?', en:'Can you help me?'},
      {es:'Quiero reservar una habitación', en:'I want to book a room'},
      {es:'¿Dónde puedo tomar un taxi?', en:'Where can I get a taxi?'},
      {es:'Estoy de vacaciones', en:'I am on vacation'}
    ]
  },
  {
    id:'trabajo', icon:'💼', title:'En el trabajo', sub:'Oficina, correos y reuniones',
    items:[
      {es:'Tengo una reunión a las diez', en:'I have a meeting at ten'},
      {es:'Envié el correo ayer', en:'I sent the email yesterday'},
      {es:'Estoy trabajando en un proyecto', en:'I am working on a project'},
      {es:'¿Puede enviarme el informe?', en:'Can you send me the report?'},
      {es:'Llego tarde al trabajo', en:'I am late for work'},
      {es:'Trabajo de lunes a viernes', en:'I work from Monday to Friday'},
      {es:'Mi jefe es muy amable', en:'My boss is very kind'},
      {es:'Necesito más tiempo', en:'I need more time'},
      {es:'Buen trabajo', en:'Good job'},
      {es:'Tengo una entrevista mañana', en:'I have an interview tomorrow'}
    ]
  },
  {
    id:'compras', icon:'🛍️', title:'De compras', sub:'Precios, tallas y pagos',
    items:[
      {es:'¿Cuánto cuesta esto?', en:'How much is this?'},
      {es:'Es demasiado caro', en:'It is too expensive'},
      {es:'¿Tiene otra talla?', en:'Do you have another size?'},
      {es:'Quiero pagar en efectivo', en:'I want to pay in cash'},
      {es:'Solo estoy mirando', en:'I am just looking'},
      {es:'¿Puedo probármelo?', en:'Can I try it on?'},
      {es:'Me llevo esto', en:'I will take this'},
      {es:'Busco un regalo', en:'I am looking for a gift'},
      {es:'Hay una gran rebaja', en:'There is a big sale'},
      {es:'¿Dónde está la caja?', en:'Where is the checkout?'}
    ]
  },
  {
    id:'emociones', icon:'😄', title:'Amigos y emociones', sub:'Cómo te sientes hoy',
    items:[
      {es:'Estoy muy feliz', en:'I am very happy'},
      {es:'Estoy cansado', en:'I am tired'},
      {es:'Tengo miedo', en:'I am scared'},
      {es:'Me siento triste', en:'I feel sad'},
      {es:'Estoy nervioso', en:'I am nervous'},
      {es:'Me encanta esa canción', en:'I love that song'},
      {es:'Es muy aburrido', en:'It is very boring'},
      {es:'Estoy emocionado', en:'I am excited'},
      {es:'Me preocupo por ti', en:'I worry about you'},
      {es:'Estoy orgulloso de ti', en:'I am proud of you'}
    ]
  },
  {
    id:'salud', icon:'🏥', title:'Salud y emergencias', sub:'Cuando necesitas ayuda',
    items:[
      {es:'Necesito ver a un médico', en:'I need to see a doctor'},
      {es:'Me duele la cabeza', en:'My head hurts'},
      {es:'Tengo fiebre', en:'I have a fever'},
      {es:'Estoy resfriado', en:'I have a cold'},
      {es:'Llame a una ambulancia', en:'Call an ambulance'},
      {es:'Me siento mejor', en:'I feel better'},
      {es:'Soy alérgico', en:'I am allergic'},
      {es:'Necesito medicina', en:'I need medicine'},
      {es:'Me rompí el brazo', en:'I broke my arm'},
      {es:'¿Dónde está la farmacia?', en:'Where is the pharmacy?'}
    ]
  },
  {
    id:'casa', icon:'🏠', title:'En casa y la rutina', sub:'Tu día a día en inglés',
    items:[
      {es:'Me despierto a las seis', en:'I wake up at six'},
      {es:'Desayuno a las siete', en:'I have breakfast at seven'},
      {es:'Me doy una ducha', en:'I take a shower'},
      {es:'Limpio la casa', en:'I clean the house'},
      {es:'Cocino la cena', en:'I cook dinner'},
      {es:'Voy a comprar verduras', en:'I go to buy vegetables'},
      {es:'Veo la tele por la noche', en:'I watch TV at night'},
      {es:'Me voy a dormir', en:'I go to sleep'},
      {es:'Recojo la ropa', en:'I put away the clothes'},
      {es:'Riego las plantas', en:'I water the plants'}
    ]
  },
  {
    id:'diario', icon:'🎉', title:'Frases de todos los días', sub:'Charla casual y amigos',
    items:[
      {es:'¿Qué hay de nuevo?', en:'What is new?'},
      {es:'Nada especial', en:'Nothing special'},
      {es:'Tengo mucho trabajo', en:'I have a lot of work'},
      {es:'¿Quieres ir al cine?', en:'Do you want to go to the movies?'},
      {es:'Me parece bien', en:'Sounds good'},
      {es:'Mañana es festivo', en:'Tomorrow is a holiday'},
      {es:'Lo intentaré', en:'I will try'},
      {es:'No pasa nada', en:'It is okay'},
      {es:'¡Mucha suerte!', en:'Good luck!'},
      {es:'Descansa un poco', en:'Get some rest'}
    ]
  },
  {
    id:'numeros', icon:'🔢', title:'Números, colores y tiempo', sub:'Fechas, edades y colores',
    items:[
      {es:'Uno, dos, tres', en:'One, two, three'},
      {es:'¿Qué hora es?', en:'What time is it?'},
      {es:'Son las cinco', en:'It is five o\'clock'},
      {es:'Hoy es lunes', en:'Today is Monday'},
      {es:'En verano hace calor', en:'It is hot in summer'},
      {es:'Mi color favorito es el azul', en:'My favorite color is blue'},
      {es:'¿Cuántos años tienes?', en:'How old are you?'},
      {es:'Tengo veinte años', en:'I am twenty years old'},
      {es:'La semana pasada', en:'Last week'},
      {es:'Mañana por la mañana', en:'Tomorrow morning'}
    ]
  }
];

/* ---------- conversación libre con el loro ---------- */
const CONVERSATION = [
  {en:'Hello! I am Loro Loco. What is your name?', es:'¡Hola! Soy Loro Loco. ¿Cómo te llamas?',
   options:['My name is Ana.','I am twenty years old.','The food is good.'], ok:0,
   reply:'Nice to meet you, Ana! Where are you from?', replyEs:'¡Mucho gusto, Ana! ¿De dónde eres?'},
  {en:'Nice to meet you, Ana! Where are you from?', es:'¡Mucho gusto, Ana! ¿De dónde eres?',
   options:['I am from Mexico.','I like pizza.','It is blue.'], ok:0,
   reply:'Mexico is beautiful! Do you speak English?', replyEs:'¡México es hermoso! ¿Hablas inglés?'},
  {en:'Mexico is beautiful! Do you speak English?', es:'¡México es hermoso! ¿Hablas inglés?',
   options:['Yes, a little bit.','I am a teacher.','See you tomorrow.'], ok:0,
   reply:'Great! How old are you?', replyEs:'¡Genial! ¿Cuántos años tienes?'},
  {en:'Great! How old are you?', es:'¡Genial! ¿Cuántos años tienes?',
   options:['I am twenty-five years old.','I live here.','Good night.'], ok:0,
   reply:'Cool! What do you like to eat?', replyEs:'¡Genial! ¿Qué te gusta comer?'},
  {en:'Cool! What do you like to eat?', es:'¡Genial! ¿Qué te gusta comer?',
   options:['I love rice and beans.','I play soccer.','It is Monday.'], ok:0,
   reply:'Yummy! Are you ready to practice more?', replyEs:'¡Delicioso! ¿Estás listo para practicar más?'},
  {en:'Yummy! Are you ready to practice more?', es:'¡Delicioso! ¿Estás listo para practicar más?',
   options:['Yes, let\'s go!','I am very tall.','The book is old.'], ok:0,
   reply:'Amazing! You are doing great. 🦜', replyEs:'¡Increíble! Lo estás haciendo genial. 🦜'}
];

/* ---------- respuestas del modo libre (palabras clave) ---------- */
const FREE_REPLIES = [
  {test:/how are you|how do you do|how's it going/i,
   say:'I am fantastic, thanks! And you?', es:'¡Estoy fantástico, gracias! ¿Y tú?'},
  {test:/my name is|i am called|im called|i'm called/i,
   say:'Nice to meet you! I love talking with you.', es:'¡Mucho gusto! Me encanta hablar contigo.'},
  {test:/where are you from|where do you live/i,
   say:'I live in the jungle, but I dream of New York!', es:'¡Vivo en la jungla, pero sueño con Nueva York!'},
  {test:/i am|i'm (happy|sad|tired|hungry|fine|great|good|bad)/i,
   say:'Tell me more! How is your day going?', es:'¡Cuéntame más! ¿Cómo va tu día?'},
  {test:/food|eat|hungry|pizza|rice/i,
   say:'Yummy! I eat seeds and fruits. What is your favorite food?', es:'¡Rico! Yo como semillas y frutas. ¿Cuál es tu comida favorita?'},
  {test:/work|school|study|english/i,
   say:'Practice every day and you will be fluent!', es:'¡Practica todos los días y hablarás fluido!'},
  {test:/thank|thanks/i,
   say:'You are welcome! Keep going, you are doing great.', es:'¡De nada! Sigue así, lo estás haciendo genial.'},
  {test:/bye|goodbye|see you/i,
   say:'Goodbye! Come back tomorrow, I will be here.', es:'¡Adiós! Vuelve mañana, estaré aquí.'},
  {test:/love|like you|friend/i,
   say:'You are my best friend! 🦜💚', es:'¡Eres mi mejor amigo! 🦜💚'},
  {test:/help|difficult|hard/i,
   say:'Do not worry, step by step. Repeat after me!', es:'No te preocupes, paso a paso. ¡Repíteme!'}
];

/* ---------- frases sueltas para el modo libre ---------- */
const FREE_FALLBACKS = [
  {say:'Interesting! Can you say that again?', es:'¡Interesante! ¿Puedes decirlo otra vez?'},
  {say:'I see! Tell me something in English.', es:'¡Ya veo! Cuéntame algo en inglés.'},
  {say:'Good try! Now say a longer sentence.', es:'¡Buen intento! Ahora di una frase más larga.'},
  {say:'Wow, your English sounds nice!', es:'¡Tu inglés suena bien!'},
  {say:'I did not understand, but I like your accent!', es:'¡No te entendí, pero me gusta tu acento!'}
];

/* ---------- chistes y premios del loro ---------- */
const JOKES = [
  'Why did the student eat his homework? Because the teacher said it was a piece of cake! 🍰',
  'What do you call a bear with no teeth? A gummy bear! 🐻',
  'Why can\'t you give Elsa a balloon? Because she will let it go! 🎈',
  'What do you call a fish without eyes? A fsh! 🐟',
  'Why did the math book look sad? It had too many problems! 📚'
];

const CHEERS = ['¡Excelente!','¡Increíble!','¡Eres genial!','¡Perfecto!','¡Wow! ¡Así se hace!','¡Muy bien!'];
const NUDGES = ['¡Casi lo tienes!','Repítelo de nuevo, más despacio.','Tú puedes, inténtalo otra vez.'];

const BADGES = [
  {id:'primera', ico:'🌱', name:'Primer paso', desc:'Completa 1 lección'},
  {id:'cinco',    ico:'📚', name:'Estudiante', desc:'Completa 5 lecciones'},
  {id:'todas',    ico:'👑', name:'Maestro', desc:'Completa todas'},
  {id:'hablar',   ico:'🎙', name:'Hablador', desc:'Dice 30 frases'},
  {id:'racha3',   ico:'🔥', name:'En racha', desc:'3 días seguidos'},
  {id:'racha7',   ico:'⚡', name:'Imparable', desc:'7 días seguidos'},
  {id:'xp500',    ico:'💰', name:'Coleccionista', desc:'500 XP'},
  {id:'juego',    ico:'🎮', name:'Campeón', desc:'100 pts en un reto'},
  {id:'perfecto',  ico:'💯', name:'Perfección', desc:'10/10 en un reto'}
];

const LEVEL_NAMES = ['Pollito','Aprendiz','Loro parlanchín','Hablante','Fluido','Bilingüe','Maestro'];
