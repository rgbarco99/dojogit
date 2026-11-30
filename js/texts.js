/* Dojo.git — textos de dominio público con los que se practica. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GitTexts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const lines = (...l) => l.join('\n') + '\n';

  return {
    // Miguel de Cervantes, «Don Quijote de la Mancha» (1605), capítulo I.
    quijote: lines(
      'En un lugar de la Mancha, de cuyo nombre no quiero acordarme,',
      'no ha mucho tiempo que vivía un hidalgo de los de lanza en astillero,',
      'adarga antigua, rocín flaco y galgo corredor.',
      'Una olla de algo más vaca que carnero,',
      'salpicón las más noches,',
      'duelos y quebrantos los sábados,',
      'lantejas los viernes,',
      'algún palomino de añadidura los domingos,',
      'consumían las tres partes de su hacienda.',
      'El resto della concluían sayo de velarte,',
      'calzas de velludo para las fiestas, con sus pantuflos de lo mismo,',
      'y los días de entresemana se honraba con su vellorí de lo más fino.',
      'Tenía en su casa una ama que pasaba de los cuarenta,',
      'y una sobrina que no llegaba a los veinte,',
      'y un mozo de campo y plaza,',
      'que así ensillaba el rocín como tomaba la podadera.',
      'Frisaba la edad de nuestro hidalgo con los cincuenta años.',
      'Era de complexión recia, seco de carnes, enjuto de rostro,',
      'gran madrugador y amigo de la caza.'
    ),

    // Cervantes, «Don Quijote», comienzo del capítulo II.
    quijote2: lines(
      'Hechas, pues, estas prevenciones,',
      'no quiso aguardar más tiempo a poner en efeto su pensamiento,',
      'apretándole a ello la falta que él pensaba que hacía en el mundo su tardanza.'
    ),

    // Pedro Calderón de la Barca, «La vida es sueño» (1635), monólogo de Segismundo.
    vida: lines(
      'Es verdad. Pues reprimamos',
      'esta fiera condición,',
      'esta furia, esta ambición,',
      'por si alguna vez soñamos.',
      'Y sí haremos, pues estamos',
      'en mundo tan singular,',
      'que el vivir sólo es soñar;',
      'y la experiencia me enseña,',
      'que el hombre que vive, sueña',
      'lo que es, hasta despertar.',
      '[...]',
      '¿Qué es la vida? Un frenesí.',
      '¿Qué es la vida? Una ilusión,',
      'una sombra, una ficción,',
      'y el mayor bien es pequeño;',
      'que toda la vida es sueño,',
      'y los sueños, sueños son.'
    ),

    // Jorge Manrique, «Coplas por la muerte de su padre» (c. 1476), coplas I y III.
    coplas: lines(
      'Recuerde el alma dormida,',
      'avive el seso y despierte',
      'contemplando',
      'cómo se pasa la vida,',
      'cómo se viene la muerte',
      'tan callando;',
      'cuán presto se va el placer,',
      'cómo, después de acordado,',
      'da dolor;',
      'cómo, a nuestro parecer,',
      'cualquiera tiempo pasado',
      'fue mejor.',
      '',
      'Nuestras vidas son los ríos',
      'que van a dar en la mar,',
      'que es el morir;',
      'allí van los señoríos',
      'derechos a se acabar',
      'y consumir;',
      'allí los ríos caudales,',
      'allí los otros medianos',
      'y más chicos,',
      'allegados, son iguales',
      'los que viven por sus manos',
      'y los ricos.'
    ),

    // Gustavo Adolfo Bécquer, «Rimas» (1871), rima XXI.
    becquer: lines(
      '¿Qué es poesía?, dices mientras clavas',
      'en mi pupila tu pupila azul.',
      '¿Qué es poesía? ¿Y tú me lo preguntas?',
      'Poesía... eres tú.'
    ),
  };
});
