// Las apps del panel. Para sumar una: agregarla acá con su nombre, su dirección, el nombre de cada parte que mide,
// los cuatro pasos de «Hasta dónde llegan» (con * y [0-9] como en GLOB) y los textos de los avisos.
export const APPS = {
  arca: {
    n: 'Rumbo al arca', url: 'https://velazquezmarcoe.github.io/rumbo/arca/',
    pasos: [{n: 'Abrieron la app'}, {n: 'Eligieron jugadores', l: ['jugadores', 'temas']}, {n: 'Empezaron a jugar', l: ['carrera', 'dinamica', 't-*']}, {n: 'Terminaron una partida', l: ['final']}],
    textos: {empiezan: 'Empiezan a jugar', noEmpiezan: 'Abren, pero no empiezan a jugar', pEmpiezan: 'abrieron la app y no llegaron a jugar.', noTerminan: 'Empiezan, pero no terminan la partida', pTerminan: 'empezaron a jugar y no terminaron ninguna partida.'},
    lugares: {
      inicio: 'Inicio', jugadores: 'Elegir jugadores', temas: 'Elegir tema', carrera: 'Carrera al arca', dinamica: 'Dinámicas de grupo', final: 'Resultados',
      'desde-noe': 'Entraron por el reel de Noé', 'desde-jonas': 'Entraron por el reel de Jonás', 'desde-reyes': 'Entraron por el reel de los Reyes', 'desde-sanson': 'Entraron por el reel de Sansón', 'desde-ya': 'Entraron por el enlace para jugar ya',
      't-todo': 'Todo mezclado', 't-per': 'Personajes', 't-lib': 'Libros', 't-per-t': 'Todos los personajes', 't-per-a': 'De Adán a Moisés', 't-per-r': 'Jueces, reyes y profetas', 't-per-m': 'Mujeres de la Biblia', 't-per-j': 'Jesús y sus discípulos',
      't-lib-t': 'Toda la Biblia', 't-lib-a': 'Antiguo Testamento', 't-lib-n': 'Nuevo Testamento', 't-lib-l': 'Pentateuco', 't-lib-h': 'Libros históricos', 't-lib-s': 'Poéticos y de sabiduría', 't-lib-p': 'Profetas', 't-lib-e': 'Evangelios', 't-lib-c': 'Hechos y cartas',
      't-ani': 'Animales', 't-mil': 'Milagros', 't-par': 'Parábolas', 't-fra': '¿Quién lo dijo?', 't-lug': 'Lugares', 't-num': 'Números'
    }
  },
  reto: {
    n: 'Reto del día', url: 'https://velazquezmarcoe.github.io/rumbo/reto/',
    pasos: [{n: 'Abrieron el reto'}, {n: 'Contestaron una', l: ['p2']}, {n: 'Contestaron dos', l: ['p[345]']}, {n: 'Terminaron las cinco', l: ['fin', 'desafio']}],
    // algo que hacen algunos de los que terminan: se cuenta aparte de los pasos
    logro: {l: 'desafio', n: 'Desafiaron a alguien'},
    textos: {empiezan: 'Siguen jugando', noEmpiezan: 'Abren el reto y lo dejan enseguida', pEmpiezan: 'abrieron el reto y no contestaron dos preguntas.', noTerminan: 'Empiezan el reto y no lo terminan', pTerminan: 'contestaron dos preguntas y no terminaron el reto.'},
    lugares: {p1: 'Pregunta 1', p2: 'Pregunta 2', p3: 'Pregunta 3', p4: 'Pregunta 4', p5: 'Pregunta 5', fin: 'Resultado', desafio: 'Desafiar a alguien'}
  },
  llena: {
    n: 'Llená el arca', url: 'https://velazquezmarcoe.github.io/rumbo/llena/',
    pasos: [{n: 'Abrieron el juego'}, {n: 'Empezaron a jugar', l: ['juega', 'p1']}, {n: 'Llegaron a la mitad', l: ['p[6789]', 'p10']}, {n: 'Terminaron', l: ['fin', 'desafio']}],
    logro: {l: 'desafio', n: 'Desafiaron a alguien'},
    textos: {empiezan: 'Empiezan a jugar', noEmpiezan: 'Abren, pero no empiezan a jugar', pEmpiezan: 'abrieron el juego y no tocaron «Jugar».', noTerminan: 'Empiezan, pero no terminan la ronda', pTerminan: 'empezaron a jugar y no llegaron a las diez pistas.'},
    lugares: {inicio: 'Inicio', juega: 'Empezar una ronda', ...Object.fromEntries(Array.from({length: 10}, (_, i) => ['p' + (i + 1), 'Pista ' + (i + 1)])), fin: 'Resultado', desafio: 'Desafiar a alguien'}
  },
  viaje: {
    n: 'Rumbo y Propósito', url: 'https://velazquezmarcoe.github.io/rumbo/viaje/',
    pasos: [{n: 'Abrieron la app'}, {n: 'Anotaron a la familia', l: ['mapa']}, {n: 'Empezaron un día', l: ['d[0-9]*']}, {n: 'Terminaron un día', l: ['d[0-9]*-e']}],
    textos: {empiezan: 'Empiezan un día', noEmpiezan: 'Abren, pero no empiezan un día', pEmpiezan: 'abrieron la app y no llegaron a empezar un día.', noTerminan: 'Empiezan un día y no lo terminan', pTerminan: 'empezaron un día y no terminaron ninguno.'},
    lugares: {mapa: 'Mapa del viaje', bienvenida: 'Bienvenida', viaje: 'Navegación entre islas', repaso: 'Repaso semanal', bitacora: 'Bitácora y ajustes', recuerdo: 'Recuerdo final'},
    // las partes de cada día se miden como d<día>-<letra>
    momentos: {v: 'Versículo', k: 'Palabra clave', r: 'Historias', f: 'Pregunta flash', m: 'Micro-desafío', l: 'Lectura bíblica', q: 'Preguntas para charlar', o: 'Oración', x: 'Reto sin pantallas', g: 'Juego del día', z: 'Quiz y repaso', e: 'Cierre del día', i: 'Elegir cómo hacerlo'}
  }
};
