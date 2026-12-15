/**
 * Digitaciones abiertas habituales de guitarra, como notas MIDI de la cuerda
 * más grave a la más aguda. Se usan en los tests y en el "acorde de prueba".
 */
export const TEST_VOICINGS: ReadonlyArray<readonly [name: string, midiNotes: readonly number[]]> = [
  ['Do', [48, 52, 55, 60, 64]],
  ['Sol', [43, 47, 50, 55, 59, 67]],
  ['Re', [50, 57, 62, 66]],
  ['La', [45, 52, 57, 61, 64]],
  ['Mi', [40, 47, 52, 56, 59, 64]],
  ['Fa', [41, 48, 53, 57, 60, 65]],
  ['Lam', [45, 52, 57, 60, 64]],
  ['Mim', [40, 47, 52, 55, 59, 64]],
  ['Rem', [50, 57, 62, 65]],
  ['Sim', [47, 54, 59, 62, 66]],
  ['Sol7', [43, 47, 50, 55, 59, 65]],
  ['Re7', [50, 57, 60, 66]],
  ['La7', [45, 52, 55, 61, 64]],
  ['Mi7', [40, 47, 50, 56, 59, 64]],
  ['Do7', [48, 52, 58, 60, 64]],
  ['Si7', [47, 51, 57, 59, 66]],
  ['Domaj7', [48, 52, 55, 59, 64]],
  ['Famaj7', [53, 57, 60, 64]],
  ['Lam7', [45, 52, 55, 60, 64]],
  ['Rem7', [50, 57, 60, 65]],
  ['Resus2', [50, 57, 62, 64]],
  ['Resus4', [50, 57, 62, 67]],
  ['Lasus2', [45, 52, 57, 59, 64]],
  ['Lasus4', [45, 52, 57, 62, 64]],
  ['Sidim', [47, 53, 59, 62]],
];
